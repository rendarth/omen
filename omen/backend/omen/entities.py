from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
import re
from typing import Callable, Generic, NamedTuple, TypeVar
import yaml

from omen.campaigns import CampaignStore, slugify, split_frontmatter
from omen.models import (
    NPCDetail,
    NPCSummary,
    NPCVoiceConfig,
    NPCWrite,
    PlotThreadDetail,
    PlotThreadSummary,
    PlotThreadWrite,
    SessionDetail,
    SessionSummary,
    SessionWrite,
)

_DM_FENCE_OPEN_RE = re.compile(r"^:::\s*dm-only\s*$", re.IGNORECASE)
_DM_FENCE_CLOSE_RE = re.compile(r"^:::\s*$")
_LIST_ITEM_MARKER_RE = re.compile(r"^(?:[-*+]|\d+[.)])\s+")

_SESSION_KNOWN_SECTIONS = frozenset({"prep", "play log", "recap", "dm-only notes"})
_NPC_KNOWN_SECTIONS = frozenset(
    {"relationships", "public knowledge", "dm-only notes"}
)
_PLOT_THREAD_KNOWN_SECTIONS = frozenset(
    {"what happened", "active tensions", "what might happen", "dm-only notes"}
)


class EntityAlreadyExistsError(Exception):
    pass


class EntityNotFoundError(Exception):
    pass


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


def _parse_known_h2_sections(
    body: str, known_headings: frozenset[str]
) -> ParsedBody:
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
        if _DM_FENCE_OPEN_RE.match(stripped):
            in_dm_only_fence = True
        elif _DM_FENCE_CLOSE_RE.match(stripped) and in_dm_only_fence:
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
            if not found_h1 and not in_dm_only_fence:
                if not stripped:
                    continue
                if line.startswith("# "):
                    found_h1 = True
                    heading = line[2:].strip()
                    continue
                found_h1 = True
            preamble_lines.append(line)

    parsed_known = {k: "\n".join(v).strip() for k, v in sections.items()}
    parsed_extra = [(h, "\n".join(v).strip()) for h, v in extra_sections]
    return ParsedBody(
        sections=parsed_known,
        extra_sections=parsed_extra,
        preamble="\n".join(preamble_lines).strip(),
        heading=heading,
    )


def _unwrap_dm_only(text: str) -> str:
    """Strip ``:::dm-only`` fence markers from a DM-Only Notes section body.

    Fence markers are demarcation syntax, not content: any fence arrangement
    (including hand-edited trailing lines after the closing fence, or fences
    nested by earlier bugs) round-trips to clean prose that the renderer
    re-wraps exactly once.
    """
    stripped = text.strip()
    if not stripped:
        return ""
    content_lines = [
        line
        for line in stripped.splitlines()
        if not _DM_FENCE_OPEN_RE.match(line.strip())
        and not _DM_FENCE_CLOSE_RE.match(line.strip())
    ]
    return "\n".join(content_lines).strip()


def _wrap_dm_only(text: str) -> str:
    stripped = text.strip()
    if not stripped:
        return ""
    return f":::dm-only\n{stripped}\n:::"


@dataclass(frozen=True)
class RenderContext:
    """State the renderers need to re-serialize a document losslessly."""

    created_at: str
    updated_at: str
    existing_meta: dict[str, object] | None = None
    extra_sections: list[tuple[str, str]] | None = None
    preamble: str = ""
    heading_override: str | None = None


def _render_markdown_document(
    *,
    frontmatter_data: dict[str, object],
    heading: str,
    sections: list[tuple[str, str]],
    extra_sections: list[tuple[str, str]] | None = None,
    preamble: str = "",
) -> str:
    frontmatter = yaml.safe_dump(frontmatter_data, sort_keys=False).strip()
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


def _parse_optional_int(value: object) -> int | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, str) and value.strip().isdigit():
        return int(value.strip())
    return None


def _parse_bullet_list(section: str) -> list[str]:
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


def _render_session_markdown(
    slug: str, payload: SessionWrite, ctx: RenderContext
) -> str:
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
    return _render_markdown_document(
        frontmatter_data=meta,
        heading=ctx.heading_override or payload.title.strip(),
        sections=[
            ("Prep", payload.prep),
            ("Play Log", payload.play_log),
            ("Recap", payload.recap),
            ("DM-Only Notes", _wrap_dm_only(payload.dm_only_notes)),
        ],
        extra_sections=ctx.extra_sections,
        preamble=ctx.preamble,
    )


def _parse_session_markdown(raw: str, fallback_slug: str) -> SessionDetail:
    meta, body = split_frontmatter(raw)
    parsed = _parse_known_h2_sections(body, _SESSION_KNOWN_SECTIONS)
    slug = str(meta.get("slug") or fallback_slug)
    title = str(meta.get("title") or slug)
    session_number = _parse_optional_int(meta.get("session_number"))
    visibility = str(meta.get("visibility") or "public")
    created_at = str(meta.get("created_at") or "")
    updated_at = str(meta.get("updated_at") or created_at)
    return SessionDetail(
        slug=slug,
        title=title,
        session_number=session_number,
        visibility=visibility,
        prep=parsed.sections.get("prep", ""),
        play_log=parsed.sections.get("play log", ""),
        recap=parsed.sections.get("recap", ""),
        dm_only_notes=_unwrap_dm_only(parsed.sections.get("dm-only notes", "")),
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
    )


# --- NPC serialization ---


def _render_npc_markdown(slug: str, payload: NPCWrite, ctx: RenderContext) -> str:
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
    return _render_markdown_document(
        frontmatter_data=meta,
        heading=ctx.heading_override or payload.name.strip(),
        sections=[
            ("Relationships", relationships_md),
            ("Public Knowledge", payload.public_knowledge),
            ("DM-Only Notes", _wrap_dm_only(payload.dm_only_notes)),
        ],
        extra_sections=ctx.extra_sections,
        preamble=ctx.preamble,
    )


def _parse_npc_markdown(raw: str, fallback_slug: str) -> NPCDetail:
    meta, body = split_frontmatter(raw)
    parsed = _parse_known_h2_sections(body, _NPC_KNOWN_SECTIONS)
    slug = str(meta.get("slug") or fallback_slug)
    name = str(meta.get("name") or slug)
    role = str(meta.get("role") or "")
    visibility = str(meta.get("visibility") or "public")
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
    return NPCDetail(
        slug=slug,
        name=name,
        role=role,
        visibility=visibility,
        voice=voice,
        relationships=_parse_bullet_list(parsed.sections.get("relationships", "")),
        public_knowledge=parsed.sections.get("public knowledge", ""),
        dm_only_notes=_unwrap_dm_only(parsed.sections.get("dm-only notes", "")),
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
    )


# --- Plot Thread serialization ---


def _render_plot_thread_markdown(
    slug: str, payload: PlotThreadWrite, ctx: RenderContext
) -> str:
    meta: dict[str, object] = dict(ctx.existing_meta or {})
    meta.update(
        {
            "slug": slug,
            "title": payload.title.strip(),
            "status": payload.status.strip() or "active",
            "visibility": payload.visibility.strip() or "public",
            "created_at": ctx.created_at,
            "updated_at": ctx.updated_at,
        }
    )
    return _render_markdown_document(
        frontmatter_data=meta,
        heading=ctx.heading_override or payload.title.strip(),
        sections=[
            ("What Happened", payload.what_happened),
            ("Active Tensions", payload.active_tensions),
            ("What Might Happen", payload.what_might_happen),
            ("DM-Only Notes", _wrap_dm_only(payload.dm_only_notes)),
        ],
        extra_sections=ctx.extra_sections,
        preamble=ctx.preamble,
    )


def _parse_plot_thread_markdown(raw: str, fallback_slug: str) -> PlotThreadDetail:
    meta, body = split_frontmatter(raw)
    parsed = _parse_known_h2_sections(body, _PLOT_THREAD_KNOWN_SECTIONS)
    slug = str(meta.get("slug") or fallback_slug)
    title = str(meta.get("title") or slug)
    status_val = str(meta.get("status") or "active")
    visibility = str(meta.get("visibility") or "public")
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
        dm_only_notes=_unwrap_dm_only(parsed.sections.get("dm-only notes", "")),
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
    )


# --- Generic Entity Specification & Store ---

TWrite = TypeVar("TWrite")
TSummary = TypeVar("TSummary")
TDetail = TypeVar("TDetail")


@dataclass(frozen=True)
class _EntitySpec(Generic[TWrite, TSummary, TDetail]):
    subdir: str
    label: str
    known_headings: frozenset[str]
    get_heading: Callable[[TWrite], str]
    parse: Callable[[str, str], TDetail]
    to_summary: Callable[[TDetail], TSummary]
    render: Callable[[str, TWrite, RenderContext], str]


_SESSION_SPEC: _EntitySpec[SessionWrite, SessionSummary, SessionDetail] = _EntitySpec(
    subdir="sessions",
    label="Session",
    known_headings=_SESSION_KNOWN_SECTIONS,
    get_heading=lambda p: p.title,
    parse=_parse_session_markdown,
    to_summary=lambda d: SessionSummary(
        slug=d.slug,
        title=d.title,
        session_number=d.session_number,
        visibility=d.visibility,
        created_at=d.created_at,
        updated_at=d.updated_at,
    ),
    render=_render_session_markdown,
)

_NPC_SPEC: _EntitySpec[NPCWrite, NPCSummary, NPCDetail] = _EntitySpec(
    subdir="npcs",
    label="NPC",
    known_headings=_NPC_KNOWN_SECTIONS,
    get_heading=lambda p: p.name,
    parse=_parse_npc_markdown,
    to_summary=lambda d: NPCSummary(
        slug=d.slug,
        name=d.name,
        role=d.role,
        visibility=d.visibility,
        voice=d.voice,
        created_at=d.created_at,
        updated_at=d.updated_at,
    ),
    render=_render_npc_markdown,
)

_PLOT_THREAD_SPEC: _EntitySpec[
    PlotThreadWrite, PlotThreadSummary, PlotThreadDetail
] = _EntitySpec(
    subdir="plot-threads",
    label="Plot Thread",
    known_headings=_PLOT_THREAD_KNOWN_SECTIONS,
    get_heading=lambda p: p.title,
    parse=_parse_plot_thread_markdown,
    to_summary=lambda d: PlotThreadSummary(
        slug=d.slug,
        title=d.title,
        status=d.status,
        visibility=d.visibility,
        created_at=d.created_at,
        updated_at=d.updated_at,
    ),
    render=_render_plot_thread_markdown,
)


class EntityStore:
    def __init__(self, campaign_store: CampaignStore) -> None:
        self._campaigns = campaign_store

    def _entity_dir(
        self, campaign_slug: str, subdir: str, *, create: bool = False
    ) -> Path:
        campaign_dir = self._campaigns.get_campaign_dir(campaign_slug)
        entity_dir = campaign_dir / subdir
        if create:
            entity_dir.mkdir(exist_ok=True)
        return entity_dir

    def _resolve_entity_file(
        self, campaign_slug: str, spec: _EntitySpec[TWrite, TSummary, TDetail], entity_slug: str
    ) -> Path:
        if "/" in entity_slug or "\\" in entity_slug or entity_slug in (".", ".."):
            raise EntityNotFoundError(f"{spec.label} '{entity_slug}' not found.")
        entity_dir = self._entity_dir(campaign_slug, spec.subdir).resolve()
        target = (entity_dir / f"{entity_slug}.md").resolve()
        if not target.is_relative_to(entity_dir) or not target.is_file():
            raise EntityNotFoundError(f"{spec.label} '{entity_slug}' not found.")
        return target

    def _list(
        self, campaign_slug: str, spec: _EntitySpec[TWrite, TSummary, TDetail]
    ) -> list[TSummary]:
        entity_dir = self._entity_dir(campaign_slug, spec.subdir)
        items: list[TSummary] = []
        for path in sorted(entity_dir.glob("*.md")):
            detail = spec.parse(path.read_text(encoding="utf-8"), path.stem)
            items.append(spec.to_summary(detail))
        return items

    def _create(
        self,
        campaign_slug: str,
        spec: _EntitySpec[TWrite, TSummary, TDetail],
        payload: TWrite,
    ) -> TDetail:
        heading = spec.get_heading(payload).strip()
        if not heading:
            raise ValueError(f"{spec.label} title/name cannot be blank.")
        slug = slugify(heading, noun=f"{spec.label} title/name")
        entity_dir = self._entity_dir(campaign_slug, spec.subdir, create=True)
        target = entity_dir / f"{slug}.md"
        if target.exists():
            raise EntityAlreadyExistsError(f"{spec.label} '{slug}' already exists.")
        now = datetime.now(timezone.utc).isoformat()
        raw = spec.render(slug, payload, RenderContext(created_at=now, updated_at=now))
        target.write_text(raw, encoding="utf-8")
        return spec.parse(raw, slug)

    def _get(
        self,
        campaign_slug: str,
        spec: _EntitySpec[TWrite, TSummary, TDetail],
        entity_slug: str,
    ) -> TDetail:
        target = self._resolve_entity_file(campaign_slug, spec, entity_slug)
        return spec.parse(target.read_text(encoding="utf-8"), entity_slug)

    def _update(
        self,
        campaign_slug: str,
        spec: _EntitySpec[TWrite, TSummary, TDetail],
        entity_slug: str,
        payload: TWrite,
    ) -> TDetail:
        heading = spec.get_heading(payload).strip()
        if not heading:
            raise ValueError(f"{spec.label} title/name cannot be blank.")
        target = self._resolve_entity_file(campaign_slug, spec, entity_slug)
        existing_raw = target.read_text(encoding="utf-8")
        existing_meta, existing_body = split_frontmatter(existing_raw)
        parsed_body = _parse_known_h2_sections(existing_body, spec.known_headings)
        # A hand-edited H1 that differs from the stored title/name is a
        # manual edit: preserve it instead of regenerating from the payload.
        previous_heading = str(
            existing_meta.get("title") or existing_meta.get("name") or ""
        ).strip()
        heading_override = (
            parsed_body.heading
            if parsed_body.heading and parsed_body.heading != previous_heading
            else None
        )
        now = datetime.now(timezone.utc).isoformat()
        slug = str(existing_meta.get("slug") or entity_slug)
        created_at = str(existing_meta.get("created_at") or now)
        ctx = RenderContext(
            created_at=created_at,
            updated_at=now,
            existing_meta=existing_meta,
            extra_sections=parsed_body.extra_sections,
            preamble=parsed_body.preamble,
            heading_override=heading_override,
        )
        raw = spec.render(slug, payload, ctx)
        target.write_text(raw, encoding="utf-8")
        return spec.parse(raw, entity_slug)

    def _delete(
        self,
        campaign_slug: str,
        spec: _EntitySpec[TWrite, TSummary, TDetail],
        entity_slug: str,
    ) -> None:
        target = self._resolve_entity_file(campaign_slug, spec, entity_slug)
        target.unlink()

    # --- Public typed facade ---

    def list_sessions(self, campaign_slug: str) -> list[SessionSummary]:
        return self._list(campaign_slug, _SESSION_SPEC)

    def create_session(
        self, campaign_slug: str, payload: SessionWrite
    ) -> SessionDetail:
        return self._create(campaign_slug, _SESSION_SPEC, payload)

    def get_session(self, campaign_slug: str, session_slug: str) -> SessionDetail:
        return self._get(campaign_slug, _SESSION_SPEC, session_slug)

    def update_session(
        self, campaign_slug: str, session_slug: str, payload: SessionWrite
    ) -> SessionDetail:
        return self._update(campaign_slug, _SESSION_SPEC, session_slug, payload)

    def delete_session(self, campaign_slug: str, session_slug: str) -> None:
        self._delete(campaign_slug, _SESSION_SPEC, session_slug)

    def list_npcs(self, campaign_slug: str) -> list[NPCSummary]:
        return self._list(campaign_slug, _NPC_SPEC)

    def create_npc(self, campaign_slug: str, payload: NPCWrite) -> NPCDetail:
        return self._create(campaign_slug, _NPC_SPEC, payload)

    def get_npc(self, campaign_slug: str, npc_slug: str) -> NPCDetail:
        return self._get(campaign_slug, _NPC_SPEC, npc_slug)

    def update_npc(
        self, campaign_slug: str, npc_slug: str, payload: NPCWrite
    ) -> NPCDetail:
        return self._update(campaign_slug, _NPC_SPEC, npc_slug, payload)

    def delete_npc(self, campaign_slug: str, npc_slug: str) -> None:
        self._delete(campaign_slug, _NPC_SPEC, npc_slug)

    def list_plot_threads(self, campaign_slug: str) -> list[PlotThreadSummary]:
        return self._list(campaign_slug, _PLOT_THREAD_SPEC)

    def create_plot_thread(
        self, campaign_slug: str, payload: PlotThreadWrite
    ) -> PlotThreadDetail:
        return self._create(campaign_slug, _PLOT_THREAD_SPEC, payload)

    def get_plot_thread(
        self, campaign_slug: str, thread_slug: str
    ) -> PlotThreadDetail:
        return self._get(campaign_slug, _PLOT_THREAD_SPEC, thread_slug)

    def update_plot_thread(
        self, campaign_slug: str, thread_slug: str, payload: PlotThreadWrite
    ) -> PlotThreadDetail:
        return self._update(campaign_slug, _PLOT_THREAD_SPEC, thread_slug, payload)

    def delete_plot_thread(self, campaign_slug: str, thread_slug: str) -> None:
        self._delete(campaign_slug, _PLOT_THREAD_SPEC, thread_slug)
