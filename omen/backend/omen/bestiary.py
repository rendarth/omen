"""Layered Bestiary store and Markdown persistence (ADR 0001, ADR 0003).

Resolves the effective Bestiary for a Campaign by merging the active System
Profile's ``starter_bestiary`` base entries with Campaign-local Markdown files
in ``campaigns/<campaign_slug>/bestiary/<entry_slug>.md``.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Query, status

from omen.campaigns import CampaignNotFoundError, CampaignStore, slugify, split_frontmatter
from omen.entity_markdown import (
    parse_known_h2_sections,
    parse_list_items,
    render_markdown_document,
    safe_markdown_path,
)
from omen.llm import LLMConfigStore, LLMMessage, LLMProvider, LLMProviderError, is_local_model
from omen.models import (
    BestiaryDraftRequest,
    BestiaryDraftResponse,
    BestiaryEntryDetail,
    BestiaryEntryTemplate,
    BestiaryEntryWrite,
    BestiarySource,
)
from omen.sourcebooks import SourcebookStore
from omen.system_profiles import SystemProfileNotFoundError, SystemProfileRegistry

BESTIARY_SUBDIR = "bestiary"
_KNOWN_SECTIONS = frozenset({"attacks", "notes"})


class BestiaryAlreadyExistsError(Exception):
    pass


class BestiaryNotFoundError(Exception):
    pass


def render_bestiary_markdown(
    slug: str,
    payload: BestiaryEntryWrite,
    *,
    existing_meta: dict[str, Any] | None = None,
    extra_sections: list[tuple[str, str]] | None = None,
    preamble: str = "",
) -> str:
    """Serialize a Bestiary entry to YAML frontmatter + Markdown body."""
    frontmatter: dict[str, Any] = dict(existing_meta) if existing_meta else {}
    frontmatter.update(
        {
            "id": slug,
            "name": payload.name,
            "role": payload.role,
            "threat_value": payload.threat_value,
            "max_hp": payload.max_hp,
            "visibility": "dm-only",
        }
    )
    if payload.hp_dice is not None:
        frontmatter["hp_dice"] = payload.hp_dice
    else:
        frontmatter.pop("hp_dice", None)
    if payload.defense is not None:
        frontmatter["defense"] = payload.defense
    else:
        frontmatter.pop("defense", None)
    if payload.stats:
        frontmatter["stats"] = payload.stats
    else:
        frontmatter.pop("stats", None)
    if payload.tags:
        frontmatter["tags"] = payload.tags
    else:
        frontmatter.pop("tags", None)

    sections: list[tuple[str, str]] = []
    if payload.attacks:
        sections.append(("Attacks", "\n".join(f"- {atk}" for atk in payload.attacks)))
    if payload.notes.strip():
        sections.append(("Notes", payload.notes.strip()))

    return render_markdown_document(
        frontmatter_data=frontmatter,
        heading=payload.name,
        sections=sections,
        extra_sections=extra_sections,
        preamble=preamble,
    )


def parse_bestiary_markdown(
    raw: str,
    fallback_slug: str,
    source: BestiarySource,
) -> BestiaryEntryDetail:
    """Parse a Campaign-local Bestiary Markdown file into ``BestiaryEntryDetail``."""
    meta, body = split_frontmatter(raw)
    parsed = parse_known_h2_sections(body, _KNOWN_SECTIONS)

    entry_slug = str(meta.get("id") or fallback_slug)
    name = str(meta.get("name") or parsed.heading or entry_slug)
    role = str(meta.get("role") or "")
    threat_raw = meta.get("threat_value", 1.0)
    threat_value = float(threat_raw) if isinstance(threat_raw, (int, float, str)) else 1.0
    max_hp_raw = meta.get("max_hp", 1)
    max_hp = int(max_hp_raw) if isinstance(max_hp_raw, (int, float, str)) else 1
    hp_dice_raw = meta.get("hp_dice")
    hp_dice = str(hp_dice_raw) if hp_dice_raw is not None else None
    defense_raw = meta.get("defense")
    defense: str | int | None = (
        defense_raw
        if isinstance(defense_raw, (str, int)) and not isinstance(defense_raw, bool)
        else None
    )
    stats_raw = meta.get("stats")
    stats = dict(stats_raw) if isinstance(stats_raw, dict) else {}
    tags_raw = meta.get("tags")
    tags = [str(t) for t in tags_raw] if isinstance(tags_raw, list) else []

    attacks_section = parsed.sections.get("attacks", "")
    attacks = parse_list_items(attacks_section) if attacks_section else []
    meta_attacks = meta.get("attacks")
    if not attacks and isinstance(meta_attacks, list):
        attacks = [str(a) for a in meta_attacks]

    notes = parsed.sections.get("notes", "").strip()
    meta_notes = meta.get("notes")
    if not notes and isinstance(meta_notes, str):
        notes = meta_notes.strip()

    return BestiaryEntryDetail(
        id=entry_slug,
        slug=entry_slug,
        name=name,
        role=role,
        threat_value=threat_value,
        max_hp=max_hp,
        hp_dice=hp_dice,
        defense=defense,
        attacks=attacks,
        stats=stats,
        tags=tags,
        notes=notes,
        source=source,
        markdown=raw,
    )


def _template_to_detail(tpl: BestiaryEntryTemplate) -> BestiaryEntryDetail:
    tags_raw = getattr(tpl, "tags", None)
    tags = [str(t) for t in tags_raw] if isinstance(tags_raw, list) else []
    write = BestiaryEntryWrite(
        slug=tpl.id,
        name=tpl.name,
        role=tpl.role,
        threat_value=tpl.threat_value,
        max_hp=tpl.max_hp,
        hp_dice=tpl.hp_dice,
        defense=tpl.defense,
        attacks=list(tpl.attacks),
        stats=dict(tpl.stats),
        tags=tags,
        notes=tpl.notes,
    )
    return BestiaryEntryDetail(
        id=tpl.id,
        **write.model_dump(),
        source="system_profile",
        markdown=render_bestiary_markdown(tpl.id, write),
    )


class BestiaryStore:
    def __init__(self, store: CampaignStore, profiles: SystemProfileRegistry) -> None:
        self._store = store
        self._profiles = profiles

    def _bestiary_dir(self, campaign_slug: str) -> Path:
        # Ensure campaign exists (raises CampaignNotFoundError if missing)
        return self._store.get_campaign_dir(campaign_slug) / BESTIARY_SUBDIR

    def _entry_path(self, campaign_slug: str, entry_slug: str) -> Path:
        try:
            return safe_markdown_path(self._bestiary_dir(campaign_slug), entry_slug)
        except ValueError as exc:
            raise BestiaryNotFoundError(f"Invalid bestiary slug '{entry_slug}'.") from exc

    def _base_entries(self, campaign_slug: str) -> dict[str, BestiaryEntryDetail]:
        campaign = self._store.get(campaign_slug)
        try:
            profile = self._profiles.get(campaign.system_profile)
        except SystemProfileNotFoundError:
            return {}
        return {tpl.id: _template_to_detail(tpl) for tpl in profile.starter_bestiary}

    def _merged_entries(self, campaign_slug: str) -> dict[str, BestiaryEntryDetail]:
        base = self._base_entries(campaign_slug)
        merged: dict[str, BestiaryEntryDetail] = dict(base)
        bestiary_dir = self._bestiary_dir(campaign_slug)
        if bestiary_dir.is_dir():
            for md_file in sorted(bestiary_dir.glob("*.md")):
                entry_slug = md_file.stem
                source: BestiarySource = "override" if entry_slug in base else "campaign"
                raw = md_file.read_text(encoding="utf-8")
                merged[entry_slug] = parse_bestiary_markdown(raw, entry_slug, source)
        return merged

    def list_entries(
        self,
        campaign_slug: str,
        *,
        q: str | None = None,
        tag: str | None = None,
        source: BestiarySource | None = None,
        min_threat: float | None = None,
        max_threat: float | None = None,
    ) -> list[BestiaryEntryDetail]:
        entries = list(self._merged_entries(campaign_slug).values())

        if q:
            needle = q.strip().lower()
            entries = [
                e
                for e in entries
                if needle in e.name.lower()
                or needle in e.role.lower()
                or needle in e.notes.lower()
                or any(needle in t.lower() for t in e.tags)
            ]

        if tag:
            tag_needle = tag.strip().lower()
            entries = [e for e in entries if any(t.lower() == tag_needle for t in e.tags)]

        if source is not None:
            entries = [e for e in entries if e.source == source]

        if min_threat is not None:
            entries = [e for e in entries if e.threat_value >= min_threat]

        if max_threat is not None:
            entries = [e for e in entries if e.threat_value <= max_threat]

        entries.sort(key=lambda e: (e.threat_value, e.name.lower()))
        return entries

    def get_entry(self, campaign_slug: str, entry_slug: str) -> BestiaryEntryDetail:
        merged = self._merged_entries(campaign_slug)
        if entry_slug not in merged:
            raise BestiaryNotFoundError(f"Bestiary entry '{entry_slug}' not found.")
        return merged[entry_slug]

    def create_entry(self, campaign_slug: str, payload: BestiaryEntryWrite) -> BestiaryEntryDetail:
        bestiary_dir = self._bestiary_dir(campaign_slug)
        entry_slug = slugify(payload.slug) if payload.slug else slugify(payload.name)
        md_path = bestiary_dir / f"{entry_slug}.md"
        if md_path.exists():
            raise BestiaryAlreadyExistsError(
                f"Campaign bestiary entry '{entry_slug}' already exists."
            )
        bestiary_dir.mkdir(parents=True, exist_ok=True)
        raw = render_bestiary_markdown(entry_slug, payload)
        md_path.write_text(raw, encoding="utf-8")

        base = self._base_entries(campaign_slug)
        source: BestiarySource = "override" if entry_slug in base else "campaign"
        return parse_bestiary_markdown(raw, entry_slug, source)

    def update_entry(
        self,
        campaign_slug: str,
        entry_slug: str,
        payload: BestiaryEntryWrite,
    ) -> BestiaryEntryDetail:
        md_path = self._entry_path(campaign_slug, entry_slug)
        base = self._base_entries(campaign_slug)

        if not md_path.exists() and entry_slug not in base:
            raise BestiaryNotFoundError(f"Bestiary entry '{entry_slug}' not found.")

        existing_meta: dict[str, Any] | None = None
        extra_sections: list[tuple[str, str]] | None = None
        preamble = ""
        if md_path.exists():
            existing_raw = md_path.read_text(encoding="utf-8")
            existing_meta, existing_body = split_frontmatter(existing_raw)
            parsed = parse_known_h2_sections(existing_body, _KNOWN_SECTIONS)
            extra_sections = parsed.extra_sections
            preamble = parsed.preamble

        md_path.parent.mkdir(parents=True, exist_ok=True)
        raw = render_bestiary_markdown(
            entry_slug,
            payload,
            existing_meta=existing_meta,
            extra_sections=extra_sections,
            preamble=preamble,
        )
        md_path.write_text(raw, encoding="utf-8")

        source: BestiarySource = "override" if entry_slug in base else "campaign"
        return parse_bestiary_markdown(raw, entry_slug, source)

    def delete_entry(self, campaign_slug: str, entry_slug: str) -> None:
        md_path = self._entry_path(campaign_slug, entry_slug)
        if not md_path.exists():
            raise BestiaryNotFoundError(
                f"No campaign-local bestiary entry '{entry_slug}' to delete."
            )
        md_path.unlink()

    def sync_entries(self, campaign_slug: str, entries: list[BestiaryEntryWrite]) -> int:
        """Upsert parsed sourcebook entries into the campaign's local bestiary directory."""
        self._store.get(campaign_slug)
        if not entries:
            return 0
        bestiary_dir = self._bestiary_dir(campaign_slug)
        bestiary_dir.mkdir(parents=True, exist_ok=True)
        synced = 0
        for payload in entries:
            entry_slug = slugify(payload.name)
            if not entry_slug:
                continue
            md_path = bestiary_dir / f"{entry_slug}.md"
            raw = render_bestiary_markdown(entry_slug, payload)
            md_path.write_text(raw, encoding="utf-8")
            synced += 1
        return synced


def _extract_json_object(raw: str) -> dict[str, Any]:
    """Extract a JSON object from an LLM response (handling optional code fences)."""
    text = raw.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    if fence_match:
        text = fence_match.group(1)
    else:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1 and end > start:
            text = text[start : end + 1]
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise ValueError("LLM draft response was not a JSON object.")
    return parsed


def draft_bestiary_entry(
    *,
    store: CampaignStore,
    profiles: SystemProfileRegistry,
    sourcebooks: SourcebookStore,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
    campaign_slug: str,
    request: BestiaryDraftRequest,
) -> BestiaryDraftResponse:
    """Draft a structured Bestiary entry using optional Sourcebook excerpts and the LLM."""
    campaign = store.get(campaign_slug)
    profile = profiles.get(campaign.system_profile)

    citations: list[str] = []
    excerpt_blocks: list[str] = []
    if request.use_rulebooks:
        results = sourcebooks.search(request.prompt, limit=4, system_profile=profile.id)
        for hit in results:
            if hit.filename not in citations:
                citations.append(hit.filename)
            page_label = f" (p. {hit.page})" if hit.page is not None else ""
            excerpt_blocks.append(f"[{hit.filename}{page_label}]\n{hit.content}")

    system_msg = (
        f"You are a tabletop RPG stat-block drafter for the '{profile.name}' ruleset "
        f"(tone: {profile.tone}). Return ONLY a single valid JSON object with keys: "
        "name (string), role (string), threat_value (number), max_hp (integer >= 1), "
        "hp_dice (string or null), defense (string or integer or null), "
        "attacks (array of strings), stats (object), tags (array of strings), notes (string)."
    )
    user_parts = [f"Draft a Bestiary stat block for: {request.prompt}"]
    if excerpt_blocks:
        user_parts.append("Relevant Rulebook Excerpts:\n\n" + "\n\n---\n\n".join(excerpt_blocks))

    messages: list[LLMMessage] = [
        {"role": "system", "content": system_msg},
        {"role": "user", "content": "\n\n".join(user_parts)},
    ]

    effective = llm_config.resolve(campaign.system_profile)
    model = request.model or effective.synthesis
    api_base = effective.api_base if is_local_model(model) else None
    raw = llm.complete(model=model, messages=messages, api_base=api_base)

    try:
        data = _extract_json_object(raw)
        draft = BestiaryEntryWrite.model_validate(data)
    except Exception:
        # Graceful fallback if the LLM returns non-JSON prose
        draft = BestiaryEntryWrite(
            name=request.prompt.strip()[:120],
            role="Creature",
            threat_value=1.0,
            max_hp=10,
            notes=raw.strip(),
        )

    return BestiaryDraftResponse(draft=draft, rulebook_citations=citations)


def build_bestiary_router(
    *,
    store: CampaignStore,
    profiles: SystemProfileRegistry,
    sourcebooks: SourcebookStore,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
) -> APIRouter:
    router = APIRouter()
    bestiary = BestiaryStore(store, profiles)

    @router.get(
        "/api/campaigns/{slug}/bestiary",
        response_model=list[BestiaryEntryDetail],
    )
    def list_bestiary(
        slug: str,
        q: str | None = Query(default=None),
        tag: str | None = Query(default=None),
        source: BestiarySource | None = Query(default=None),
        min_threat: float | None = Query(default=None),
        max_threat: float | None = Query(default=None),
    ) -> list[BestiaryEntryDetail]:
        try:
            return bestiary.list_entries(
                slug,
                q=q,
                tag=tag,
                source=source,
                min_threat=min_threat,
                max_threat=max_threat,
            )
        except CampaignNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    @router.post(
        "/api/campaigns/{slug}/bestiary/draft",
        response_model=BestiaryDraftResponse,
    )
    def draft_bestiary(slug: str, payload: BestiaryDraftRequest) -> BestiaryDraftResponse:
        try:
            return draft_bestiary_entry(
                store=store,
                profiles=profiles,
                sourcebooks=sourcebooks,
                llm_config=llm_config,
                llm=llm,
                campaign_slug=slug,
                request=payload,
            )
        except (CampaignNotFoundError, SystemProfileNotFoundError) as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
        except LLMProviderError as exc:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    @router.get(
        "/api/campaigns/{slug}/bestiary/{entry_slug}",
        response_model=BestiaryEntryDetail,
    )
    def get_bestiary_entry(slug: str, entry_slug: str) -> BestiaryEntryDetail:
        try:
            return bestiary.get_entry(slug, entry_slug)
        except (CampaignNotFoundError, BestiaryNotFoundError) as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    @router.post(
        "/api/campaigns/{slug}/bestiary",
        response_model=BestiaryEntryDetail,
        status_code=status.HTTP_201_CREATED,
    )
    def create_bestiary_entry(slug: str, payload: BestiaryEntryWrite) -> BestiaryEntryDetail:
        try:
            return bestiary.create_entry(slug, payload)
        except CampaignNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
        except BestiaryAlreadyExistsError as exc:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc

    @router.put(
        "/api/campaigns/{slug}/bestiary/{entry_slug}",
        response_model=BestiaryEntryDetail,
    )
    def update_bestiary_entry(
        slug: str, entry_slug: str, payload: BestiaryEntryWrite
    ) -> BestiaryEntryDetail:
        try:
            return bestiary.update_entry(slug, entry_slug, payload)
        except (CampaignNotFoundError, BestiaryNotFoundError) as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    @router.delete(
        "/api/campaigns/{slug}/bestiary/{entry_slug}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def delete_bestiary_entry(slug: str, entry_slug: str) -> None:
        try:
            bestiary.delete_entry(slug, entry_slug)
        except (CampaignNotFoundError, BestiaryNotFoundError) as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    return router
