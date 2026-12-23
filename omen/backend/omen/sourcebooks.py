from __future__ import annotations

import json
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

import sqlite_vec

from omen.models import (
    CampaignSourcebookSummary,
    SourcebookSearchResult,
    SourcebookSummary,
)
from omen.sourcebook_extract import (
    EmbeddingProvider,
    ExtractedChunk,
    HashEmbeddingProvider,
    InvalidSourcebookTagError,
    SourcebookNotFoundError,
    UnsupportedSourcebookError,
    _accumulate_rrf,
    _sanitize_fts_query,
    _serialize_f32,
    extract_sourcebook_chunks,
)
from omen.sourcebook_migration import migrate_legacy_rulebooks, safe_filename

__all__ = [
    "SOURCEBOOK_TAGS",
    "AttachmentScope",
    "EmbeddingProvider",
    "HashEmbeddingProvider",
    "InvalidSourcebookTagError",
    "SourcebookNotFoundError",
    "SourcebookStore",
    "UnsupportedSourcebookError",
    "extract_sourcebook_chunks",
]

SOURCEBOOK_TAGS = ("Rules", "Bestiary", "Adventure", "Setting")
AttachmentScope = Literal["system_profile", "campaign"]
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

    @staticmethod
    def _insert_chunks(
        conn: sqlite3.Connection,
        sourcebook_id: str,
        filename: str,
        chunks: list[ExtractedChunk],
        embeddings: list[list[float]],
    ) -> None:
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
                self._insert_chunks(conn, sourcebook_id, filename, chunks, embeddings)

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

    def list_by_scope(self, scope_type: AttachmentScope, scope_id: str) -> list[SourcebookSummary]:
        if not self._db_path.exists():
            return []
        with self._connection() as conn:
            rows = conn.execute(
                """
                SELECT s.* FROM sourcebooks s
                JOIN sourcebook_attachments a ON a.sourcebook_id = s.id
                WHERE a.scope_type = ? AND a.scope_id = ?
                ORDER BY s.created_at DESC
                """,
                (scope_type, scope_id),
            ).fetchall()
            return [self._summary(row) for row in rows]

    def list_by_profile(self, system_profile: str) -> list[SourcebookSummary]:
        return self.list_by_scope("system_profile", system_profile)

    def list_for_campaign(
        self, campaign_slug: str, system_profile: str
    ) -> list[CampaignSourcebookSummary]:
        if not self._db_path.exists():
            return []
        with self._connection() as conn:
            rows = conn.execute(
                """
                SELECT
                    s.*,
                    MAX(CASE WHEN a.scope_type = 'campaign' AND a.scope_id = ? THEN 1 ELSE 0 END)
                        AS attached_directly,
                    MAX(CASE WHEN a.scope_type = 'system_profile' AND a.scope_id = ? THEN 1 ELSE 0 END)
                        AS inherited_from_profile
                FROM sourcebooks s
                JOIN sourcebook_attachments a ON a.sourcebook_id = s.id
                WHERE (a.scope_type = 'campaign' AND a.scope_id = ?)
                   OR (a.scope_type = 'system_profile' AND a.scope_id = ?)
                GROUP BY s.id
                ORDER BY s.created_at DESC
                """,
                (campaign_slug, system_profile, campaign_slug, system_profile),
            ).fetchall()
            return [
                CampaignSourcebookSummary(
                    id=row["id"],
                    filename=row["filename"],
                    content_type=row["content_type"],
                    chunk_count=row["chunk_count"],
                    tags=json.loads(row["tags"]),
                    created_at=row["created_at"],
                    attached_directly=bool(row["attached_directly"]),
                    inherited_from_profile=bool(row["inherited_from_profile"]),
                )
                for row in rows
            ]

    def attach(
        self, sourcebook_id: str, scope_type: AttachmentScope, scope_id: str
    ) -> SourcebookSummary:
        """Attach an existing Sourcebook to a System Profile or Campaign (idempotent)."""
        if not self._db_path.exists():
            raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")
        with self._connection() as conn:
            row = conn.execute(
                "SELECT * FROM sourcebooks WHERE id = ?", (sourcebook_id,)
            ).fetchone()
            if row is None:
                raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")
            with conn:
                conn.execute(
                    "INSERT OR IGNORE INTO sourcebook_attachments (sourcebook_id, scope_type, scope_id)"
                    " VALUES (?, ?, ?)",
                    (sourcebook_id, scope_type, scope_id),
                )
            return self._summary(row)

    def detach(self, sourcebook_id: str, scope_type: AttachmentScope, scope_id: str) -> None:
        """Detach a Sourcebook from a System Profile or Campaign without deleting it."""
        if not self._db_path.exists():
            raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")
        with self._connection() as conn:
            with conn:
                cursor = conn.execute(
                    "DELETE FROM sourcebook_attachments"
                    " WHERE sourcebook_id = ? AND scope_type = ? AND scope_id = ?",
                    (sourcebook_id, scope_type, scope_id),
                )
                if cursor.rowcount == 0:
                    raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")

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

    def search(
        self,
        query: str,
        limit: int = 10,
        system_profile: str | None = None,
        campaign_slug: str | None = None,
    ) -> list[SourcebookSearchResult]:
        """Hybrid search across the library, a System Profile, or a Campaign (including inherited)."""
        if not self._db_path.exists():
            return []

        scope_sql = ""
        scope_params: tuple[str, ...] = ()
        is_scoped = system_profile is not None or campaign_slug is not None
        if campaign_slug is not None and system_profile is not None:
            scope_sql = (
                " AND c.sourcebook_id IN (SELECT sourcebook_id FROM sourcebook_attachments"
                " WHERE (scope_type = 'campaign' AND scope_id = ?)"
                " OR (scope_type = 'system_profile' AND scope_id = ?))"
            )
            scope_params = (campaign_slug, system_profile)
        elif campaign_slug is not None:
            scope_sql = (
                " AND c.sourcebook_id IN (SELECT sourcebook_id FROM sourcebook_attachments"
                " WHERE scope_type = 'campaign' AND scope_id = ?)"
            )
            scope_params = (campaign_slug,)
        elif system_profile is not None:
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
            knn_k = candidate_limit if not is_scoped else max(candidate_limit * 10, 200)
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
            if is_scoped and vec_ids:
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
        _ = system_profile
        sql = """
            SELECT filename, content, page, chunk_index
            FROM sourcebook_chunks
            WHERE sourcebook_id = ?
            ORDER BY chunk_index
        """
        params: tuple[object, ...] = (rulebook_id,)
        if limit is not None:
            sql += " LIMIT ?"
            params = (rulebook_id, limit)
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

    def get_full_text(self, sourcebook_id: str) -> tuple[str, str]:
        """Return ``(filename, full_text)`` for a sourcebook, joined from its chunks."""
        if not self._db_path.exists():
            raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")
        with self._connection() as conn:
            row = conn.execute(
                "SELECT filename FROM sourcebooks WHERE id = ?",
                (sourcebook_id,),
            ).fetchone()
            if row is None:
                raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")
            filename = str(row["filename"])
            chunk_rows = conn.execute(
                "SELECT content FROM sourcebook_chunks WHERE sourcebook_id = ? ORDER BY chunk_index",
                (sourcebook_id,),
            ).fetchall()
        full_text = "\n\n".join(str(r["content"]) for r in chunk_rows)
        return filename, full_text

    def resync(self, sourcebook_id: str) -> SourcebookSummary:
        """Re-extract and re-index a sourcebook from its persisted file on disk."""
        if not self._db_path.exists():
            raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")
        with self._connection() as conn:
            row = conn.execute(
                "SELECT id, filename, content_type, chunk_count, tags, created_at"
                " FROM sourcebooks WHERE id = ?",
                (sourcebook_id,),
            ).fetchone()
            if row is None:
                raise SourcebookNotFoundError(f"Sourcebook '{sourcebook_id}' not found.")
            filename = str(row["filename"])
            content_type = str(row["content_type"])
            tags = list(json.loads(row["tags"])) if row["tags"] else []
            created_at = str(row["created_at"])

            source_path = self._source_file_path(sourcebook_id, filename)
            if not source_path.is_file():
                raise UnsupportedSourcebookError(
                    f"Source file for '{filename}' is missing on disk and cannot be resynced."
                )
            data = source_path.read_bytes()
            chunks = extract_sourcebook_chunks(filename, data)
            embeddings = self._embedder.embed([c.content for c in chunks])

            with conn:
                old_chunk_ids = [
                    r["id"]
                    for r in conn.execute(
                        "SELECT id FROM sourcebook_chunks WHERE sourcebook_id = ?",
                        (sourcebook_id,),
                    ).fetchall()
                ]
                for cid in old_chunk_ids:
                    conn.execute("DELETE FROM sourcebook_chunks_fts WHERE rowid = ?", (cid,))
                    conn.execute("DELETE FROM sourcebook_chunks_vec WHERE chunk_id = ?", (cid,))
                conn.execute(
                    "DELETE FROM sourcebook_chunks WHERE sourcebook_id = ?",
                    (sourcebook_id,),
                )
                self._insert_chunks(conn, sourcebook_id, filename, chunks, embeddings)
                conn.execute(
                    "UPDATE sourcebooks SET chunk_count = ? WHERE id = ?",
                    (len(chunks), sourcebook_id),
                )

        return SourcebookSummary(
            id=sourcebook_id,
            filename=filename,
            content_type=content_type,
            chunk_count=len(chunks),
            tags=tags,
            created_at=created_at,
        )
