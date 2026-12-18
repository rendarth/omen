from __future__ import annotations

import hashlib
import json
import math
import re
import sqlite3
import struct
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Protocol

import pymupdf
import sqlite_vec

from omen.models import SourcebookSearchResult, SourcebookSummary
from omen.sourcebook_migration import migrate_legacy_rulebooks, safe_filename

SUPPORTED_EXTENSIONS = {".pdf", ".md", ".markdown", ".txt"}
CHUNK_MAX_CHARS = 800
CHUNK_OVERLAP_CHARS = 100
RRF_K = 60


class UnsupportedSourcebookError(ValueError):
    """Raised when an uploaded Rulebook has an unsupported format or cannot be parsed."""


class InvalidSourcebookTagError(ValueError):
    """Raised when a Sourcebook role tag is not one of the allowed tags."""


class SourcebookNotFoundError(KeyError):
    """Raised when a Rulebook does not exist."""


class EmbeddingProvider(Protocol):
    dimensions: int

    def embed(self, texts: list[str]) -> list[list[float]]: ...


class HashEmbeddingProvider:
    """Deterministic local feature-hashing embedding provider (no ML runtime required)."""

    def __init__(self, dimensions: int = 64) -> None:
        self.dimensions = dimensions

    def embed(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for text in texts:
            vec = [0.0] * self.dimensions
            tokens = re.findall(r"[a-z0-9]+", text.lower())
            for token in tokens:
                digest = hashlib.sha256(token.encode("utf-8")).digest()
                idx = int.from_bytes(digest[:4], "little") % self.dimensions
                sign = 1.0 if digest[4] % 2 == 0 else -1.0
                vec[idx] += sign
            norm = math.sqrt(sum(v * v for v in vec))
            if norm > 0.0:
                vec = [v / norm for v in vec]
            vectors.append(vec)
        return vectors


@dataclass(frozen=True)
class ExtractedChunk:
    page: int | None
    chunk_index: int
    content: str


def _serialize_f32(vector: list[float]) -> bytes:
    return struct.pack(f"{len(vector)}f", *vector)


def _chunk_text(text: str, page: int | None, start_index: int) -> list[ExtractedChunk]:
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    if not paragraphs:
        return []

    chunks: list[ExtractedChunk] = []
    current = ""
    idx = start_index

    for para in paragraphs:
        if len(para) > CHUNK_MAX_CHARS:
            if current:
                chunks.append(ExtractedChunk(page=page, chunk_index=idx, content=current))
                idx += 1
                current = ""
            step = max(1, CHUNK_MAX_CHARS - CHUNK_OVERLAP_CHARS)
            for pos in range(0, len(para), step):
                segment = para[pos : pos + CHUNK_MAX_CHARS].strip()
                if segment:
                    chunks.append(ExtractedChunk(page=page, chunk_index=idx, content=segment))
                    idx += 1
            continue

        candidate = f"{current}\n\n{para}" if current else para
        if len(candidate) <= CHUNK_MAX_CHARS:
            current = candidate
        else:
            if current:
                chunks.append(ExtractedChunk(page=page, chunk_index=idx, content=current))
                idx += 1
            current = para

    if current:
        chunks.append(ExtractedChunk(page=page, chunk_index=idx, content=current))

    return chunks


def _extract_pdf_chunks(data: bytes) -> list[ExtractedChunk]:
    try:
        doc: Any = pymupdf.open(stream=data, filetype="pdf")  # type: ignore[no-untyped-call]
    except Exception as exc:
        raise UnsupportedSourcebookError(f"Failed to open PDF: {exc}") from exc

    chunks: list[ExtractedChunk] = []
    chunk_index = 0
    try:
        for page_num, page in enumerate(doc, start=1):
            blocks = page.get_text("blocks")
            # Keep text blocks (block_type == 0) and sort top-to-bottom, left-to-right
            ordered_blocks: list[tuple[float, float, str]] = []
            for block in blocks:
                if len(block) < 7:
                    continue
                x0, y0, _, _, raw_text, _, block_type = block[:7]
                text = str(raw_text).strip()
                if block_type == 0 and text:
                    ordered_blocks.append((round(float(y0), 1), round(float(x0), 1), text))
            ordered_blocks.sort(key=lambda item: (item[0], item[1]))
            page_text = "\n\n".join(text for _, _, text in ordered_blocks)
            page_chunks = _chunk_text(page_text, page=page_num, start_index=chunk_index)
            chunks.extend(page_chunks)
            chunk_index += len(page_chunks)
    finally:
        doc.close()

    return chunks


def _extract_text_chunks(data: bytes) -> list[ExtractedChunk]:
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise UnsupportedSourcebookError("Rulebook text file must be valid UTF-8.") from exc
    return _chunk_text(text, page=None, start_index=0)


def extract_sourcebook_chunks(filename: str, data: bytes) -> list[ExtractedChunk]:
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise UnsupportedSourcebookError(
            f"Unsupported Rulebook format '{ext or 'none'}'. Supported: .pdf, .md, .markdown, .txt"
        )
    if not data:
        raise UnsupportedSourcebookError("Rulebook file is empty.")

    if ext == ".pdf":
        chunks = _extract_pdf_chunks(data)
    else:
        chunks = _extract_text_chunks(data)

    if not chunks:
        raise UnsupportedSourcebookError("Rulebook contains no extractable text.")
    return chunks


def _sanitize_fts_query(query: str) -> str:
    tokens = re.findall(r"[a-zA-Z0-9_]+", query)
    if not tokens:
        return ""
    return " OR ".join(f'"{t}"' for t in tokens)


def _accumulate_rrf(scores: dict[int, float], chunk_ids: list[int]) -> None:
    for rank, cid in enumerate(chunk_ids, start=1):
        scores[cid] = scores.get(cid, 0.0) + 1.0 / (RRF_K + rank)


SOURCEBOOK_TAGS = ("Rules", "Bestiary", "Adventure", "Setting")
LEGACY_DB_NAME_NOTE = "DB file stays rulebooks.db so existing workspaces keep their data."


class SourcebookStore:
    def __init__(
        self,
        db_path: Path,
        embedding_provider: EmbeddingProvider | None = None,
        files_dir: Path | None = None,
    ) -> None:
        self._db_path = db_path
        self._files_dir = files_dir if files_dir is not None else db_path.parent / "sourcebooks"
        self._legacy_files_dir = db_path.parent / "rulebooks"
        self._embedder: EmbeddingProvider = embedding_provider or HashEmbeddingProvider()
        self._initialized = False

    @contextmanager
    def _connection(self) -> Iterator[sqlite3.Connection]:
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self._db_path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.enable_load_extension(True)
        sqlite_vec.load(conn)
        conn.enable_load_extension(False)
        if not self._initialized:
            self._init_schema(conn)
            self._initialized = True
        try:
            yield conn
        finally:
            conn.close()

    def _init_schema(self, conn: sqlite3.Connection) -> None:
        dim = self._embedder.dimensions
        conn.executescript(
            f"""
            CREATE TABLE IF NOT EXISTS sourcebooks (
                id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                content_type TEXT NOT NULL,
                chunk_count INTEGER NOT NULL,
                tags TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sourcebook_attachments (
                sourcebook_id TEXT NOT NULL REFERENCES sourcebooks(id) ON DELETE CASCADE,
                scope_type TEXT NOT NULL CHECK (scope_type IN ('system_profile', 'campaign')),
                scope_id TEXT NOT NULL,
                PRIMARY KEY (sourcebook_id, scope_type, scope_id)
            );

            CREATE TABLE IF NOT EXISTS sourcebook_chunks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sourcebook_id TEXT NOT NULL REFERENCES sourcebooks(id) ON DELETE CASCADE,
                filename TEXT NOT NULL,
                page INTEGER,
                chunk_index INTEGER NOT NULL,
                content TEXT NOT NULL
            );

            CREATE VIRTUAL TABLE IF NOT EXISTS sourcebook_chunks_fts USING fts5(
                content,
                content='sourcebook_chunks',
                content_rowid='id'
            );

            CREATE VIRTUAL TABLE IF NOT EXISTS sourcebook_chunks_vec USING vec0(
                chunk_id INTEGER PRIMARY KEY,
                embedding float[{dim}]
            );
            """
        )
        migrate_legacy_rulebooks(conn, self._legacy_files_dir, self._source_file_path)

    def _source_file_path(self, sourcebook_id: str, filename: str) -> Path:
        return self._files_dir / f"{sourcebook_id}-{safe_filename(filename)}"

    @staticmethod
    def _validate_tags(tags: list[str]) -> list[str]:
        unknown = [t for t in tags if t not in SOURCEBOOK_TAGS]
        if unknown:
            raise InvalidSourcebookTagError(
                f"Unknown Sourcebook tag(s): {', '.join(unknown)}. Allowed: {', '.join(SOURCEBOOK_TAGS)}."
            )
        return [t for t in SOURCEBOOK_TAGS if t in tags]

    @staticmethod
    def _summary(row: sqlite3.Row) -> SourcebookSummary:
        return SourcebookSummary(
            id=row["id"],
            filename=row["filename"],
            content_type=row["content_type"],
            chunk_count=row["chunk_count"],
            tags=json.loads(row["tags"]),
            created_at=row["created_at"],
        )

    def ingest(
        self,
        filename: str,
        content_type: str,
        data: bytes,
        tags: list[str] | None = None,
        attach_system_profile: str | None = None,
    ) -> SourcebookSummary:
        valid_tags = self._validate_tags(tags or [])
        chunks = extract_sourcebook_chunks(filename, data)
        embeddings = self._embedder.embed([c.content for c in chunks])
        sourcebook_id = uuid.uuid4().hex[:12]
        created_at = datetime.now(UTC).isoformat()

        # Persist source file on disk so SQLite remains a rebuildable index (ADR 0001)
        source_path = self._source_file_path(sourcebook_id, filename)
        source_path.parent.mkdir(parents=True, exist_ok=True)
        source_path.write_bytes(data)

        with self._connection() as conn:
            with conn:
                conn.execute(
                    "INSERT INTO sourcebooks (id, filename, content_type, chunk_count, tags, created_at)"
                    " VALUES (?, ?, ?, ?, ?, ?)",
                    (
                        sourcebook_id,
                        filename,
                        content_type,
                        len(chunks),
                        json.dumps(valid_tags),
                        created_at,
                    ),
                )
                if attach_system_profile is not None:
                    conn.execute(
                        "INSERT INTO sourcebook_attachments VALUES (?, 'system_profile', ?)",
                        (sourcebook_id, attach_system_profile),
                    )
                for chunk, embedding in zip(chunks, embeddings, strict=True):
                    cursor = conn.execute(
                        "INSERT INTO sourcebook_chunks (sourcebook_id, filename, page, chunk_index, content)"
                        " VALUES (?, ?, ?, ?, ?)",
                        (sourcebook_id, filename, chunk.page, chunk.chunk_index, chunk.content),
                    )
                    chunk_id = cursor.lastrowid
                    conn.execute(
                        "INSERT INTO sourcebook_chunks_fts(rowid, content) VALUES (?, ?)",
                        (chunk_id, chunk.content),
                    )
                    conn.execute(
                        "INSERT INTO sourcebook_chunks_vec(chunk_id, embedding) VALUES (?, ?)",
                        (chunk_id, _serialize_f32(embedding)),
                    )

        return SourcebookSummary(
            id=sourcebook_id,
            filename=filename,
            content_type=content_type,
            chunk_count=len(chunks),
            tags=valid_tags,
            created_at=created_at,
        )

    def list_all(self) -> list[SourcebookSummary]:
        if not self._db_path.exists():
            return []
        with self._connection() as conn:
            rows = conn.execute("SELECT * FROM sourcebooks ORDER BY created_at DESC").fetchall()
            return [self._summary(row) for row in rows]

    def list_by_profile(self, system_profile: str) -> list[SourcebookSummary]:
        if not self._db_path.exists():
            return []
        with self._connection() as conn:
            rows = conn.execute(
                """
                SELECT s.* FROM sourcebooks s
                JOIN sourcebook_attachments a ON a.sourcebook_id = s.id
                WHERE a.scope_type = 'system_profile' AND a.scope_id = ?
                ORDER BY s.created_at DESC
                """,
                (system_profile,),
            ).fetchall()
            return [self._summary(row) for row in rows]

    def update_tags(self, sourcebook_id: str, tags: list[str]) -> SourcebookSummary:
        valid_tags = self._validate_tags(tags)
        if not self._db_path.exists():
            raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")
        with self._connection() as conn:
            with conn:
                cursor = conn.execute(
                    "UPDATE sourcebooks SET tags = ? WHERE id = ?",
                    (json.dumps(valid_tags), sourcebook_id),
                )
                if cursor.rowcount == 0:
                    raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")
            row = conn.execute(
                "SELECT * FROM sourcebooks WHERE id = ?", (sourcebook_id,)
            ).fetchone()
            return self._summary(row)

    def delete(self, sourcebook_id: str) -> None:
        """Remove a Sourcebook, its chunks/index entries, attachments and source file."""
        if not self._db_path.exists():
            raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")
        filename: str | None = None
        with self._connection() as conn:
            with conn:
                existing = conn.execute(
                    "SELECT filename FROM sourcebooks WHERE id = ?", (sourcebook_id,)
                ).fetchone()
                if existing is None:
                    raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")
                filename = str(existing["filename"])

                chunk_rows = conn.execute(
                    "SELECT id, content FROM sourcebook_chunks WHERE sourcebook_id = ?",
                    (sourcebook_id,),
                ).fetchall()
                for row in chunk_rows:
                    conn.execute(
                        "INSERT INTO sourcebook_chunks_fts(sourcebook_chunks_fts, rowid, content)"
                        " VALUES('delete', ?, ?)",
                        (row["id"], row["content"]),
                    )
                    conn.execute(
                        "DELETE FROM sourcebook_chunks_vec WHERE chunk_id = ?", (row["id"],)
                    )
                # chunks and attachments cascade
                conn.execute("DELETE FROM sourcebooks WHERE id = ?", (sourcebook_id,))

        source_path = self._source_file_path(sourcebook_id, filename)
        if source_path.exists():
            source_path.unlink()

    def detach_system_profile(self, system_profile: str, sourcebook_id: str) -> None:
        """Remove a System Profile attachment without deleting the Sourcebook."""
        if not self._db_path.exists():
            raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")
        with self._connection() as conn:
            with conn:
                cursor = conn.execute(
                    "DELETE FROM sourcebook_attachments"
                    " WHERE sourcebook_id = ? AND scope_type = 'system_profile' AND scope_id = ?",
                    (sourcebook_id, system_profile),
                )
                if cursor.rowcount == 0:
                    raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")

    def search(
        self,
        query: str,
        limit: int = 10,
        system_profile: str | None = None,
    ) -> list[SourcebookSearchResult]:
        """Hybrid search across the whole library, or only Sourcebooks attached to a System Profile."""
        if not self._db_path.exists():
            return []

        scope_sql = ""
        scope_params: tuple[str, ...] = ()
        if system_profile is not None:
            scope_sql = (
                " AND c.sourcebook_id IN (SELECT sourcebook_id FROM sourcebook_attachments"
                " WHERE scope_type = 'system_profile' AND scope_id = ?)"
            )
            scope_params = (system_profile,)

        with self._connection() as conn:
            scores: dict[int, float] = {}
            candidate_limit = max(limit * 4, 20)

            # 1. FTS5 keyword search
            fts_query = _sanitize_fts_query(query)
            if fts_query:
                fts_rows = conn.execute(
                    f"""
                    SELECT c.id
                    FROM sourcebook_chunks_fts f
                    JOIN sourcebook_chunks c ON c.id = f.rowid
                    WHERE sourcebook_chunks_fts MATCH ?{scope_sql}
                    ORDER BY bm25(sourcebook_chunks_fts)
                    LIMIT ?
                    """,  # noqa: S608 - scope_sql is a fixed fragment
                    (fts_query, *scope_params, candidate_limit),
                ).fetchall()
                _accumulate_rrf(scores, [int(row["id"]) for row in fts_rows])

            # 2. sqlite-vec semantic search. KNN runs over the whole library, then is scoped,
            # so over-fetch when scoping to keep recall.
            query_vec = self._embedder.embed([query])[0]
            knn_k = candidate_limit if system_profile is None else max(candidate_limit * 10, 200)
            vec_rows = conn.execute(
                """
                SELECT chunk_id, distance
                FROM sourcebook_chunks_vec
                WHERE embedding MATCH ? AND k = ?
                ORDER BY distance
                """,
                (_serialize_f32(query_vec), knn_k),
            ).fetchall()
            vec_ids = [int(row["chunk_id"]) for row in vec_rows]
            if system_profile is not None and vec_ids:
                marks = ",".join("?" for _ in vec_ids)
                allowed = {
                    int(row["id"])
                    for row in conn.execute(
                        f"SELECT c.id FROM sourcebook_chunks c WHERE c.id IN ({marks}){scope_sql}",  # noqa: S608 - ids and fixed scope fragment only
                        (*vec_ids, *scope_params),
                    ).fetchall()
                }
                vec_ids = [cid for cid in vec_ids if cid in allowed]
            _accumulate_rrf(scores, vec_ids[:candidate_limit])

            if not scores:
                return []

            ranked_ids = sorted(scores.keys(), key=lambda cid: scores[cid], reverse=True)[:limit]
            placeholders = ",".join("?" for _ in ranked_ids)
            chunk_rows = conn.execute(
                f"""
                SELECT id, sourcebook_id, filename, page, chunk_index, content
                FROM sourcebook_chunks
                WHERE id IN ({placeholders})
                """,  # noqa: S608 - placeholders are "?" only
                ranked_ids,
            ).fetchall()
            by_id = {int(row["id"]): row for row in chunk_rows}

            results: list[SourcebookSearchResult] = []
            for cid in ranked_ids:
                row = by_id.get(cid)
                if row is None:
                    continue
                results.append(
                    SourcebookSearchResult(
                        sourcebook_id=row["sourcebook_id"],
                        filename=row["filename"],
                        page=row["page"],
                        chunk_index=row["chunk_index"],
                        content=row["content"],
                        score=round(scores[cid], 6),
                    )
                )
            return results

    def chunks_for_rulebook(
        self,
        system_profile: str,
        rulebook_id: str,
        *,
        limit: int | None = None,
    ) -> list[dict[str, object]]:
        """Return chunks for a rulebook, ordered by ``chunk_index``."""
        if not self._db_path.exists():
            return []
        if limit is not None and limit <= 0:
            return []
        sql = """
            SELECT filename, content, page, chunk_index
            FROM rulebook_chunks
            WHERE rulebook_id = ? AND system_profile = ?
            ORDER BY chunk_index
        """
        params: tuple[object, ...] = (rulebook_id, system_profile)
        if limit is not None:
            sql += " LIMIT ?"
            params = (rulebook_id, system_profile, limit)
        with self._connection() as conn:
            rows = conn.execute(sql, params).fetchall()
            return [
                {
                    "filename": row["filename"],
                    "content": row["content"],
                    "page": row["page"],
                    "chunk_index": row["chunk_index"],
                }
                for row in rows
            ]
