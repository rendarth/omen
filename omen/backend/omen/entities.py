from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Generic, TypeVar

from omen.campaigns import CampaignStore, slugify, split_frontmatter
from omen.entity_markdown import (
    NPC_KNOWN_SECTIONS,
    PC_KNOWN_SECTIONS,
    PLOT_THREAD_KNOWN_SECTIONS,
    QUEST_KNOWN_SECTIONS,
    SESSION_KNOWN_SECTIONS,
    RenderContext,
    parse_known_h2_sections,
    parse_npc_markdown,
    parse_pc_markdown,
    parse_plot_thread_markdown,
    parse_quest_markdown,
    parse_session_markdown,
    render_npc_markdown,
    render_pc_markdown,
    render_plot_thread_markdown,
    render_quest_markdown,
    render_session_markdown,
)
from omen.models import (
    NPCDetail,
    NPCSummary,
    NPCWrite,
    PCDetail,
    PCSummary,
    PCWrite,
    PlotThreadDetail,
    PlotThreadSummary,
    PlotThreadWrite,
    QuestDetail,
    QuestSummary,
    QuestWrite,
    SessionDetail,
    SessionSummary,
    SessionWrite,
)


class EntityAlreadyExistsError(Exception):
    pass


class EntityNotFoundError(Exception):
    pass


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
    known_headings=SESSION_KNOWN_SECTIONS,
    get_heading=lambda p: p.title,
    parse=parse_session_markdown,
    to_summary=lambda d: SessionSummary(
        slug=d.slug,
        title=d.title,
        session_number=d.session_number,
        visibility=d.visibility,
        tone_override=d.tone_override,
        created_at=d.created_at,
        updated_at=d.updated_at,
    ),
    render=render_session_markdown,
)

_NPC_SPEC: _EntitySpec[NPCWrite, NPCSummary, NPCDetail] = _EntitySpec(
    subdir="npcs",
    label="NPC",
    known_headings=NPC_KNOWN_SECTIONS,
    get_heading=lambda p: p.name,
    parse=parse_npc_markdown,
    to_summary=lambda d: NPCSummary(
        slug=d.slug,
        name=d.name,
        role=d.role,
        visibility=d.visibility,
        voice=d.voice,
        disposition=d.disposition,
        resistance=d.resistance,
        created_at=d.created_at,
        updated_at=d.updated_at,
    ),
    render=render_npc_markdown,
)

_PLOT_THREAD_SPEC: _EntitySpec[PlotThreadWrite, PlotThreadSummary, PlotThreadDetail] = _EntitySpec(
    subdir="plot-threads",
    label="Plot Thread",
    known_headings=PLOT_THREAD_KNOWN_SECTIONS,
    get_heading=lambda p: p.title,
    parse=parse_plot_thread_markdown,
    to_summary=lambda d: PlotThreadSummary(
        slug=d.slug,
        title=d.title,
        status=d.status,
        visibility=d.visibility,
        created_at=d.created_at,
        updated_at=d.updated_at,
    ),
    render=render_plot_thread_markdown,
)

_QUEST_SPEC: _EntitySpec[QuestWrite, QuestSummary, QuestDetail] = _EntitySpec(
    subdir="quests",
    label="Quest",
    known_headings=QUEST_KNOWN_SECTIONS,
    get_heading=lambda p: p.title,
    parse=parse_quest_markdown,
    to_summary=lambda d: QuestSummary(
        slug=d.slug,
        title=d.title,
        status=d.status,
        visibility=d.visibility,
        quest_giver=d.quest_giver,
        created_at=d.created_at,
        updated_at=d.updated_at,
    ),
    render=render_quest_markdown,
)

_PC_SPEC: _EntitySpec[PCWrite, PCSummary, PCDetail] = _EntitySpec(
    subdir="pcs",
    label="PC",
    known_headings=PC_KNOWN_SECTIONS,
    get_heading=lambda p: p.name,
    parse=parse_pc_markdown,
    to_summary=lambda d: PCSummary(
        slug=d.slug,
        name=d.name,
        active=d.active,
        level=d.level,
        hp_current=d.hp_current,
        hp_max=d.hp_max,
        statuses=d.statuses,
        created_at=d.created_at,
        updated_at=d.updated_at,
    ),
    render=render_pc_markdown,
)


class EntityStore:
    def __init__(self, campaign_store: CampaignStore) -> None:
        self._campaigns = campaign_store

    def _entity_dir(self, campaign_slug: str, subdir: str, *, create: bool = False) -> Path:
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

    def _list_details(
        self, campaign_slug: str, spec: _EntitySpec[TWrite, TSummary, TDetail]
    ) -> list[TDetail]:
        entity_dir = self._entity_dir(campaign_slug, spec.subdir)
        return [
            spec.parse(path.read_text(encoding="utf-8"), path.stem)
            for path in sorted(entity_dir.glob("*.md"))
        ]

    def _list(
        self, campaign_slug: str, spec: _EntitySpec[TWrite, TSummary, TDetail]
    ) -> list[TSummary]:
        return [spec.to_summary(d) for d in self._list_details(campaign_slug, spec)]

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
        now = datetime.now(UTC).isoformat()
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
        parsed_body = parse_known_h2_sections(existing_body, spec.known_headings)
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
        now = datetime.now(UTC).isoformat()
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

    def create_session(self, campaign_slug: str, payload: SessionWrite) -> SessionDetail:
        return self._create(campaign_slug, _SESSION_SPEC, payload)

    def get_session(self, campaign_slug: str, session_slug: str) -> SessionDetail:
        return self._get(campaign_slug, _SESSION_SPEC, session_slug)

    def update_session(
        self, campaign_slug: str, session_slug: str, payload: SessionWrite
    ) -> SessionDetail:
        return self._update(campaign_slug, _SESSION_SPEC, session_slug, payload)

    def delete_session(self, campaign_slug: str, session_slug: str) -> None:
        self._delete(campaign_slug, _SESSION_SPEC, session_slug)

    def append_session_play_log(
        self, campaign_slug: str, session_slug: str, entry: str
    ) -> SessionDetail:
        """Append a line to a Session's Play Log section, preserving frontmatter and extra sections."""
        session = self.get_session(campaign_slug, session_slug)
        existing_log = session.play_log.rstrip()
        updated_log = f"{existing_log}\n{entry}" if existing_log else entry
        payload = SessionWrite(
            title=session.title,
            session_number=session.session_number,
            visibility=session.visibility,
            tone_override=session.tone_override,
            prep=session.prep,
            play_log=updated_log,
            recap=session.recap,
            dm_only_notes=session.dm_only_notes,
        )
        return self.update_session(campaign_slug, session_slug, payload)

    def list_npcs(self, campaign_slug: str) -> list[NPCSummary]:
        return self._list(campaign_slug, _NPC_SPEC)

    def create_npc(self, campaign_slug: str, payload: NPCWrite) -> NPCDetail:
        return self._create(campaign_slug, _NPC_SPEC, payload)

    def get_npc(self, campaign_slug: str, npc_slug: str) -> NPCDetail:
        return self._get(campaign_slug, _NPC_SPEC, npc_slug)

    def update_npc(self, campaign_slug: str, npc_slug: str, payload: NPCWrite) -> NPCDetail:
        return self._update(campaign_slug, _NPC_SPEC, npc_slug, payload)

    def delete_npc(self, campaign_slug: str, npc_slug: str) -> None:
        self._delete(campaign_slug, _NPC_SPEC, npc_slug)

    def list_plot_threads(self, campaign_slug: str) -> list[PlotThreadSummary]:
        return self._list(campaign_slug, _PLOT_THREAD_SPEC)

    def create_plot_thread(self, campaign_slug: str, payload: PlotThreadWrite) -> PlotThreadDetail:
        return self._create(campaign_slug, _PLOT_THREAD_SPEC, payload)

    def get_plot_thread(self, campaign_slug: str, thread_slug: str) -> PlotThreadDetail:
        return self._get(campaign_slug, _PLOT_THREAD_SPEC, thread_slug)

    def update_plot_thread(
        self, campaign_slug: str, thread_slug: str, payload: PlotThreadWrite
    ) -> PlotThreadDetail:
        return self._update(campaign_slug, _PLOT_THREAD_SPEC, thread_slug, payload)

    def delete_plot_thread(self, campaign_slug: str, thread_slug: str) -> None:
        self._delete(campaign_slug, _PLOT_THREAD_SPEC, thread_slug)

    def list_quests(self, campaign_slug: str) -> list[QuestSummary]:
        return self._list(campaign_slug, _QUEST_SPEC)

    def create_quest(self, campaign_slug: str, payload: QuestWrite) -> QuestDetail:
        return self._create(campaign_slug, _QUEST_SPEC, payload)

    def get_quest(self, campaign_slug: str, quest_slug: str) -> QuestDetail:
        return self._get(campaign_slug, _QUEST_SPEC, quest_slug)

    def update_quest(self, campaign_slug: str, quest_slug: str, payload: QuestWrite) -> QuestDetail:
        return self._update(campaign_slug, _QUEST_SPEC, quest_slug, payload)

    def delete_quest(self, campaign_slug: str, quest_slug: str) -> None:
        self._delete(campaign_slug, _QUEST_SPEC, quest_slug)

    def list_pcs(self, campaign_slug: str, *, active_only: bool = False) -> list[PCSummary]:
        pcs = self._list(campaign_slug, _PC_SPEC)
        if active_only:
            return [pc for pc in pcs if pc.active]
        return pcs

    def create_pc(self, campaign_slug: str, payload: PCWrite) -> PCDetail:
        return self._create(campaign_slug, _PC_SPEC, payload)

    def get_pc(self, campaign_slug: str, pc_slug: str) -> PCDetail:
        return self._get(campaign_slug, _PC_SPEC, pc_slug)

    def update_pc(self, campaign_slug: str, pc_slug: str, payload: PCWrite) -> PCDetail:
        return self._update(campaign_slug, _PC_SPEC, pc_slug, payload)

    def delete_pc(self, campaign_slug: str, pc_slug: str) -> None:
        self._delete(campaign_slug, _PC_SPEC, pc_slug)

    # --- Full-detail reads (one pass, no per-item re-read) ---

    def list_session_details(self, campaign_slug: str) -> list[SessionDetail]:
        return self._list_details(campaign_slug, _SESSION_SPEC)

    def list_npc_details(self, campaign_slug: str) -> list[NPCDetail]:
        return self._list_details(campaign_slug, _NPC_SPEC)

    def list_plot_thread_details(self, campaign_slug: str) -> list[PlotThreadDetail]:
        return self._list_details(campaign_slug, _PLOT_THREAD_SPEC)

    def list_quest_details(self, campaign_slug: str) -> list[QuestDetail]:
        return self._list_details(campaign_slug, _QUEST_SPEC)

    def list_pc_details(self, campaign_slug: str, *, active_only: bool = False) -> list[PCDetail]:
        pcs = self._list_details(campaign_slug, _PC_SPEC)
        if active_only:
            return [pc for pc in pcs if pc.active]
        return pcs
