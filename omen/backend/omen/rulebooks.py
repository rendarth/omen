from __future__ import annotations

import hashlib
import math
import re
import sqlite3
import struct
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Protocol

import pymupdf
import sqlite_vec

from omen.models import RulebookSearchResult, RulebookSummary

SUPPORTED_EXTENSIONS = {".pdf", ".md", ".markdown", ".txt"}
CHUNK_MAX_CHARS = 800
CHUNK_OVERLAP_CHARS = 100
RRF_K = 60


class UnsupportedRulebookError(ValueError):
    """Raised when an uploaded Rulebook has an unsupported format or cannot be parsed."""


class RulebookNotFoundError(KeyError):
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
        raise UnsupportedRulebookError(f"Failed to open PDF: {exc}") from exc

    chunks: list[ExtractedChunk] = []
    chunk_index = 0
    try:
        for page_num, page in enumerate(doc, start=1):
            blocks = page.get_text("blocks")
            # Keep text blocks (block_type == 0) and sort top-to-bottom, left-to-right
            text_blocks = [b for b in blocks if len(b) >= 7 and b[6] == 0 and str(b[4]).strip()]
            text_blocks.sort(key=lambda b: (round(float(b[1]), 1), round(float(b[0]), 1)))
            page_text = "\n\n".join(str(b[4]).strip() for b in text_blocks)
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
        raise UnsupportedRulebookError("Rulebook text file must be valid UTF-8.") from exc
    return _chunk_text(text, page=None, start_index=0)


def extract_rulebook_chunks(filename: str, data: bytes) -> list[ExtractedChunk]:
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise UnsupportedRulebookError(
            f"Unsupported Rulebook format '{ext or 'none'}'. Supported: .pdf, .md, .markdown, .txt"
        )
    if not data:
        raise UnsupportedRulebookError("Rulebook file is empty.")

    if ext == ".pdf":
        chunks = _extract_pdf_chunks(data)
    else:
        chunks = _extract_text_chunks(data)

    if not chunks:
        raise UnsupportedRulebookError("Rulebook contains no extractable text.")
    return chunks


def _sanitize_fts_query(query: str) -> str:
    tokens = re.findall(r"[a-zA-Z0-9_]+", query)
    if not tokens:
        return ""
    return " OR ".join(f'"{t}"' for t in tokens)


class RulebookStore:
    def __init__(
        self,
        db_path: Path,
        embedding_provider: EmbeddingProvider | None = None,
    ) -> None:
        self._db_path = db_path
        self._embedder: EmbeddingProvider = embedding_provider or HashEmbeddingProvider()
        self._initialized = False

    def _connect(self) -> sqlite3.Connection:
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
        return conn

    def _init_schema(self, conn: sqlite3.Connection) -> None:
        dim = self._embedder.dimensions
        conn.executescript(
            f"""
            CREATE TABLE IF NOT EXISTS rulebooks (
                id TEXT PRIMARY KEY,
                system_profile TEXT NOT NULL,
                filename TEXT NOT NULL,
                content_type TEXT NOT NULL,
                chunk_count INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS rulebook_chunks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                rulebook_id TEXT NOT NULL REFERENCES rulebooks(id) ON DELETE CASCADE,
                system_profile TEXT NOT NULL,
                filename TEXT NOT NULL,
                page INTEGER,
                chunk_index INTEGER NOT NULL,
                content TEXT NOT NULL
            );

            CREATE VIRTUAL TABLE IF NOT EXISTS rulebook_chunks_fts USING fts5(
                content,
                content='rulebook_chunks',
                content_rowid='id'
            );

            CREATE VIRTUAL TABLE IF NOT EXISTS rulebook_chunks_vec USING vec0(
                chunk_id INTEGER PRIMARY KEY,
                embedding float[{dim}]
            );
            """
        )

    def ingest(
        self,
        system_profile: str,
        filename: str,
        content_type: str,
        data: bytes,
    ) -> RulebookSummary:
        chunks = extract_rulebook_chunks(filename, data)
        embeddings = self._embedder.embed([c.content for c in chunks])
        rulebook_id = uuid.uuid4().hex[:12]
        created_at = datetime.now(timezone.utc).isoformat()

        conn = self._connect()
        try:
            with conn:
                conn.execute(
                    """
                    INSERT INTO rulebooks (id, system_profile, filename, content_type, chunk_count, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (rulebook_id, system_profile, filename, content_type, len(chunks), created_at),
                )
                for chunk, embedding in zip(chunks, embeddings, strict=True):
                    cursor = conn.execute(
                        """
                        INSERT INTO rulebook_chunks (rulebook_id, system_profile, filename, page, chunk_index, content)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (
                            rulebook_id,
                            system_profile,
                            filename,
                            chunk.page,
                            chunk.chunk_index,
                            chunk.content,
                        ),
                    )
                    chunk_id = cursor.lastrowid
                    conn.execute(
                        "INSERT INTO rulebook_chunks_fts(rowid, content) VALUES (?, ?)",
                        (chunk_id, chunk.content),
                    )
                    conn.execute(
                        "INSERT INTO rulebook_chunks_vec(chunk_id, embedding) VALUES (?, ?)",
                        (chunk_id, _serialize_f32(embedding)),
                    )
        finally:
            conn.close()

        return RulebookSummary(
            id=rulebook_id,
            system_profile=system_profile,
            filename=filename,
            content_type=content_type,
            chunk_count=len(chunks),
            created_at=created_at,
        )

    def list_by_profile(self, system_profile: str) -> list[RulebookSummary]:
        if not self._db_path.exists():
            return []
        conn = self._connect()
        try:
            rows = conn.execute(
                """
                SELECT id, system_profile, filename, content_type, chunk_count, created_at
                FROM rulebooks
                WHERE system_profile = ?
                ORDER BY created_at DESC
                """,
                (system_profile,),
            ).fetchall()
            return [
                RulebookSummary(
                    id=row["id"],
                    system_profile=row["system_profile"],
                    filename=row["filename"],
                    content_type=row["content_type"],
                    chunk_count=row["chunk_count"],
                    created_at=row["created_at"],
                )
                for row in rows
            ]
        finally:
            conn.close()

    def delete(self, system_profile: str, rulebook_id: str) -> None:
        if not self._db_path.exists():
            raise RulebookNotFoundError(f"Rulebook '{rulebook_id}' not found.")
        conn = self._connect()
        try:
            with conn:
                chunk_rows = conn.execute(
                    "SELECT id, content FROM rulebook_chunks WHERE rulebook_id = ? AND system_profile = ?",
                    (rulebook_id, system_profile),
                ).fetchall()
                existing = conn.execute(
                    "SELECT 1 FROM rulebooks WHERE id = ? AND system_profile = ?",
                    (rulebook_id, system_profile),
                ).fetchone()
                if existing is None:
                    raise RulebookNotFoundError(f"Rulebook '{rulebook_id}' not found.")

                for row in chunk_rows:
                    conn.execute(
                        "INSERT INTO rulebook_chunks_fts(rulebook_chunks_fts, rowid, content) VALUES('delete', ?, ?)",
                        (row["id"], row["content"]),
                    )
                    conn.execute(
                        "DELETE FROM rulebook_chunks_vec WHERE chunk_id = ?",
                        (row["id"],),
                    )
                conn.execute(
                    "DELETE FROM rulebooks WHERE id = ? AND system_profile = ?",
                    (rulebook_id, system_profile),
                )
        finally:
            conn.close()

    def search(
        self,
        system_profile: str,
        query: str,
        limit: int = 10,
    ) -> list[RulebookSearchResult]:
        if not self._db_path.exists():
            return []

        conn = self._connect()
        try:
            scores: dict[int, float] = {}
            candidate_limit = max(limit * 4, 20)

            # 1. FTS5 keyword search
            fts_query = _sanitize_fts_query(query)
            if fts_query:
                fts_rows = conn.execute(
                    """
                    SELECT c.id
                    FROM rulebook_chunks_fts f
                    JOIN rulebook_chunks c ON c.id = f.rowid
                    WHERE rulebook_chunks_fts MATCH ? AND c.system_profile = ?
                    ORDER BY bm25(rulebook_chunks_fts)
                    LIMIT ?
                    """,
                    (fts_query, system_profile, candidate_limit),
                ).fetchall()
                for rank, row in enumerate(fts_rows, start=1):
                    cid = int(row["id"])
                    scores[cid] = scores.get(cid, 0.0) + 1.0 / (RRF_K + rank)

            # 2. sqlite-vec semantic search
            query_vec = self._embedder.embed([query])[0]
            vec_rows = conn.execute(
                """
                SELECT v.chunk_id, v.distance
                FROM rulebook_chunks_vec v
                JOIN rulebook_chunks c ON c.id = v.chunk_id
                WHERE v.embedding MATCH ? AND k = ? AND c.system_profile = ?
                ORDER BY v.distance
                """,
                (_serialize_f32(query_vec), candidate_limit, system_profile),
            ).fetchall()
            for rank, row in enumerate(vec_rows, start=1):
                cid = int(row["chunk_id"])
                scores[cid] = scores.get(cid, 0.0) + 1.0 / (RRF_K + rank)

            if not scores:
                return []

            ranked_ids = sorted(scores.keys(), key=lambda cid: scores[cid], reverse=True)[:limit]
            placeholders = ",".join("?" for _ in ranked_ids)
            chunk_rows = conn.execute(
                f"""
                SELECT id, rulebook_id, filename, page, chunk_index, content
                FROM rulebook_chunks
                WHERE id IN ({placeholders})
                """,
                ranked_ids,
            ).fetchall()
            by_id = {int(row["id"]): row for row in chunk_rows}

            results: list[RulebookSearchResult] = []
            for cid in ranked_ids:
                row = by_id.get(cid)
                if row is None:
                    continue
                results.append(
                    RulebookSearchResult(
                        rulebook_id=row["rulebook_id"],
                        filename=row["filename"],
                        page=row["page"],
                        chunk_index=row["chunk_index"],
                        content=row["content"],
                        score=round(scores[cid], 6),
                    )
                )
            return results
        finally:
            conn.close()
