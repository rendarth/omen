from datetime import datetime, timezone
from pathlib import Path
import re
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


class EntityAlreadyExistsError(Exception):
    pass


class EntityNotFoundError(Exception):
    pass


def _parse_h2_sections(body: str) -> dict[str, str]:
    sections: dict[str, list[str]] = {}
    current_heading: str | None = None
    for line in body.splitlines():
        if line.startswith("## "):
            current_heading = line[3:].strip().lower()
            sections.setdefault(current_heading, [])
        elif current_heading is not None:
            sections[current_heading].append(line)
    return {key: "\n".join(lines).strip() for key, lines in sections.items()}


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
) -> str:
    frontmatter = yaml.safe_dump(frontmatter_data, sort_keys=False).strip()
    parts: list[str] = [f"# {heading}"]
    for section_title, section_body in sections:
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


def _render_session_markdown(
    *,
    slug: str,
    payload: SessionWrite,
    created_at: str,
    updated_at: str,
) -> str:
    frontmatter: dict[str, object] = {
        "slug": slug,
        "title": payload.title.strip(),
        "session_number": payload.session_number,
        "visibility": "public",
        "created_at": created_at,
        "updated_at": updated_at,
    }
    return _render_markdown_document(
        frontmatter_data=frontmatter,
        heading=payload.title.strip(),
        sections=[
            ("Prep", payload.prep),
            ("Play Log", payload.play_log),
            ("Recap", payload.recap),
            ("DM-Only Notes", _wrap_dm_only(payload.dm_only_notes)),
        ],
    )


def _parse_session_markdown(raw: str, fallback_slug: str) -> SessionDetail:
    meta, body = split_frontmatter(raw)
    sections = _parse_h2_sections(body)
    slug = str(meta.get("slug") or fallback_slug)
    title = str(meta.get("title") or slug)
    session_number = _parse_optional_int(meta.get("session_number"))
    created_at = str(meta.get("created_at") or "")
    updated_at = str(meta.get("updated_at") or created_at)
    return SessionDetail(
        slug=slug,
        title=title,
        session_number=session_number,
        prep=sections.get("prep", ""),
        play_log=sections.get("play log", ""),
        recap=sections.get("recap", ""),
        dm_only_notes=_unwrap_dm_only(sections.get("dm-only notes", "")),
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
    )


def _parse_bullet_list(section: str) -> list[str]:
    items: list[str] = []
    for line in section.splitlines():
        stripped = line.strip()
        if stripped.startswith("- ") or stripped.startswith("* "):
            value = stripped[2:].strip()
            if value:
                items.append(value)
    return items


def _render_npc_markdown(
    *,
    slug: str,
    payload: NPCWrite,
    created_at: str,
    updated_at: str,
) -> str:
    cleaned_relationships = [r.strip() for r in payload.relationships if r.strip()]
    relationships_md = "\n".join(f"- {rel}" for rel in cleaned_relationships)
    frontmatter: dict[str, object] = {
        "slug": slug,
        "name": payload.name.strip(),
        "role": payload.role.strip(),
        "voice": {
            "provider": payload.voice.provider.strip() or "local",
            "voice_id": payload.voice.voice_id.strip(),
        },
        "visibility": "public",
        "created_at": created_at,
        "updated_at": updated_at,
    }
    return _render_markdown_document(
        frontmatter_data=frontmatter,
        heading=payload.name.strip(),
        sections=[
            ("Relationships", relationships_md),
            ("Public Knowledge", payload.public_knowledge),
            ("DM-Only Notes", _wrap_dm_only(payload.dm_only_notes)),
        ],
    )


def _parse_npc_markdown(raw: str, fallback_slug: str) -> NPCDetail:
    meta, body = split_frontmatter(raw)
    sections = _parse_h2_sections(body)
    slug = str(meta.get("slug") or fallback_slug)
    name = str(meta.get("name") or slug)
    role = str(meta.get("role") or "")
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
        voice=voice,
        relationships=_parse_bullet_list(sections.get("relationships", "")),
        public_knowledge=sections.get("public knowledge", ""),
        dm_only_notes=_unwrap_dm_only(sections.get("dm-only notes", "")),
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
    )


def _render_plot_thread_markdown(
    *,
    slug: str,
    payload: PlotThreadWrite,
    created_at: str,
    updated_at: str,
) -> str:
    frontmatter: dict[str, object] = {
        "slug": slug,
        "title": payload.title.strip(),
        "status": payload.status.strip() or "active",
        "visibility": "public",
        "created_at": created_at,
        "updated_at": updated_at,
    }
    return _render_markdown_document(
        frontmatter_data=frontmatter,
        heading=payload.title.strip(),
        sections=[
            ("What Happened", payload.what_happened),
            ("Active Tensions", payload.active_tensions),
            ("What Might Happen", payload.what_might_happen),
            ("DM-Only Notes", _wrap_dm_only(payload.dm_only_notes)),
        ],
    )


def _parse_plot_thread_markdown(raw: str, fallback_slug: str) -> PlotThreadDetail:
    meta, body = split_frontmatter(raw)
    sections = _parse_h2_sections(body)
    slug = str(meta.get("slug") or fallback_slug)
    title = str(meta.get("title") or slug)
    status_val = str(meta.get("status") or "active")
    created_at = str(meta.get("created_at") or "")
    updated_at = str(meta.get("updated_at") or created_at)
    return PlotThreadDetail(
        slug=slug,
        title=title,
        status=status_val,
        what_happened=sections.get("what happened", ""),
        active_tensions=sections.get("active tensions", ""),
        what_might_happen=sections.get("what might happen", ""),
        dm_only_notes=_unwrap_dm_only(sections.get("dm-only notes", "")),
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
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
        self, campaign_slug: str, subdir: str, entity_slug: str, label: str
    ) -> Path:
        if "/" in entity_slug or "\\" in entity_slug or entity_slug in (".", ".."):
            raise EntityNotFoundError(f"{label} '{entity_slug}' not found.")
        entity_dir = self._entity_dir(campaign_slug, subdir).resolve()
        target = (entity_dir / f"{entity_slug}.md").resolve()
        if not target.is_relative_to(entity_dir) or not target.is_file():
            raise EntityNotFoundError(f"{label} '{entity_slug}' not found.")
        return target

    # --- Sessions ---

    def list_sessions(self, campaign_slug: str) -> list[SessionSummary]:
        entity_dir = self._entity_dir(campaign_slug, "sessions")
        items: list[SessionSummary] = []
        for path in sorted(entity_dir.glob("*.md")):
            detail = _parse_session_markdown(
                path.read_text(encoding="utf-8"), fallback_slug=path.stem
            )
            items.append(
                SessionSummary(
                    slug=detail.slug,
                    title=detail.title,
                    session_number=detail.session_number,
                    created_at=detail.created_at,
                    updated_at=detail.updated_at,
                )
            )
        return items

    def create_session(
        self, campaign_slug: str, payload: SessionWrite
    ) -> SessionDetail:
        cleaned_title = payload.title.strip()
        if not cleaned_title:
            raise ValueError("Session title cannot be blank.")
        slug = slugify(cleaned_title)
        entity_dir = self._entity_dir(campaign_slug, "sessions")
        target = entity_dir / f"{slug}.md"
        if target.exists():
            raise EntityAlreadyExistsError(f"Session '{slug}' already exists.")
        now = datetime.now(timezone.utc).isoformat()
        raw = _render_session_markdown(
            slug=slug, payload=payload, created_at=now, updated_at=now
        )
        target.write_text(raw, encoding="utf-8")
        return _parse_session_markdown(raw, fallback_slug=slug)

    def get_session(self, campaign_slug: str, session_slug: str) -> SessionDetail:
        target = self._resolve_entity_file(
            campaign_slug, "sessions", session_slug, "Session"
        )
        return _parse_session_markdown(
            target.read_text(encoding="utf-8"), fallback_slug=session_slug
        )

    def update_session(
        self, campaign_slug: str, session_slug: str, payload: SessionWrite
    ) -> SessionDetail:
        cleaned_title = payload.title.strip()
        if not cleaned_title:
            raise ValueError("Session title cannot be blank.")
        target = self._resolve_entity_file(
            campaign_slug, "sessions", session_slug, "Session"
        )
        existing = _parse_session_markdown(
            target.read_text(encoding="utf-8"), fallback_slug=session_slug
        )
        now = datetime.now(timezone.utc).isoformat()
        raw = _render_session_markdown(
            slug=existing.slug,
            payload=payload,
            created_at=existing.created_at or now,
            updated_at=now,
        )
        target.write_text(raw, encoding="utf-8")
        return _parse_session_markdown(raw, fallback_slug=session_slug)

    def delete_session(self, campaign_slug: str, session_slug: str) -> None:
        target = self._resolve_entity_file(
            campaign_slug, "sessions", session_slug, "Session"
        )
        target.unlink()

    # --- NPCs ---

    def list_npcs(self, campaign_slug: str) -> list[NPCSummary]:
        entity_dir = self._entity_dir(campaign_slug, "npcs")
        items: list[NPCSummary] = []
        for path in sorted(entity_dir.glob("*.md")):
            detail = _parse_npc_markdown(
                path.read_text(encoding="utf-8"), fallback_slug=path.stem
            )
            items.append(
                NPCSummary(
                    slug=detail.slug,
                    name=detail.name,
                    role=detail.role,
                    voice=detail.voice,
                    created_at=detail.created_at,
                    updated_at=detail.updated_at,
                )
            )
        return items

    def create_npc(self, campaign_slug: str, payload: NPCWrite) -> NPCDetail:
        cleaned_name = payload.name.strip()
        if not cleaned_name:
            raise ValueError("NPC name cannot be blank.")
        slug = slugify(cleaned_name)
        entity_dir = self._entity_dir(campaign_slug, "npcs")
        target = entity_dir / f"{slug}.md"
        if target.exists():
            raise EntityAlreadyExistsError(f"NPC '{slug}' already exists.")
        now = datetime.now(timezone.utc).isoformat()
        raw = _render_npc_markdown(
            slug=slug, payload=payload, created_at=now, updated_at=now
        )
        target.write_text(raw, encoding="utf-8")
        return _parse_npc_markdown(raw, fallback_slug=slug)

    def get_npc(self, campaign_slug: str, npc_slug: str) -> NPCDetail:
        target = self._resolve_entity_file(campaign_slug, "npcs", npc_slug, "NPC")
        return _parse_npc_markdown(
            target.read_text(encoding="utf-8"), fallback_slug=npc_slug
        )

    def update_npc(
        self, campaign_slug: str, npc_slug: str, payload: NPCWrite
    ) -> NPCDetail:
        cleaned_name = payload.name.strip()
        if not cleaned_name:
            raise ValueError("NPC name cannot be blank.")
        target = self._resolve_entity_file(campaign_slug, "npcs", npc_slug, "NPC")
        existing = _parse_npc_markdown(
            target.read_text(encoding="utf-8"), fallback_slug=npc_slug
        )
        now = datetime.now(timezone.utc).isoformat()
        raw = _render_npc_markdown(
            slug=existing.slug,
            payload=payload,
            created_at=existing.created_at or now,
            updated_at=now,
        )
        target.write_text(raw, encoding="utf-8")
        return _parse_npc_markdown(raw, fallback_slug=npc_slug)

    def delete_npc(self, campaign_slug: str, npc_slug: str) -> None:
        target = self._resolve_entity_file(campaign_slug, "npcs", npc_slug, "NPC")
        target.unlink()

    # --- Plot Threads ---

    def list_plot_threads(self, campaign_slug: str) -> list[PlotThreadSummary]:
        entity_dir = self._entity_dir(campaign_slug, "plot-threads")
        items: list[PlotThreadSummary] = []
        for path in sorted(entity_dir.glob("*.md")):
            detail = _parse_plot_thread_markdown(
                path.read_text(encoding="utf-8"), fallback_slug=path.stem
            )
            items.append(
                PlotThreadSummary(
                    slug=detail.slug,
                    title=detail.title,
                    status=detail.status,
                    created_at=detail.created_at,
                    updated_at=detail.updated_at,
                )
            )
        return items

    def create_plot_thread(
        self, campaign_slug: str, payload: PlotThreadWrite
    ) -> PlotThreadDetail:
        cleaned_title = payload.title.strip()
        if not cleaned_title:
            raise ValueError("Plot Thread title cannot be blank.")
        slug = slugify(cleaned_title)
        entity_dir = self._entity_dir(campaign_slug, "plot-threads")
        target = entity_dir / f"{slug}.md"
        if target.exists():
            raise EntityAlreadyExistsError(f"Plot Thread '{slug}' already exists.")
        now = datetime.now(timezone.utc).isoformat()
        raw = _render_plot_thread_markdown(
            slug=slug, payload=payload, created_at=now, updated_at=now
        )
        target.write_text(raw, encoding="utf-8")
        return _parse_plot_thread_markdown(raw, fallback_slug=slug)

    def get_plot_thread(
        self, campaign_slug: str, thread_slug: str
    ) -> PlotThreadDetail:
        target = self._resolve_entity_file(
            campaign_slug, "plot-threads", thread_slug, "Plot Thread"
        )
        return _parse_plot_thread_markdown(
            target.read_text(encoding="utf-8"), fallback_slug=thread_slug
        )

    def update_plot_thread(
        self, campaign_slug: str, thread_slug: str, payload: PlotThreadWrite
    ) -> PlotThreadDetail:
        cleaned_title = payload.title.strip()
        if not cleaned_title:
            raise ValueError("Plot Thread title cannot be blank.")
        target = self._resolve_entity_file(
            campaign_slug, "plot-threads", thread_slug, "Plot Thread"
        )
        existing = _parse_plot_thread_markdown(
            target.read_text(encoding="utf-8"), fallback_slug=thread_slug
        )
        now = datetime.now(timezone.utc).isoformat()
        raw = _render_plot_thread_markdown(
            slug=existing.slug,
            payload=payload,
            created_at=existing.created_at or now,
            updated_at=now,
        )
        target.write_text(raw, encoding="utf-8")
        return _parse_plot_thread_markdown(raw, fallback_slug=thread_slug)

    def delete_plot_thread(self, campaign_slug: str, thread_slug: str) -> None:
        target = self._resolve_entity_file(
            campaign_slug, "plot-threads", thread_slug, "Plot Thread"
        )
        target.unlink()
