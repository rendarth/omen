import re
from dataclasses import dataclass
from pathlib import Path
from typing import NamedTuple

import yaml

from omen.campaigns import dump_tone_config, parse_tone_config, split_frontmatter
from omen.models import (
    NPCDetail,
    NPCVoiceConfig,
    NPCWrite,
    PCDetail,
    PCWrite,
    PlotThreadDetail,
    PlotThreadWrite,
    QuestDetail,
    QuestWrite,
    SessionDetail,
    SessionWrite,
)
from omen.spoiler_gate import (
    is_dm_fence_close,
    is_dm_fence_open,
    normalize_visibility,
    unwrap_dm_only,
    wrap_dm_only,
)

_LIST_ITEM_MARKER_RE = re.compile(r"^(?:[-*+]|\d+[.)])\s+")

SESSION_KNOWN_SECTIONS = frozenset({"prep", "play log", "recap", "dm-only notes"})
NPC_KNOWN_SECTIONS = frozenset({"relationships", "public knowledge", "dm-only notes"})
PLOT_THREAD_KNOWN_SECTIONS = frozenset(
    {"what happened", "active tensions", "what might happen", "dm-only notes"}
)
QUEST_KNOWN_SECTIONS = frozenset({"objective", "stakes & rewards", "dm-only notes"})
PC_KNOWN_SECTIONS = frozenset({"inventory", "notes", "dm-only notes"})


def safe_markdown_path(directory: Path, slug: str) -> Path:
    """Resolve ``directory / f"{slug}.md"`` while rejecting path traversal."""
    if not slug or "/" in slug or "\\" in slug or ".." in slug:
        raise ValueError(f"Invalid entity slug '{slug}'.")
    return directory / f"{slug}.md"


class ParsedBody(NamedTuple):
    """An entity Markdown body split into known sections and preserved regions.

    ``preamble`` and ``heading`` capture everything outside the recognized H2
    sections so the update path can re-serialize the document without
    clobbering manual edits (ADR-0001).
    """

    sections: dict[str, str]
    extra_sections: list[tuple[str, str]]
    preamble: str
    heading: str


def parse_known_h2_sections(body: str, known_headings: frozenset[str]) -> ParsedBody:
    """Parse known H2 sections while respecting :::dm-only fences.

    Unrecognized top-level H2 sections are preserved as extras, and every
    line before the first H2 (an optional ``# `` title line plus any preamble
    prose, including fenced blocks) is captured verbatim instead of dropped.
    """
    sections: dict[str, list[str]] = {}
    extra_sections: list[tuple[str, list[str]]] = []
    preamble_lines: list[str] = []
    heading = ""
    found_h1 = False
    current_known: str | None = None
    current_extra_idx: int | None = None
    in_dm_only_fence = False

    for line in body.splitlines():
        stripped = line.strip()
        if is_dm_fence_open(stripped):
            in_dm_only_fence = True
        elif is_dm_fence_close(stripped) and in_dm_only_fence:
            in_dm_only_fence = False

        if not in_dm_only_fence and line.startswith("## "):
            raw_heading = line[3:].strip()
            lower_heading = raw_heading.lower()
            if lower_heading in known_headings:
                current_known = lower_heading
                current_extra_idx = None
                sections.setdefault(lower_heading, [])
                continue
            # Preserve unrecognized top-level H2 sections externally added to Markdown
            current_known = None
            extra_sections.append((raw_heading, []))
            current_extra_idx = len(extra_sections) - 1
            continue

        if current_known is not None:
            sections[current_known].append(line)
        elif current_extra_idx is not None:
            extra_sections[current_extra_idx][1].append(line)
        else:
            # Before the first section: optional title H1, then preamble prose.
            # Only an actual ``# `` title line claims the heading; a preceding
            # ``:::dm-only`` fence (open, content, or close) must not consume
            # the H1 slot, otherwise the real heading gets buried in the
            # preamble and re-emitted above it on update (#43).
            # Leading/trailing blank lines enter ``preamble_lines`` and are
            # trimmed by ``.strip()`` when building ``ParsedBody.preamble``.
            if not found_h1 and not in_dm_only_fence and line.startswith("# "):
                found_h1 = True
                heading = line[2:].strip()
                continue
            preamble_lines.append(line)

    parsed_known = {k: "\n".join(v).strip() for k, v in sections.items()}
    parsed_extra = [(h, "\n".join(v).strip()) for h, v in extra_sections]
    return ParsedBody(
        sections=parsed_known,
        extra_sections=parsed_extra,
        preamble="\n".join(preamble_lines).strip(),
        heading=heading,
    )


@dataclass(frozen=True)
class RenderContext:
    """State the renderers need to re-serialize a document losslessly."""

    created_at: str
    updated_at: str
    existing_meta: dict[str, object] | None = None
    extra_sections: list[tuple[str, str]] | None = None
    preamble: str = ""
    heading_override: str | None = None


def render_markdown_document(
    *,
    frontmatter_data: dict[str, object],
    heading: str,
    sections: list[tuple[str, str]],
    extra_sections: list[tuple[str, str]] | None = None,
    preamble: str = "",
) -> str:
    frontmatter = yaml.safe_dump(frontmatter_data, sort_keys=False, allow_unicode=True).strip()
    parts: list[str] = [f"# {heading}"]
    if preamble.strip():
        parts.append(preamble.strip())
    all_sections = list(sections) + (extra_sections or [])
    for section_title, section_body in all_sections:
        cleaned = section_body.strip()
        if cleaned:
            parts.append(f"## {section_title}\n\n{cleaned}")
        else:
            parts.append(f"## {section_title}")
    body = "\n\n".join(parts) + "\n"
    return f"---\n{frontmatter}\n---\n\n{body}"


_render_markdown_document = render_markdown_document


def _parse_optional_int(value: object) -> int | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, str) and value.strip().isdigit():
        return int(value.strip())
    return None


def parse_list_items(section: str) -> list[str]:
    """Parse relationship entries, tolerating hand-edited bullet styles.

    Bullets (``-``, ``*``, ``+``), numbered items, plain lines, and indented
    continuation lines all survive the round-trip instead of being dropped.
    """
    items: list[str] = []
    for raw_line in section.splitlines():
        stripped = raw_line.strip()
        if not stripped:
            continue
        marker = _LIST_ITEM_MARKER_RE.match(stripped)
        if marker:
            items.append(stripped[marker.end() :].strip())
        elif items and raw_line[0].isspace():
            items[-1] = f"{items[-1]} {stripped}"
        else:
            items.append(stripped)
    return items


# --- Session serialization ---


def render_session_markdown(slug: str, payload: SessionWrite, ctx: RenderContext) -> str:
    meta: dict[str, object] = dict(ctx.existing_meta or {})
    meta.update(
        {
            "slug": slug,
            "title": payload.title.strip(),
            "session_number": payload.session_number,
            "visibility": payload.visibility.strip() or "public",
            "created_at": ctx.created_at,
            "updated_at": ctx.updated_at,
        }
    )
    if payload.tone_override is not None:
        meta["tone_override"] = dump_tone_config(payload.tone_override)
    else:
        meta.pop("tone_override", None)
    return _render_markdown_document(
        frontmatter_data=meta,
        heading=ctx.heading_override or payload.title.strip(),
        sections=[
            ("Prep", payload.prep),
            ("Play Log", payload.play_log),
            ("Recap", payload.recap),
            ("DM-Only Notes", wrap_dm_only(payload.dm_only_notes)),
        ],
        extra_sections=ctx.extra_sections,
        preamble=ctx.preamble,
    )


def parse_session_markdown(raw: str, fallback_slug: str) -> SessionDetail:
    meta, body = split_frontmatter(raw)
    parsed = parse_known_h2_sections(body, SESSION_KNOWN_SECTIONS)
    slug = str(meta.get("slug") or fallback_slug)
    title = str(meta.get("title") or slug)
    session_number = _parse_optional_int(meta.get("session_number"))
    visibility = normalize_visibility(meta.get("visibility"))
    tone_override = parse_tone_config(meta.get("tone_override"))
    created_at = str(meta.get("created_at") or "")
    updated_at = str(meta.get("updated_at") or created_at)
    return SessionDetail(
        slug=slug,
        title=title,
        session_number=session_number,
        visibility=visibility,
        tone_override=tone_override,
        prep=parsed.sections.get("prep", ""),
        play_log=parsed.sections.get("play log", ""),
        recap=parsed.sections.get("recap", ""),
        dm_only_notes=unwrap_dm_only(parsed.sections.get("dm-only notes", "")),
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
    )


# --- NPC serialization ---


def render_npc_markdown(slug: str, payload: NPCWrite, ctx: RenderContext) -> str:
    cleaned_relationships = [r.strip() for r in payload.relationships if r.strip()]
    relationships_md = "\n".join(f"- {rel}" for rel in cleaned_relationships)
    meta: dict[str, object] = dict(ctx.existing_meta or {})
    meta.update(
        {
            "slug": slug,
            "name": payload.name.strip(),
            "role": payload.role.strip(),
            "voice": {
                "provider": payload.voice.provider.strip() or "local",
                "voice_id": payload.voice.voice_id.strip(),
            },
            "visibility": payload.visibility.strip() or "public",
            "created_at": ctx.created_at,
            "updated_at": ctx.updated_at,
        }
    )
    if payload.disposition and payload.disposition.strip():
        meta["disposition"] = payload.disposition.strip().lower()
    else:
        meta.pop("disposition", None)
    if payload.resistance and payload.resistance.strip():
        meta["resistance"] = payload.resistance.strip().lower()
    else:
        meta.pop("resistance", None)
    if payload.social_stats:
        meta["social_stats"] = {
            k.strip(): int(v) for k, v in payload.social_stats.items() if k.strip()
        }
    else:
        meta.pop("social_stats", None)
    if payload.roleplay_posture and payload.roleplay_posture.strip():
        meta["roleplay_posture"] = payload.roleplay_posture.strip()
    else:
        meta.pop("roleplay_posture", None)
    return _render_markdown_document(
        frontmatter_data=meta,
        heading=ctx.heading_override or payload.name.strip(),
        sections=[
            ("Relationships", relationships_md),
            ("Public Knowledge", payload.public_knowledge),
            ("DM-Only Notes", wrap_dm_only(payload.dm_only_notes)),
        ],
        extra_sections=ctx.extra_sections,
        preamble=ctx.preamble,
    )


def parse_npc_markdown(raw: str, fallback_slug: str) -> NPCDetail:
    meta, body = split_frontmatter(raw)
    parsed = parse_known_h2_sections(body, NPC_KNOWN_SECTIONS)
    slug = str(meta.get("slug") or fallback_slug)
    name = str(meta.get("name") or slug)
    role = str(meta.get("role") or "")
    visibility = normalize_visibility(meta.get("visibility"))
    raw_voice = meta.get("voice")
    if isinstance(raw_voice, dict):
        voice = NPCVoiceConfig(
            provider=str(raw_voice.get("provider") or "local"),
            voice_id=str(raw_voice.get("voice_id") or ""),
        )
    else:
        voice = NPCVoiceConfig()
    created_at = str(meta.get("created_at") or "")
    updated_at = str(meta.get("updated_at") or created_at)
    raw_disposition = meta.get("disposition")
    disposition = str(raw_disposition).strip().lower() if raw_disposition else None
    raw_resistance = meta.get("resistance")
    resistance = str(raw_resistance).strip().lower() if raw_resistance else None
    raw_social_stats = meta.get("social_stats")
    social_stats: dict[str, int] = {}
    if isinstance(raw_social_stats, dict):
        for k, v in raw_social_stats.items():
            try:
                social_stats[str(k).strip()] = int(v)
            except (TypeError, ValueError):
                continue
    roleplay_posture = str(meta.get("roleplay_posture") or "").strip()
    return NPCDetail(
        slug=slug,
        name=name,
        role=role,
        visibility=visibility,
        voice=voice,
        disposition=disposition or None,
        resistance=resistance or None,
        relationships=parse_list_items(parsed.sections.get("relationships", "")),
        public_knowledge=parsed.sections.get("public knowledge", ""),
        dm_only_notes=unwrap_dm_only(parsed.sections.get("dm-only notes", "")),
        social_stats=social_stats,
        roleplay_posture=roleplay_posture,
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
    )


# --- Plot Thread serialization ---


def _build_titled_meta(
    slug: str,
    title: str,
    status: str,
    visibility: str,
    ctx: RenderContext,
    extra: dict[str, object] | None = None,
) -> dict[str, object]:
    meta: dict[str, object] = dict(ctx.existing_meta or {})
    meta.update(
        {
            "slug": slug,
            "title": title.strip(),
            "status": status.strip() or "active",
            "visibility": visibility.strip() or "public",
            "created_at": ctx.created_at,
            "updated_at": ctx.updated_at,
        }
    )
    if extra:
        meta.update(extra)
    return meta


def render_plot_thread_markdown(slug: str, payload: PlotThreadWrite, ctx: RenderContext) -> str:
    meta = _build_titled_meta(slug, payload.title, payload.status, payload.visibility, ctx)
    return _render_markdown_document(
        frontmatter_data=meta,
        heading=ctx.heading_override or payload.title.strip(),
        sections=[
            ("What Happened", payload.what_happened),
            ("Active Tensions", payload.active_tensions),
            ("What Might Happen", payload.what_might_happen),
            ("DM-Only Notes", wrap_dm_only(payload.dm_only_notes)),
        ],
        extra_sections=ctx.extra_sections,
        preamble=ctx.preamble,
    )


def parse_plot_thread_markdown(raw: str, fallback_slug: str) -> PlotThreadDetail:
    meta, body = split_frontmatter(raw)
    parsed = parse_known_h2_sections(body, PLOT_THREAD_KNOWN_SECTIONS)
    slug = str(meta.get("slug") or fallback_slug)
    title = str(meta.get("title") or slug)
    status_val = str(meta.get("status") or "active")
    visibility = normalize_visibility(meta.get("visibility"))
    created_at = str(meta.get("created_at") or "")
    updated_at = str(meta.get("updated_at") or created_at)
    return PlotThreadDetail(
        slug=slug,
        title=title,
        status=status_val,
        visibility=visibility,
        what_happened=parsed.sections.get("what happened", ""),
        active_tensions=parsed.sections.get("active tensions", ""),
        what_might_happen=parsed.sections.get("what might happen", ""),
        dm_only_notes=unwrap_dm_only(parsed.sections.get("dm-only notes", "")),
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
    )


# --- Quest serialization ---


def render_quest_markdown(slug: str, payload: QuestWrite, ctx: RenderContext) -> str:
    meta = _build_titled_meta(
        slug,
        payload.title,
        payload.status,
        payload.visibility,
        ctx,
        extra={"quest_giver": payload.quest_giver.strip()},
    )
    return _render_markdown_document(
        frontmatter_data=meta,
        heading=ctx.heading_override or payload.title.strip(),
        sections=[
            ("Objective", payload.objective),
            ("Stakes & Rewards", payload.stakes_rewards),
            ("DM-Only Notes", wrap_dm_only(payload.dm_only_notes)),
        ],
        extra_sections=ctx.extra_sections,
        preamble=ctx.preamble,
    )


def parse_quest_markdown(raw: str, fallback_slug: str) -> QuestDetail:
    meta, body = split_frontmatter(raw)
    parsed = parse_known_h2_sections(body, QUEST_KNOWN_SECTIONS)
    slug = str(meta.get("slug") or fallback_slug)
    title = str(meta.get("title") or slug)
    status_val = str(meta.get("status") or "active")
    visibility = normalize_visibility(meta.get("visibility"))
    quest_giver = str(meta.get("quest_giver") or "")
    created_at = str(meta.get("created_at") or "")
    updated_at = str(meta.get("updated_at") or created_at)
    return QuestDetail(
        slug=slug,
        title=title,
        status=status_val,
        visibility=visibility,
        quest_giver=quest_giver,
        objective=parsed.sections.get("objective", ""),
        stakes_rewards=parsed.sections.get("stakes & rewards", ""),
        dm_only_notes=unwrap_dm_only(parsed.sections.get("dm-only notes", "")),
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
    )


# --- PC serialization ---


def _parse_stat_dict(raw: object) -> dict[str, int | float | str | bool | None]:
    if not isinstance(raw, dict):
        return {}
    result: dict[str, int | float | str | bool | None] = {}
    for k, v in raw.items():
        key = str(k).strip()
        if not key:
            continue
        if isinstance(v, (int, float, str, bool)) or v is None:
            result[key] = v
        else:
            result[key] = str(v)
    return result


def _parse_string_list(raw: object) -> list[str]:
    if not isinstance(raw, list):
        return []
    return [str(item).strip() for item in raw if str(item).strip()]


def render_pc_markdown(slug: str, payload: PCWrite, ctx: RenderContext) -> str:
    cleaned_statuses = [s.strip() for s in payload.statuses if s.strip()]
    meta: dict[str, object] = dict(ctx.existing_meta or {})
    meta.update(
        {
            "slug": slug,
            "name": payload.name.strip(),
            "active": payload.active,
            "level": payload.level,
            "hp_current": payload.hp_current,
            "hp_max": payload.hp_max,
            "stats": dict(payload.stats),
            "resources": dict(payload.resources),
            "statuses": cleaned_statuses,
            "created_at": ctx.created_at,
            "updated_at": ctx.updated_at,
        }
    )
    return _render_markdown_document(
        frontmatter_data=meta,
        heading=ctx.heading_override or payload.name.strip(),
        sections=[
            ("Inventory", payload.inventory),
            ("Notes", payload.notes),
            ("DM-Only Notes", wrap_dm_only(payload.dm_only_notes)),
        ],
        extra_sections=ctx.extra_sections,
        preamble=ctx.preamble,
    )


def parse_pc_markdown(raw: str, fallback_slug: str) -> PCDetail:
    meta, body = split_frontmatter(raw)
    parsed = parse_known_h2_sections(body, PC_KNOWN_SECTIONS)
    slug = str(meta.get("slug") or fallback_slug)
    name = str(meta.get("name") or slug)
    raw_active = meta.get("active")
    active = raw_active if isinstance(raw_active, bool) else True
    level = _parse_optional_int(meta.get("level"))
    hp_current = _parse_optional_int(meta.get("hp_current"))
    hp_max = _parse_optional_int(meta.get("hp_max"))
    stats = _parse_stat_dict(meta.get("stats"))
    resources = _parse_stat_dict(meta.get("resources"))
    statuses = _parse_string_list(meta.get("statuses"))
    created_at = str(meta.get("created_at") or "")
    updated_at = str(meta.get("updated_at") or created_at)
    return PCDetail(
        slug=slug,
        name=name,
        active=active,
        level=level,
        hp_current=hp_current,
        hp_max=hp_max,
        stats=stats,
        resources=resources,
        statuses=statuses,
        inventory=parsed.sections.get("inventory", ""),
        notes=parsed.sections.get("notes", ""),
        dm_only_notes=unwrap_dm_only(parsed.sections.get("dm-only notes", "")),
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
    )
