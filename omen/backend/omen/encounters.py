"""Encounter Generator, Combatant Tracker, and Markdown persistence (US 24-30).

Encounters are stored as Markdown + YAML frontmatter in
``campaigns/<campaign_slug>/encounters/<encounter_slug>.md`` with
``visibility: dm-only`` (ADR 0001, ADR 0002).
"""

from __future__ import annotations

import json
import random
import re
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from omen.bestiary import BestiaryStore
from omen.campaigns import CampaignStore, slugify, split_frontmatter
from omen.dice import DiceRng
from omen.entities import EntityStore
from omen.entity_markdown import (
    parse_known_h2_sections,
    render_markdown_document,
    safe_markdown_path,
)
from omen.llm import LLMConfigStore, LLMMessage, LLMProvider, is_local_model
from omen.models import BestiaryEntryDetail, EncounterDifficultyTier, NonBlankStr
from omen.sourcebooks import SourcebookStore
from omen.system_profiles import SystemProfileRegistry

ENCOUNTERS_SUBDIR = "encounters"
_KNOWN_SECTIONS = frozenset({"combatants", "notes"})
_MAX_GENERATED_COMBATANTS = 12


class EncounterAlreadyExistsError(Exception):
    pass


class EncounterNotFoundError(Exception):
    pass


class EncounterCombatant(BaseModel):
    instance_id: NonBlankStr = Field(..., min_length=1)
    template_slug: str | None = None
    label: NonBlankStr = Field(..., min_length=1)
    role: str = ""
    threat_value: float = 1.0
    hp_current: int = Field(ge=0)
    hp_max: int = Field(ge=1)
    defense: str | int | None = None
    attacks: list[str] = Field(default_factory=list)
    statuses: list[str] = Field(default_factory=list)
    initiative: int | None = None
    stats: dict[str, Any] = Field(default_factory=dict)
    notes: str = ""


class EncounterWrite(BaseModel):
    name: NonBlankStr = Field(..., min_length=1)
    difficulty: str = "medium"
    session_slug: str | None = None
    theme: str | None = None
    budget_target: float = 0.0
    budget_used: float = 0.0
    party_summary: str = ""
    combatants: list[EncounterCombatant] = Field(default_factory=list)
    notes: str = ""


class EncounterSummary(BaseModel):
    slug: str
    name: str
    difficulty: str
    session_slug: str | None = None
    theme: str | None = None
    combatant_count: int = 0
    budget_target: float = 0.0
    budget_used: float = 0.0


class EncounterDetail(EncounterSummary):
    party_summary: str = ""
    combatants: list[EncounterCombatant] = Field(default_factory=list)
    notes: str = ""


class EncounterGenerateRequest(BaseModel):
    difficulty: str = "medium"
    theme: str | None = None
    tags: list[str] = Field(default_factory=list)
    allow_ai_fallback: bool = False
    name: str | None = None


class EncounterGenerateResponse(BaseModel):
    name: str
    difficulty: str
    difficulty_label: str
    theme: str | None = None
    budget_target: float
    budget_used: float
    party_summary: str
    active_pc_count: int
    used_ai_fallback: bool = False
    combatants: list[EncounterCombatant] = Field(default_factory=list)
    notes: str = ""


def render_encounter_markdown(
    slug: str,
    payload: EncounterWrite,
    *,
    existing_meta: dict[str, Any] | None = None,
    extra_sections: list[tuple[str, str]] | None = None,
    preamble: str = "",
) -> str:
    """Serialize an Encounter to YAML frontmatter + Markdown body."""
    frontmatter: dict[str, Any] = dict(existing_meta) if existing_meta else {}
    frontmatter.update(
        {
            "id": slug,
            "name": payload.name,
            "difficulty": payload.difficulty,
            "visibility": "dm-only",
            "budget_target": payload.budget_target,
            "budget_used": payload.budget_used,
        }
    )
    if payload.session_slug:
        frontmatter["session_slug"] = payload.session_slug
    else:
        frontmatter.pop("session_slug", None)
    if payload.theme:
        frontmatter["theme"] = payload.theme
    else:
        frontmatter.pop("theme", None)
    if payload.party_summary:
        frontmatter["party_summary"] = payload.party_summary
    else:
        frontmatter.pop("party_summary", None)
    frontmatter["combatants"] = [c.model_dump() for c in payload.combatants]

    sections: list[tuple[str, str]] = []
    if payload.combatants:
        lines = []
        for c in payload.combatants:
            status_str = f" [{', '.join(c.statuses)}]" if c.statuses else ""
            init_str = f" (Init {c.initiative})" if c.initiative is not None else ""
            lines.append(f"- {c.label}: {c.hp_current}/{c.hp_max} HP{init_str}{status_str}")
        sections.append(("Combatants", "\n".join(lines)))
    if payload.notes.strip():
        sections.append(("Notes", payload.notes.strip()))

    return render_markdown_document(
        frontmatter_data=frontmatter,
        heading=payload.name,
        sections=sections,
        extra_sections=extra_sections,
        preamble=preamble,
    )


def parse_encounter_markdown(raw: str, fallback_slug: str) -> EncounterDetail:
    """Parse an Encounter Markdown file into ``EncounterDetail``."""
    meta, body = split_frontmatter(raw)
    parsed = parse_known_h2_sections(body, _KNOWN_SECTIONS)

    enc_slug = str(meta.get("id") or fallback_slug)
    name = str(meta.get("name") or parsed.heading or enc_slug)
    difficulty = str(meta.get("difficulty") or "medium")
    session_slug = str(meta["session_slug"]) if meta.get("session_slug") else None
    theme = str(meta["theme"]) if meta.get("theme") else None
    party_summary = str(meta.get("party_summary") or "")
    budget_target_raw = meta.get("budget_target")
    budget_target = (
        float(budget_target_raw) if isinstance(budget_target_raw, (int, float, str)) else 0.0
    )
    budget_used_raw = meta.get("budget_used")
    budget_used = float(budget_used_raw) if isinstance(budget_used_raw, (int, float, str)) else 0.0

    raw_combatants = meta.get("combatants") or []
    combatants: list[EncounterCombatant] = []
    if isinstance(raw_combatants, list):
        for item in raw_combatants:
            if isinstance(item, dict):
                combatants.append(EncounterCombatant.model_validate(item))

    notes = parsed.sections.get("notes", "").strip()
    return EncounterDetail(
        slug=enc_slug,
        name=name,
        difficulty=difficulty,
        session_slug=session_slug,
        theme=theme,
        combatant_count=len(combatants),
        budget_target=budget_target,
        budget_used=budget_used,
        party_summary=party_summary,
        combatants=combatants,
        notes=notes,
    )


class EncounterStore:
    """Campaign-scoped Encounter persistence and deterministic generator."""

    def __init__(
        self,
        campaigns: CampaignStore,
        entities: EntityStore,
        profiles: SystemProfileRegistry,
        bestiary: BestiaryStore,
    ) -> None:
        self._campaigns = campaigns
        self._entities = entities
        self._profiles = profiles
        self._bestiary = bestiary

    def _encounters_dir(self, campaign_slug: str) -> Path:
        self._campaigns.get(campaign_slug)
        return self._campaigns.get_campaign_dir(campaign_slug) / ENCOUNTERS_SUBDIR

    def _entry_path(self, campaign_slug: str, encounter_slug: str) -> Path:
        try:
            return safe_markdown_path(self._encounters_dir(campaign_slug), encounter_slug)
        except ValueError as exc:
            raise EncounterNotFoundError(f"Invalid encounter slug '{encounter_slug}'.") from exc

    def list_encounters(
        self,
        campaign_slug: str,
        *,
        session_slug: str | None = None,
    ) -> list[EncounterSummary]:
        enc_dir = self._encounters_dir(campaign_slug)
        if not enc_dir.exists():
            return []
        results: list[EncounterSummary] = []
        for path in sorted(enc_dir.glob("*.md")):
            detail = parse_encounter_markdown(path.read_text(encoding="utf-8"), path.stem)
            if session_slug is not None and detail.session_slug != session_slug:
                continue
            results.append(
                EncounterSummary(
                    slug=detail.slug,
                    name=detail.name,
                    difficulty=detail.difficulty,
                    session_slug=detail.session_slug,
                    theme=detail.theme,
                    combatant_count=detail.combatant_count,
                    budget_target=detail.budget_target,
                    budget_used=detail.budget_used,
                )
            )
        return results

    def get_encounter(self, campaign_slug: str, encounter_slug: str) -> EncounterDetail:
        path = self._entry_path(campaign_slug, encounter_slug)
        if not path.exists():
            raise EncounterNotFoundError(
                f"Encounter '{encounter_slug}' not found in campaign '{campaign_slug}'."
            )
        return parse_encounter_markdown(path.read_text(encoding="utf-8"), encounter_slug)

    def create_encounter(self, campaign_slug: str, payload: EncounterWrite) -> EncounterDetail:
        enc_dir = self._encounters_dir(campaign_slug)
        base_slug = slugify(payload.name)
        enc_slug = base_slug
        counter = 2
        while (enc_dir / f"{enc_slug}.md").exists():
            enc_slug = f"{base_slug}-{counter}"
            counter += 1
        enc_dir.mkdir(parents=True, exist_ok=True)
        path = enc_dir / f"{enc_slug}.md"
        path.write_text(render_encounter_markdown(enc_slug, payload), encoding="utf-8")
        return self.get_encounter(campaign_slug, enc_slug)

    def update_encounter(
        self,
        campaign_slug: str,
        encounter_slug: str,
        payload: EncounterWrite,
    ) -> EncounterDetail:
        path = self._entry_path(campaign_slug, encounter_slug)
        if not path.exists():
            raise EncounterNotFoundError(
                f"Encounter '{encounter_slug}' not found in campaign '{campaign_slug}'."
            )
        existing_raw = path.read_text(encoding="utf-8")
        existing_meta, existing_body = split_frontmatter(existing_raw)
        parsed = parse_known_h2_sections(existing_body, _KNOWN_SECTIONS)
        path.write_text(
            render_encounter_markdown(
                encounter_slug,
                payload,
                existing_meta=existing_meta,
                extra_sections=parsed.extra_sections,
                preamble=parsed.preamble,
            ),
            encoding="utf-8",
        )
        return self.get_encounter(campaign_slug, encounter_slug)

    def delete_encounter(self, campaign_slug: str, encounter_slug: str) -> None:
        path = self._entry_path(campaign_slug, encounter_slug)
        if not path.exists():
            raise EncounterNotFoundError(
                f"Encounter '{encounter_slug}' not found in campaign '{campaign_slug}'."
            )
        path.unlink()

    def generate_encounter(
        self,
        campaign_slug: str,
        request: EncounterGenerateRequest,
        *,
        rng: DiceRng | None = None,
        sourcebooks: SourcebookStore | None = None,
        llm_config: LLMConfigStore | None = None,
        llm: LLMProvider | None = None,
    ) -> EncounterGenerateResponse:
        campaign = self._campaigns.get(campaign_slug)
        profile = self._profiles.get(campaign.system_profile)
        active_pcs = self._entities.list_pc_details(campaign_slug, active_only=True)
        balance = profile.encounter_balance

        party_metric = balance.party_power_metric if balance else "pc_count"
        threat_metric = balance.creature_threat_metric if balance else "threat_rating"
        tier_key, tier = _resolve_difficulty_tier(
            balance.tiers if balance else {}, request.difficulty
        )

        party_power, party_summary = _compute_party_power(active_pcs, party_metric)
        budget_target = round(party_power * tier.multiplier, 2)

        all_entries = self._bestiary.list_entries(campaign_slug)
        matched_entries = _filter_by_theme_and_tags(all_entries, request.theme, request.tags)

        used_ai_fallback = False
        pool = matched_entries
        notes = tier.notes

        if not pool and request.allow_ai_fallback and llm is not None and llm_config is not None:
            fallback_entry = _synthesize_fallback_creature(
                campaign_slug=campaign_slug,
                profile_id=profile.id,
                profile_name=profile.name,
                theme=request.theme or ", ".join(request.tags) or "monster",
                budget_target=budget_target,
                threat_metric=threat_metric,
                sourcebooks=sourcebooks,
                llm_config=llm_config,
                llm=llm,
            )
            if fallback_entry is not None:
                pool = [fallback_entry]
                used_ai_fallback = True
                notes = f"{notes} (AI fallback creature synthesized for theme.)".strip()

        if not pool:
            pool = all_entries

        choose: DiceRng = (
            rng if rng is not None else (lambda sides: random.randint(1, sides))  # noqa: S311 - tabletop RNG, not crypto
        )
        selected, budget_used = _select_for_budget(pool, budget_target, threat_metric, choose)
        combatants = _instantiate_combatants(selected)

        default_name = (
            f"{request.theme.strip().title()} Encounter"
            if request.theme and request.theme.strip()
            else f"{tier.label} Encounter"
        )
        return EncounterGenerateResponse(
            name=request.name.strip() if request.name and request.name.strip() else default_name,
            difficulty=tier_key,
            difficulty_label=tier.label,
            theme=request.theme,
            budget_target=budget_target,
            budget_used=round(budget_used, 2),
            party_summary=party_summary,
            active_pc_count=len(active_pcs),
            used_ai_fallback=used_ai_fallback,
            combatants=combatants,
            notes=notes,
        )


def _resolve_difficulty_tier(
    tiers: dict[str, EncounterDifficultyTier],
    requested: str,
) -> tuple[str, EncounterDifficultyTier]:
    needle = requested.strip().lower()
    for key, tier in tiers.items():
        if key.lower() == needle or tier.label.lower() == needle:
            return key, tier
    if "medium" in tiers:
        return "medium", tiers["medium"]
    if tiers:
        first_key = next(iter(tiers))
        return first_key, tiers[first_key]
    return needle or "medium", EncounterDifficultyTier(label="Medium", multiplier=1.0, notes="")


def _compute_party_power(active_pcs: list[Any], party_metric: str) -> tuple[float, str]:
    count = len(active_pcs)
    if count == 0:
        return 1.0, "0 active PCs (using baseline power 1)"
    if party_metric == "level_sum":
        total_level = sum(max(1, int(pc.stats.get("level", 1) or 1)) for pc in active_pcs)
        return float(total_level), f"{count} active PC(s), total level {total_level}"
    return float(count), f"{count} active PC(s)"


def _creature_cost(entry: BestiaryEntryDetail, threat_metric: str) -> float:
    if threat_metric == "hp":
        return max(1.0, float(entry.max_hp))
    return max(0.25, float(entry.threat_value))


def _filter_by_theme_and_tags(
    entries: list[BestiaryEntryDetail],
    theme: str | None,
    tags: list[str],
) -> list[BestiaryEntryDetail]:
    terms = [t.strip().lower() for t in tags if t.strip()]
    if theme and theme.strip():
        terms.append(theme.strip().lower())
    if not terms:
        return entries

    matched: list[BestiaryEntryDetail] = []
    for entry in entries:
        haystack = " ".join([entry.name, entry.role, entry.notes, *entry.tags]).lower()
        if any(term in haystack for term in terms):
            matched.append(entry)
    return matched


def _select_for_budget(
    pool: list[BestiaryEntryDetail],
    budget_target: float,
    threat_metric: str,
    rng: DiceRng,
) -> tuple[list[BestiaryEntryDetail], float]:
    if not pool:
        return [], 0.0
    ordered = sorted(pool, key=lambda e: (_creature_cost(e, threat_metric), e.slug))
    selected: list[BestiaryEntryDetail] = []
    used = 0.0
    remaining = budget_target

    while len(selected) < _MAX_GENERATED_COMBATANTS:
        affordable = [e for e in ordered if _creature_cost(e, threat_metric) <= remaining + 1e-6]
        if not affordable:
            if not selected:
                pick = ordered[0]
                selected.append(pick)
                used += _creature_cost(pick, threat_metric)
            break
        idx = rng(len(affordable)) - 1 if len(affordable) > 1 else 0
        pick = affordable[max(0, min(idx, len(affordable) - 1))]
        cost = _creature_cost(pick, threat_metric)
        selected.append(pick)
        used += cost
        remaining -= cost
        if remaining <= 0:
            break

    return selected, used


def _instantiate_combatants(entries: list[BestiaryEntryDetail]) -> list[EncounterCombatant]:
    counts: dict[str, int] = {}
    combatants: list[EncounterCombatant] = []
    for entry in entries:
        n = counts.get(entry.slug, 0) + 1
        counts[entry.slug] = n
        combatants.append(
            EncounterCombatant(
                instance_id=f"{entry.slug}-{n}",
                template_slug=entry.slug,
                label=f"{entry.name} #{n}",
                role=entry.role,
                threat_value=entry.threat_value,
                hp_current=entry.max_hp,
                hp_max=entry.max_hp,
                defense=entry.defense,
                attacks=list(entry.attacks),
                statuses=[],
                initiative=None,
                stats=dict(entry.stats),
                notes=entry.notes,
            )
        )
    return combatants


def _synthesize_fallback_creature(
    *,
    campaign_slug: str,
    profile_id: str,
    profile_name: str,
    theme: str,
    budget_target: float,
    threat_metric: str,
    sourcebooks: SourcebookStore | None,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
) -> BestiaryEntryDetail | None:
    excerpts = ""
    if sourcebooks is not None:
        try:
            hits = sourcebooks.search(theme, limit=3, system_profile=profile_id)
            if hits:
                excerpts = "\n\n".join(h.content for h in hits)
        except Exception:
            excerpts = ""

    effective = llm_config.resolve(profile_id)
    model = effective.synthesis
    api_base = effective.api_base if is_local_model(model) else None
    prompt = (
        f"Create ONE tabletop RPG enemy stat block for {profile_name} matching theme '{theme}' "
        f"with {threat_metric} budget around {budget_target}. "
        "Return ONLY valid JSON with keys: name, role, threat_value, max_hp, defense, attacks, stats, notes."
    )
    if excerpts:
        prompt += f"\n\nRulebook excerpts:\n{excerpts}"

    raw = llm.complete(
        model,
        [LLMMessage(role="user", content=prompt)],
        api_base=api_base,
        temperature=0.4,
    )
    match = re.search(r"\{.*\}", raw, re.DOTALL)
    if not match:
        return None
    data = json.loads(match.group(0))
    name = str(data.get("name") or f"{theme.title()} Foe")
    entry_slug = slugify(name)
    return BestiaryEntryDetail(
        id=entry_slug,
        slug=entry_slug,
        name=name,
        role=str(data.get("role") or "foe"),
        threat_value=float(data.get("threat_value") or max(1.0, budget_target)),
        max_hp=max(1, int(data.get("max_hp") or 10)),
        defense=data.get("defense"),
        attacks=[str(a) for a in (data.get("attacks") or [])],
        stats=dict(data.get("stats") or {}),
        tags=[theme],
        notes=str(data.get("notes") or ""),
        source="campaign",
    )
