from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
import re
from typing import Callable, Generic, TypeVar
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

_DM_ONLY_BLOCK_RE = re.compile(
    r"^:::dm-only\s*\n(.*?)\n:::\s*$",
    re.DOTALL,
)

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


def _parse_known_h2_sections(
    body: str, known_headings: frozenset[str]
) -> tuple[dict[str, str], list[tuple[str, str]]]:
    """Parse known H2 sections while respecting :::dm-only fences and preserving extra H2 sections."""
    sections: dict[str, list[str]] = {}
    extra_sections: list[tuple[str, list[str]]] = []
    current_known: str | None = None
    current_extra_idx: int | None = None
    in_dm_only_fence = False

    for line in body.splitlines():
        stripped = line.strip()
        if stripped == ":::dm-only":
            in_dm_only_fence = True
        elif stripped == ":::" and in_dm_only_fence:
            in_dm_only_fence = False

        if not in_dm_only_fence and line.startswith("## "):
            raw_heading = line[3:].strip()
            lower_heading = raw_heading.lower()
            if lower_heading in known_headings:
                current_known = lower_heading
                current_extra_idx = None
                sections.setdefault(lower_heading, [])
                continue
            if current_known is None or not in_dm_only_fence:
                # Preserve unrecognized top-level H2 sections externally added to Markdown
                current_known = None
                extra_sections.append((raw_heading, []))
                current_extra_idx = len(extra_sections) - 1
                continue

        if current_known is not None:
            sections[current_known].append(line)
        elif current_extra_idx is not None:
            extra_sections[current_extra_idx][1].append(line)

    parsed_known = {k: "\n".join(v).strip() for k, v in sections.items()}
    parsed_extra = [(h, "\n".join(v).strip()) for h, v in extra_sections]
    return parsed_known, parsed_extra


def _unwrap_dm_only(text: str) -> str:
    stripped = text.strip()
    if not stripped:
        return ""
    match = _DM_ONLY_BLOCK_RE.match(stripped)
    if match:
        return match.group(1).strip()
    return stripped


def _wrap_dm_only(text: str) -> str:
    stripped = text.strip()
    if not stripped:
        return ""
    return f":::dm-only\n{stripped}\n:::"


def _render_markdown_document(
    *,
    frontmatter_data: dict[str, object],
    heading: str,
    sections: list[tuple[str, str]],
    extra_sections: list[tuple[str, str]] | None = None,
) -> str:
    frontmatter = yaml.safe_dump(frontmatter_data, sort_keys=False).strip()
    parts: list[str] = [f"# {heading}"]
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
    items: list[str] = []
    for line in section.splitlines():
        stripped = line.strip()
        if stripped.startswith("- ") or stripped.startswith("* "):
            value = stripped[2:].strip()
            if value:
                items.append(value)
    return items


# --- Session serialization ---


def _render_session_markdown(
    *,
    slug: str,
    payload: SessionWrite,
    created_at: str,
    updated_at: str,
    existing_meta: dict[str, object] | None = None,
    extra_sections: list[tuple[str, str]] | None = None,
) -> str:
    meta: dict[str, object] = dict(existing_meta or {})
    meta.update(
        {
            "slug": slug,
            "title": payload.title.strip(),
            "session_number": payload.session_number,
            "visibility": payload.visibility.strip() or "public",
            "created_at": created_at,
            "updated_at": updated_at,
        }
    )
    return _render_markdown_document(
        frontmatter_data=meta,
        heading=payload.title.strip(),
        sections=[
            ("Prep", payload.prep),
            ("Play Log", payload.play_log),
            ("Recap", payload.recap),
            ("DM-Only Notes", _wrap_dm_only(payload.dm_only_notes)),
        ],
        extra_sections=extra_sections,
    )


def _parse_session_markdown(raw: str, fallback_slug: str) -> SessionDetail:
    meta, body = split_frontmatter(raw)
    sections, _ = _parse_known_h2_sections(body, _SESSION_KNOWN_SECTIONS)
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
        prep=sections.get("prep", ""),
        play_log=sections.get("play log", ""),
        recap=sections.get("recap", ""),
        dm_only_notes=_unwrap_dm_only(sections.get("dm-only notes", "")),
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
    )


# --- NPC serialization ---


def _render_npc_markdown(
    *,
    slug: str,
    payload: NPCWrite,
    created_at: str,
    updated_at: str,
    existing_meta: dict[str, object] | None = None,
    extra_sections: list[tuple[str, str]] | None = None,
) -> str:
    cleaned_relationships = [r.strip() for r in payload.relationships if r.strip()]
    relationships_md = "\n".join(f"- {rel}" for rel in cleaned_relationships)
    meta: dict[str, object] = dict(existing_meta or {})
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
            "created_at": created_at,
            "updated_at": updated_at,
        }
    )
    return _render_markdown_document(
        frontmatter_data=meta,
        heading=payload.name.strip(),
        sections=[
            ("Relationships", relationships_md),
            ("Public Knowledge", payload.public_knowledge),
            ("DM-Only Notes", _wrap_dm_only(payload.dm_only_notes)),
        ],
        extra_sections=extra_sections,
    )


def _parse_npc_markdown(raw: str, fallback_slug: str) -> NPCDetail:
    meta, body = split_frontmatter(raw)
    sections, _ = _parse_known_h2_sections(body, _NPC_KNOWN_SECTIONS)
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
        relationships=_parse_bullet_list(sections.get("relationships", "")),
        public_knowledge=sections.get("public knowledge", ""),
        dm_only_notes=_unwrap_dm_only(sections.get("dm-only notes", "")),
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
    )


# --- Plot Thread serialization ---


def _render_plot_thread_markdown(
    *,
    slug: str,
    payload: PlotThreadWrite,
    created_at: str,
    updated_at: str,
    existing_meta: dict[str, object] | None = None,
    extra_sections: list[tuple[str, str]] | None = None,
) -> str:
    meta: dict[str, object] = dict(existing_meta or {})
    meta.update(
        {
            "slug": slug,
            "title": payload.title.strip(),
            "status": payload.status.strip() or "active",
            "visibility": payload.visibility.strip() or "public",
            "created_at": created_at,
            "updated_at": updated_at,
        }
    )
    return _render_markdown_document(
        frontmatter_data=meta,
        heading=payload.title.strip(),
        sections=[
            ("What Happened", payload.what_happened),
            ("Active Tensions", payload.active_tensions),
            ("What Might Happen", payload.what_might_happen),
            ("DM-Only Notes", _wrap_dm_only(payload.dm_only_notes)),
        ],
        extra_sections=extra_sections,
    )


def _parse_plot_thread_markdown(raw: str, fallback_slug: str) -> PlotThreadDetail:
    meta, body = split_frontmatter(raw)
    sections, _ = _parse_known_h2_sections(body, _PLOT_THREAD_KNOWN_SECTIONS)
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
        what_happened=sections.get("what happened", ""),
        active_tensions=sections.get("active tensions", ""),
        what_might_happen=sections.get("what might happen", ""),
        dm_only_notes=_unwrap_dm_only(sections.get("dm-only notes", "")),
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
    render: Callable[
        [str, TWrite, str, str, dict[str, object] | None, list[tuple[str, str]] | None],
        str,
    ]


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
    render=lambda slug, payload, created, updated, meta, extra: _render_session_markdown(
        slug=slug,
        payload=payload,
        created_at=created,
        updated_at=updated,
        existing_meta=meta,
        extra_sections=extra,
    ),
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
    render=lambda slug, payload, created, updated, meta, extra: _render_npc_markdown(
        slug=slug,
        payload=payload,
        created_at=created,
        updated_at=updated,
        existing_meta=meta,
        extra_sections=extra,
    ),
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
    render=lambda slug, payload, created, updated, meta, extra: _render_plot_thread_markdown(
        slug=slug,
        payload=payload,
        created_at=created,
        updated_at=updated,
        existing_meta=meta,
        extra_sections=extra,
    ),
)


class EntityStore:
    def __init__(self, campaign_store: CampaignStore) -> None:
        self._campaigns = campaign_store

    def _entity_dir(self, campaign_slug: str, subdir: str) -> Path:
        campaign_dir = self._campaigns.get_campaign_dir(campaign_slug)
        entity_dir = campaign_dir / subdir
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
        slug = slugify(heading)
        entity_dir = self._entity_dir(campaign_slug, spec.subdir)
        target = entity_dir / f"{slug}.md"
        if target.exists():
            raise EntityAlreadyExistsError(f"{spec.label} '{slug}' already exists.")
        now = datetime.now(timezone.utc).isoformat()
        raw = spec.render(slug, payload, now, now, None, None)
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
        _, extra_sections = _parse_known_h2_sections(
            existing_body, spec.known_headings
        )
        now = datetime.now(timezone.utc).isoformat()
        slug = str(existing_meta.get("slug") or entity_slug)
        created_at = str(existing_meta.get("created_at") or now)
        raw = spec.render(
            slug, payload, created_at, now, existing_meta, extra_sections
        )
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
