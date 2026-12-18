"""The Spoiler Gate (ADR-0002): one home for visibility tags and DM-only fences.

Pure module: no entity-model imports, so ``models`` and ``entities`` can depend on it.
It owns the visibility tag grammar (``public | dm-only | npc:<id>``), the ``:::dm-only``
fence syntax used in entity Markdown, and the deterministic stripping applied before
any text reaches an LLM. Every read path fails closed: an unknown or malformed tag
is treated as ``dm-only``.
"""

import re

PUBLIC = "public"
DM_ONLY = "dm-only"
SOURCEBOOK_DEFAULT_VISIBILITY = DM_ONLY
ADVENTURE_RAIL_DEFAULT_VISIBILITY = DM_ONLY

_VISIBILITY_TAG_RE = re.compile(r"^(?:public|dm-only|npc:[a-z0-9_-]+)$")

_DM_FENCE_OPEN_RE = re.compile(r"^:::\s*dm-only\s*$", re.IGNORECASE)
_DM_FENCE_CLOSE_RE = re.compile(r"^:::\s*$")
_FRONTMATTER_RE = re.compile(r"\A---\s*\n.*?\n---\s*\n?", re.DOTALL)
_DM_COMMENT_BLOCK_RE = re.compile(
    r"<!--\s*dm-only\s*-->.*?<!--\s*/dm-only\s*-->",
    re.DOTALL | re.IGNORECASE,
)
_DM_FENCE_BLOCK_RE = re.compile(
    r":::\s*dm-only\b.*?:::",
    re.DOTALL | re.IGNORECASE,
)
_NPC_COMMENT_BLOCK_RE = re.compile(
    r"<!--\s*npc:([a-zA-Z0-9_-]+)\s*-->(.*?)<!--\s*/npc:\1\s*-->",
    re.DOTALL | re.IGNORECASE,
)
_HEADING_RE = re.compile(r"^(#{1,6})\s+(.*)$")
# Deliberate over-strip: any heading mentioning "dm only" hides its section.
# Losing a little NPC context is cheaper than leaking a secret.
_DM_HEADING_RE = re.compile(r"\bdm[\s-]*only\b", re.IGNORECASE)


def validate_visibility(value: str) -> str:
    """Write path: return the canonical tag, or raise ``ValueError`` if not in the grammar."""
    normalized = value.strip().lower()
    if not normalized:
        return PUBLIC
    if not _VISIBILITY_TAG_RE.fullmatch(normalized):
        raise ValueError("visibility must be 'public', 'dm-only', or 'npc:<npc-slug>'")
    return normalized


def normalize_visibility(value: object) -> str:
    """Read path: canonicalise a tag from a hand-editable file; fail closed.

    Missing or blank means ``public``; anything outside the grammar means ``dm-only``.
    The file on disk is never rewritten (ADR-0001).
    """
    if value is None:
        return PUBLIC
    text = str(value).strip().lower()
    if not text:
        return PUBLIC
    return text if _VISIBILITY_TAG_RE.fullmatch(text) else DM_ONLY


def is_visible_to_npc(visibility: str, speaking_npc_slug: str) -> bool:
    tag = normalize_visibility(visibility)
    if tag == PUBLIC:
        return True
    if tag.startswith("npc:"):
        return tag[4:] == speaking_npc_slug.strip().lower()
    return False


def is_dm_fence_open(line: str) -> bool:
    return _DM_FENCE_OPEN_RE.match(line.strip()) is not None


def is_dm_fence_close(line: str) -> bool:
    return _DM_FENCE_CLOSE_RE.match(line.strip()) is not None


def wrap_dm_only(text: str) -> str:
    cleaned = unwrap_dm_only(text)
    if not cleaned:
        return ""
    return f":::dm-only\n{cleaned}\n:::"


def unwrap_dm_only(text: str) -> str:
    """Strip ``:::dm-only`` fence markers from a DM-Only Notes section body.

    Fence markers are demarcation syntax, not content: any fence arrangement
    (including hand-edited trailing lines after the closing fence, or fences
    nested by earlier bugs) round-trips to clean prose that ``wrap_dm_only``
    re-wraps exactly once.
    """
    stripped = text.strip()
    if not stripped:
        return ""
    content_lines = [
        line
        for line in stripped.splitlines()
        if not is_dm_fence_open(line) and not is_dm_fence_close(line)
    ]
    return "\n".join(content_lines).strip()


def strip_restricted_markdown(
    text: str,
    speaking_npc_slug: str | None = None,
) -> str:
    """Deterministically strip frontmatter, dm-only sections/blocks, and foreign npc:<id> blocks."""
    cleaned = _FRONTMATTER_RE.sub("", text)
    cleaned = _DM_COMMENT_BLOCK_RE.sub("", cleaned)
    cleaned = _DM_FENCE_BLOCK_RE.sub("", cleaned)

    target_slug = speaking_npc_slug.strip().lower() if speaking_npc_slug else None

    def _replace_npc_block(match: re.Match[str]) -> str:
        scoped_id = match.group(1).strip().lower()
        if target_slug is not None and scoped_id == target_slug:
            return match.group(2).strip()
        return ""

    cleaned = _NPC_COMMENT_BLOCK_RE.sub(_replace_npc_block, cleaned)

    output_lines: list[str] = []
    skip_until_level: int | None = None
    for line in cleaned.splitlines():
        heading_match = _HEADING_RE.match(line)
        if heading_match:
            level = len(heading_match.group(1))
            heading_text = heading_match.group(2)
            if skip_until_level is not None and level <= skip_until_level:
                skip_until_level = None
            if _DM_HEADING_RE.search(heading_text):
                skip_until_level = level
                continue
        if skip_until_level is None:
            output_lines.append(line)

    return "\n".join(output_lines).strip()
