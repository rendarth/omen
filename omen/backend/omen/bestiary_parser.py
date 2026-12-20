"""Deterministic bestiary stat-block parser for uploaded sourcebooks."""

from __future__ import annotations

import re

from omen.campaigns import slugify
from omen.models import BestiaryEntryWrite

_HEADING_RE = re.compile(r"^#{1,4}\s+(.+?)\s*$")
_AC_RE = re.compile(r"(?:armor\s+class|\bAC)\s*[:\-]?\s*(\d+)", re.IGNORECASE)
_HP_RE = re.compile(r"(?:hit\s+points|\bHP)\s*[:\-]?\s*(\d+)", re.IGNORECASE)
_CR_RE = re.compile(
    r"(?:challenge(?:\s+rating)?|\bCR|\blevel)\s*[:\-]?\s*([0-9]+(?:/[0-9]+)?)",
    re.IGNORECASE,
)
_TYPE_LINE_RE = re.compile(
    r"^(?:type\s*[:\-]\s*(.+)|(?:tiny|small|medium|large|huge|gargantuan)\s+([a-zA-Z][a-zA-Z\s-]{1,30}?)(?:,|$))",
    re.IGNORECASE,
)
_ATTACK_BULLET_RE = re.compile(r"^\s*[-*•]\s+(.+?)\s*$")


def _parse_threat_value(raw: str) -> float:
    raw = raw.strip()
    if "/" in raw:
        parts = raw.split("/", 1)
        try:
            denom = float(parts[1])
            return float(parts[0]) / denom if denom > 0 else 1.0
        except ValueError:
            return 1.0
    try:
        return max(0.0, float(raw))
    except ValueError:
        return 1.0


def _extract_entry_from_block(
    name: str, lines: list[str], source_label: str
) -> BestiaryEntryWrite | None:
    block_text = "\n".join(lines)
    ac_match = _AC_RE.search(block_text)
    hp_match = _HP_RE.search(block_text)
    if not ac_match or not hp_match:
        return None

    ac = int(ac_match.group(1))
    hp = int(hp_match.group(1))
    if hp <= 0:
        return None

    cr_match = _CR_RE.search(block_text)
    threat_value = _parse_threat_value(cr_match.group(1)) if cr_match else 1.0

    role = "Monster"
    for line in lines:
        type_match = _TYPE_LINE_RE.match(line.strip())
        if type_match:
            raw_cat = (type_match.group(1) or type_match.group(2) or "").strip()
            if raw_cat:
                role = raw_cat.split(",")[0].strip().title()
                break

    attacks: list[str] = []
    in_attacks_section = False
    for line in lines:
        stripped = line.strip()
        if re.match(r"^(?:#{1,6}\s*)?(?:attacks|actions)\s*:?\s*$", stripped, re.IGNORECASE):
            in_attacks_section = True
            continue
        if in_attacks_section and stripped.startswith("#"):
            in_attacks_section = False
            continue
        bullet = _ATTACK_BULLET_RE.match(line)
        if bullet and (in_attacks_section or ":" in bullet.group(1)):
            attacks.append(bullet.group(1).strip())

    clean_name = name.strip().strip("*_").strip()
    if not clean_name or len(clean_name) > 80:
        return None

    return BestiaryEntryWrite(
        name=clean_name,
        role=role,
        threat_value=threat_value,
        max_hp=hp,
        defense=ac,
        attacks=attacks[:10],
        tags=["sourcebook"],
        notes=f"Imported from sourcebook: {source_label}",
    )


def extract_bestiary_entries_from_text(text: str, source_label: str) -> list[BestiaryEntryWrite]:
    """Extract creature stat blocks from Markdown or plain text sourcebook content."""
    if not text.strip():
        return []

    lines = text.splitlines()
    blocks: list[tuple[str, list[str]]] = []

    # Pass 1: Markdown heading-delimited blocks
    current_heading: str | None = None
    current_lines: list[str] = []
    for line in lines:
        heading_match = _HEADING_RE.match(line.strip())
        if heading_match:
            if current_heading is not None:
                blocks.append((current_heading, current_lines))
            current_heading = heading_match.group(1).strip()
            current_lines = []
        elif current_heading is not None:
            current_lines.append(line)
    if current_heading is not None:
        blocks.append((current_heading, current_lines))

    entries: list[BestiaryEntryWrite] = []
    seen_slugs: set[str] = set()
    for heading, body_lines in blocks:
        entry = _extract_entry_from_block(heading, body_lines, source_label)
        if entry is not None:
            slug = slugify(entry.name)
            if slug and slug not in seen_slugs:
                seen_slugs.add(slug)
                entries.append(entry)

    if entries:
        return entries

    # Pass 2: Plaintext / PDF fallback — split on blank-line paragraphs where a
    # title line is followed by AC/Armor Class and HP/Hit Points.
    paragraphs = re.split(r"\n\s*\n", text.strip())
    for para in paragraphs:
        para_lines = [ln.strip() for ln in para.splitlines() if ln.strip()]
        if len(para_lines) < 2:
            continue
        candidate_name = para_lines[0]
        if _AC_RE.search(candidate_name) or _HP_RE.search(candidate_name):
            continue
        entry = _extract_entry_from_block(candidate_name, para_lines[1:], source_label)
        if entry is not None:
            slug = slugify(entry.name)
            if slug and slug not in seen_slugs:
                seen_slugs.add(slug)
                entries.append(entry)

    return entries
