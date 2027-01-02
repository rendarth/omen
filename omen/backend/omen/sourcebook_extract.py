from __future__ import annotations

import hashlib
import math
import re
import struct
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

import pymupdf

SUPPORTED_EXTENSIONS = {".pdf", ".md", ".markdown", ".txt"}
CHUNK_MAX_CHARS = 800
CHUNK_OVERLAP_CHARS = 100
RRF_K = 60


class UnsupportedSourcebookError(ValueError):
    """Raised when an uploaded Sourcebook has an unsupported format or cannot be parsed."""


class InvalidSourcebookTagError(ValueError):
    """Raised when a Sourcebook role tag is not one of the allowed tags."""


class SourcebookNotFoundError(KeyError):
    """Raised when a Sourcebook does not exist."""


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
        raise UnsupportedSourcebookError("Sourcebook text file must be valid UTF-8.") from exc
    return _chunk_text(text, page=None, start_index=0)


def extract_sourcebook_chunks(filename: str, data: bytes) -> list[ExtractedChunk]:
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise UnsupportedSourcebookError(
            f"Unsupported Sourcebook format '{ext or 'none'}'. Supported: .pdf, .md, .markdown, .txt"
        )
    if not data:
        raise UnsupportedSourcebookError("Sourcebook file is empty.")

    if ext == ".pdf":
        chunks = _extract_pdf_chunks(data)
    else:
        chunks = _extract_text_chunks(data)

    if not chunks:
        raise UnsupportedSourcebookError("Sourcebook contains no extractable text.")
    return chunks


def _sanitize_fts_query(query: str) -> str:
    tokens = re.findall(r"[a-zA-Z0-9_]+", query)
    if not tokens:
        return ""
    return " OR ".join(f'"{t}"' for t in tokens)


def _accumulate_rrf(scores: dict[int, float], chunk_ids: list[int]) -> None:
    for rank, cid in enumerate(chunk_ids, start=1):
        scores[cid] = scores.get(cid, 0.0) + 1.0 / (RRF_K + rank)
