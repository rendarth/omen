from __future__ import annotations

import re
import sqlite3
from collections.abc import Callable
from pathlib import Path


def safe_filename(filename: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(filename).name).strip("._")
    return cleaned or "rulebook"


def migrate_legacy_rulebooks(
    conn: sqlite3.Connection,
    legacy_files_dir: Path,
    source_file_path: Callable[[str, str], Path],
) -> None:
    """Fold System Profile-scoped rulebooks into the global library, attached to their profile."""
    legacy = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='rulebooks'"
    ).fetchone()
    if legacy is None:
        return
    with conn:
        for book in conn.execute("SELECT * FROM rulebooks").fetchall():
            conn.execute(
                "INSERT OR IGNORE INTO sourcebooks (id, filename, content_type, chunk_count, tags, created_at)"
                " VALUES (?, ?, ?, ?, '[]', ?)",
                (
                    book["id"],
                    book["filename"],
                    book["content_type"],
                    book["chunk_count"],
                    book["created_at"],
                ),
            )
            conn.execute(
                "INSERT OR IGNORE INTO sourcebook_attachments VALUES (?, 'system_profile', ?)",
                (book["id"], book["system_profile"]),
            )
            old_file = (
                legacy_files_dir
                / book["system_profile"]
                / (f"{book['id']}-{safe_filename(book['filename'])}")
            )
            if old_file.exists():
                new_file = source_file_path(book["id"], book["filename"])
                new_file.parent.mkdir(parents=True, exist_ok=True)
                old_file.replace(new_file)
            for chunk in conn.execute(
                "SELECT id, filename, page, chunk_index, content FROM rulebook_chunks WHERE rulebook_id = ?",
                (book["id"],),
            ).fetchall():
                embedding = conn.execute(
                    "SELECT embedding FROM rulebook_chunks_vec WHERE chunk_id = ?",
                    (chunk["id"],),
                ).fetchone()
                cursor = conn.execute(
                    "INSERT INTO sourcebook_chunks (sourcebook_id, filename, page, chunk_index, content)"
                    " VALUES (?, ?, ?, ?, ?)",
                    (
                        book["id"],
                        chunk["filename"],
                        chunk["page"],
                        chunk["chunk_index"],
                        chunk["content"],
                    ),
                )
                conn.execute(
                    "INSERT INTO sourcebook_chunks_fts(rowid, content) VALUES (?, ?)",
                    (cursor.lastrowid, chunk["content"]),
                )
                if embedding is not None:
                    conn.execute(
                        "INSERT INTO sourcebook_chunks_vec(chunk_id, embedding) VALUES (?, ?)",
                        (cursor.lastrowid, embedding["embedding"]),
                    )
        conn.execute("DROP TABLE rulebook_chunks_fts")
        conn.execute("DROP TABLE rulebook_chunks_vec")
        conn.execute("DROP TABLE rulebook_chunks")
        conn.execute("DROP TABLE rulebooks")
