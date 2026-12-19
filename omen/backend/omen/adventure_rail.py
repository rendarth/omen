"""Adventure Rail models, storage, Markdown serialization, and LLM extraction.

A Campaign's Adventure Rail is an editable milestone outline of key story beats
extracted from an attached Adventure Sourcebook. It is stored as a singleton
Markdown file with YAML frontmatter (``rail.md``) at the Campaign directory root
(ADR-0001), always ``visibility: dm-only`` (ADR-0002), so it never reaches an
NPC-facing prompt.

Rail state: ``on-rail`` | ``tangent`` | ``re-converging``.
"""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from omen.campaigns import CampaignStore, split_frontmatter
from omen.entity_markdown import (
    RenderContext,
    parse_known_h2_sections,
    render_markdown_document,
)
from omen.llm import LLMConfigStore, LLMMessage, LLMProvider, LLMProviderError
from omen.models import CampaignDetail, NonBlankStr, SystemProfile
from omen.sourcebooks import SourcebookStore
from omen.spoiler_gate import normalize_visibility
from omen.synthesis_prompts import format_chunks_context
from omen.synthesis_turn import extract_json_object, resolve_synthesis_model
from omen.system_profiles import (
    SystemProfileRegistry,
    resolve_effective_tone,
    resolve_synthesis_agent,
)

# The Rail keeps all structured content (beats, section references) in YAML
# frontmatter, so it reserves no H2 body sections: every heading in the body is
# DM prose, preserved verbatim as preamble/extra sections by
# ``parse_known_h2_sections`` (ADR-0001: the Markdown file is the source of truth).
RAIL_KNOWN_SECTIONS: frozenset[str] = frozenset({})

_RAIL_SCHEMA_HINT = (
    'Return ONLY a valid JSON object with keys: "title" (string), '
    '"rail_state" ("on-rail" | "tangent" | "re-converging"), "beats" (list of '
    'objects with "title" (string), "status" (string), "section_reference" '
    '(string or null)), "section_references" (list of strings).'
)


class AdventureBeat(BaseModel):
    """One milestone beat on a Campaign's Adventure Rail."""

    title: NonBlankStr = Field(..., min_length=1, max_length=200)
    status: str = Field(default="pending", max_length=60)
    section_reference: str | None = Field(default=None, max_length=200)


class AdventureRailWrite(BaseModel):
    """Payload for creating or updating a Campaign's Adventure Rail."""

    title: NonBlankStr = Field(..., min_length=1, max_length=200)
    rail_state: Literal["on-rail", "tangent", "re-converging"] = Field(default="on-rail")
    beats: list[AdventureBeat] = Field(default_factory=list)
    section_references: list[str] = Field(default_factory=list)


class AdventureRailSnapshot(BaseModel):
    """Pre-tangent snapshot of an Adventure Rail's title, beats, and section references."""

    title: str
    beats: list[AdventureBeat] = Field(default_factory=list)
    section_references: list[str] = Field(default_factory=list)


class AdventureRailDetail(BaseModel):
    """A Campaign's Adventure Rail, persisted as Markdown with YAML frontmatter."""

    slug: str = "rail"
    title: str
    rail_state: str
    beats: list[AdventureBeat] = Field(default_factory=list)
    section_references: list[str] = Field(default_factory=list)
    pre_tangent_snapshot: AdventureRailSnapshot | None = None
    visibility: str = "dm-only"
    created_at: str
    updated_at: str
    markdown: str


class AdventureRailExtractRequest(BaseModel):
    """Request to extract an Adventure Rail from attached Sourcebook chunks."""

    rulebook_ids: list[str] = Field(default_factory=list)
    model: str | None = None
    agent_id: str | None = None
    instructions: str | None = Field(default=None, max_length=2000)


class AdventureRailNotFoundError(Exception):
    pass


class AdventureRailAlreadyExistsError(Exception):
    pass


class AdventureRailStore:
    def __init__(self, campaign_store: CampaignStore) -> None:
        self._campaigns = campaign_store

    def _rail_path(self, campaign_slug: str) -> Path:
        campaign_dir = self._campaigns.get_campaign_dir(campaign_slug)
        return campaign_dir / "rail.md"

    def get(self, campaign_slug: str) -> AdventureRailDetail:
        path = self._rail_path(campaign_slug)
        if not path.is_file():
            raise AdventureRailNotFoundError(
                f"Adventure Rail for campaign '{campaign_slug}' not found."
            )
        return parse_adventure_rail_markdown(path.read_text(encoding="utf-8"), fallback_slug="rail")

    def create(self, campaign_slug: str, payload: AdventureRailWrite) -> AdventureRailDetail:
        self._campaigns.get_campaign_dir(campaign_slug)  # raises if campaign missing
        path = self._rail_path(campaign_slug)
        if path.exists():
            raise AdventureRailAlreadyExistsError(
                f"Adventure Rail for campaign '{campaign_slug}' already exists."
            )
        now = datetime.now(UTC).isoformat()
        raw = render_adventure_rail_markdown(
            "rail",
            payload,
            RenderContext(created_at=now, updated_at=now),
        )
        path.write_text(raw, encoding="utf-8")
        return parse_adventure_rail_markdown(raw, fallback_slug="rail")

    def update(self, campaign_slug: str, payload: AdventureRailWrite) -> AdventureRailDetail:
        path = self._rail_path(campaign_slug)
        if not path.is_file():
            raise AdventureRailNotFoundError(
                f"Adventure Rail for campaign '{campaign_slug}' not found."
            )
        existing_raw = path.read_text(encoding="utf-8")
        existing_meta, existing_body = split_frontmatter(existing_raw)
        parsed_body = parse_known_h2_sections(existing_body, RAIL_KNOWN_SECTIONS)
        previous_heading = str(existing_meta.get("title") or "").strip()
        heading_override = (
            parsed_body.heading
            if parsed_body.heading and parsed_body.heading != previous_heading
            else None
        )
        now = datetime.now(UTC).isoformat()
        slug = str(existing_meta.get("slug") or "rail")
        created_at = str(existing_meta.get("created_at") or now)

        existing_rail = parse_adventure_rail_markdown(existing_raw, fallback_slug=slug)
        effective_payload = payload
        snapshot = existing_rail.pre_tangent_snapshot
        if existing_rail.rail_state == "on-rail" and payload.rail_state != "on-rail":
            snapshot = AdventureRailSnapshot(
                title=existing_rail.title,
                beats=list(existing_rail.beats),
                section_references=list(existing_rail.section_references),
            )
        elif (
            existing_rail.rail_state != "on-rail"
            and payload.rail_state == "on-rail"
            and existing_rail.pre_tangent_snapshot is not None
        ):
            effective_payload = AdventureRailWrite(
                title=existing_rail.pre_tangent_snapshot.title,
                rail_state="on-rail",
                beats=list(existing_rail.pre_tangent_snapshot.beats),
                section_references=list(existing_rail.pre_tangent_snapshot.section_references),
            )
            snapshot = None

        ctx = RenderContext(
            created_at=created_at,
            updated_at=now,
            existing_meta=existing_meta,
            extra_sections=parsed_body.extra_sections,
            preamble=parsed_body.preamble,
            heading_override=heading_override,
        )
        raw = render_adventure_rail_markdown(
            slug, effective_payload, ctx, pre_tangent_snapshot=snapshot
        )
        path.write_text(raw, encoding="utf-8")
        return parse_adventure_rail_markdown(raw, fallback_slug="rail")


DEFAULT_SYNTHESIS_CHUNK_CAP = 12


def _chunks_for_rulebooks(
    rulebooks: SourcebookStore,
    system_profile: str,
    ordered_ids: list[str],
    *,
    max_chunks: int | None = None,
) -> list[dict[str, object]]:
    """Collect chunks for ``ordered_ids`` in order, deduplicated by rulebook id."""
    chunks: list[dict[str, object]] = []
    seen: set[str] = set()
    for rulebook_id in ordered_ids:
        if rulebook_id in seen:
            continue
        seen.add(rulebook_id)
        remaining: int | None = None
        if max_chunks is not None:
            remaining = max_chunks - len(chunks)
            if remaining <= 0:
                break
        chunks.extend(rulebooks.chunks_for_rulebook(system_profile, rulebook_id, limit=remaining))
    return chunks


def gather_synthesis_context(
    *,
    campaign: CampaignDetail,
    rulebooks: SourcebookStore,
    adventure_rail: AdventureRailStore,
    max_chunks: int = DEFAULT_SYNTHESIS_CHUNK_CAP,
) -> tuple[list[dict[str, object]], AdventureRailDetail | None]:
    """Gather sourcebook chunks (direct + inherited) and the active Adventure Rail.

    Direct campaign attachments come first, then system-profile-inherited rulebooks,
    deduplicated by rulebook id, bounded to ``max_chunks`` total chunks. All returned
    context is ``dm-only``: it is meant for DM-facing synthesis only and must never
    reach an NPC-facing prompt (US 20 / ADR-0002).
    """
    ordered_ids = [
        *campaign.rulebook_ids,
        *(rb.id for rb in rulebooks.list_by_profile(campaign.system_profile)),
    ]
    chunks = _chunks_for_rulebooks(
        rulebooks,
        campaign.system_profile,
        ordered_ids,
        max_chunks=max_chunks,
    )

    rail: AdventureRailDetail | None = None
    try:
        rail = adventure_rail.get(campaign.slug)
    except AdventureRailNotFoundError:
        rail = None
    return chunks, rail


def gather_extract_chunks(
    *,
    campaign: CampaignDetail,
    rulebooks: SourcebookStore,
    rulebook_ids: list[str],
) -> list[dict[str, object]]:
    """Gather chunks for the Sourcebooks explicitly requested for Rail extraction.

    Same ordering/dedup contract as :func:`gather_synthesis_context`, but driven by
    the caller-supplied ``rulebook_ids`` instead of the Campaign's attachments.
    Result is ``dm-only`` context for Rail extraction only (US 20 / ADR-0002).
    """
    return _chunks_for_rulebooks(rulebooks, campaign.system_profile, rulebook_ids)


def render_adventure_rail_markdown(
    slug: str,
    payload: AdventureRailWrite,
    ctx: RenderContext,
    *,
    pre_tangent_snapshot: AdventureRailSnapshot | None = None,
) -> str:
    meta: dict[str, object] = dict(ctx.existing_meta or {})
    meta.update(
        {
            "slug": slug,
            "title": payload.title.strip(),
            "rail_state": payload.rail_state,
            "beats": [beat.model_dump() for beat in payload.beats],
            "section_references": [
                ref.strip() for ref in payload.section_references if ref.strip()
            ],
            "visibility": "dm-only",
            "created_at": ctx.created_at,
            "updated_at": ctx.updated_at,
        }
    )
    if pre_tangent_snapshot is not None:
        meta["pre_tangent_snapshot"] = pre_tangent_snapshot.model_dump()
    else:
        meta.pop("pre_tangent_snapshot", None)
    return render_markdown_document(
        frontmatter_data=meta,
        heading=ctx.heading_override or payload.title.strip(),
        sections=[],
        extra_sections=ctx.extra_sections,
        preamble=ctx.preamble,
    )


def _parse_beats(raw_beats: object, fallback_title: str) -> list[AdventureBeat]:
    beats: list[AdventureBeat] = []
    if isinstance(raw_beats, list):
        for item in raw_beats:
            if isinstance(item, dict):
                section_ref = str(item.get("section_reference") or "").strip() or None
                beats.append(
                    AdventureBeat(
                        title=str(item.get("title") or "").strip() or fallback_title,
                        status=str(item.get("status") or "pending").strip() or "pending",
                        section_reference=section_ref,
                    )
                )
    return beats


def _parse_section_references(raw_refs: object) -> list[str]:
    if not isinstance(raw_refs, list):
        return []
    return [str(ref).strip() for ref in raw_refs if str(ref).strip()]


def parse_adventure_rail_markdown(raw: str, fallback_slug: str) -> AdventureRailDetail:
    meta, body = split_frontmatter(raw)
    parse_known_h2_sections(body, RAIL_KNOWN_SECTIONS)
    slug = str(meta.get("slug") or fallback_slug)
    title = str(meta.get("title") or slug)
    rail_state = str(meta.get("rail_state") or "on-rail")
    if rail_state not in {"on-rail", "tangent", "re-converging"}:
        rail_state = "on-rail"
    beats = _parse_beats(meta.get("beats"), fallback_title=slug)
    section_references = _parse_section_references(meta.get("section_references"))
    raw_snapshot = meta.get("pre_tangent_snapshot")
    pre_tangent_snapshot: AdventureRailSnapshot | None = None
    if isinstance(raw_snapshot, dict):
        snapshot_title = str(raw_snapshot.get("title") or title).strip() or title
        pre_tangent_snapshot = AdventureRailSnapshot(
            title=snapshot_title,
            beats=_parse_beats(raw_snapshot.get("beats"), fallback_title=slug),
            section_references=_parse_section_references(raw_snapshot.get("section_references")),
        )
    visibility = normalize_visibility(meta.get("visibility"))
    created_at = str(meta.get("created_at") or "")
    updated_at = str(meta.get("updated_at") or created_at)
    return AdventureRailDetail(
        slug=slug,
        title=title,
        rail_state=rail_state,
        beats=beats,
        section_references=section_references,
        pre_tangent_snapshot=pre_tangent_snapshot,
        visibility=visibility,
        created_at=created_at,
        updated_at=updated_at,
        markdown=raw,
    )


def extract_adventure_rail(
    *,
    store: CampaignStore,
    profiles: SystemProfileRegistry,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
    campaign_slug: str,
    rulebook_chunks: list[dict[str, object]],
    model: str | None = None,
    agent_id: str | None = None,
    instructions: str = "",
) -> AdventureRailWrite:
    """Ask the LLM to extract an editable Adventure Rail from sourcebook chunks.

    Returns an unpersisted :class:`AdventureRailWrite`. The caller persists it via
    :meth:`AdventureRailStore.create` / :meth:`AdventureRailStore.update`.
    """
    campaign: CampaignDetail = store.get(campaign_slug)
    profile: SystemProfile = profiles.get(campaign.system_profile)
    agent = resolve_synthesis_agent(
        profile,
        "session_synthesis",
        agent_override=agent_id,
        campaign_defaults=campaign.synthesis_agents,
    )
    effective_tone = resolve_effective_tone(
        profile,
        campaign_tone=campaign.default_tone,
        session_tone=None,
    )

    system_prompt = (
        "You are an editorial tabletop RPG assistant for the DM. "
        f"System Profile: {profile.name} (Tone: {effective_tone}). "
        f"{_RAIL_SCHEMA_HINT} "
        "Extract a milestone outline of key story beats from the attached "
        "Adventure Sourcebook chunks. Preserve the original beat order and "
        "section references so the rail can later be compared against actual "
        "play to detect tangents and re-convergences."
    )

    user_parts = [
        f"Campaign: {campaign.name}.",
        f"Campaign Description: {campaign.description or '(none)'}",
        format_chunks_context(rulebook_chunks),
    ]
    if instructions.strip():
        user_parts.append(f"Additional DM Instructions:\n{instructions.strip()}")

    messages: list[LLMMessage] = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": "\n\n".join(user_parts)},
    ]

    model_to_use, synth_api_base = resolve_synthesis_model(
        llm_config,
        campaign.system_profile,
        agent=agent,
        model_override=model,
    )
    raw_response = llm.complete(
        model_to_use,
        messages,
        api_base=synth_api_base,
    )

    parsed = extract_json_object(raw_response, context="Rail Extraction LLM")
    try:
        return AdventureRailWrite.model_validate(parsed)
    except Exception as exc:  # pydantic.ValidationError or ValueError
        raise LLMProviderError(f"Rail Extraction LLM response failed validation: {exc}") from exc
