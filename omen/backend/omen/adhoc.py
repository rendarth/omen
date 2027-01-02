"""Ad-hoc character rolling, mid-session table evaluation, and scratch-card promotion."""

from __future__ import annotations

from typing import Literal
from uuid import uuid4

from fastapi import FastAPI, HTTPException, status
from pydantic import BaseModel, Field

from omen.campaigns import CampaignStore
from omen.dice import DiceNotationError, DiceRng, DiceRollResponse, roll_expression
from omen.entities import EntityStore
from omen.models import (
    NonBlankStr,
    NPCDetail,
    NPCWrite,
    PCDetail,
    PCWrite,
    RollTableDefinition,
    StatFieldSchema,
    StatValue,
    SystemProfile,
)
from omen.system_profiles import SystemProfileRegistry


class AdHocCharacterRequest(BaseModel):
    kind: Literal["pc", "npc"]
    name: str | None = Field(default=None, max_length=200)


class AdHocTableRollRequest(BaseModel):
    table_key: NonBlankStr = Field(..., min_length=1, max_length=120)


class AdHocTableRollResponse(BaseModel):
    table_id: str
    table_name: str
    category: str
    dice: str
    total: int
    result: str
    effect: str | None = None
    roll: DiceRollResponse


class AdHocCharacterResponse(BaseModel):
    scratch_id: str
    kind: Literal["pc", "npc"]
    name: str
    system_profile_id: str
    stats: dict[str, StatValue] = Field(default_factory=dict)
    hp_current: int | None = None
    hp_max: int | None = None
    traits: list[str] = Field(default_factory=list)
    statuses: list[str] = Field(default_factory=list)
    stat_rolls: dict[str, DiceRollResponse] = Field(default_factory=dict)
    table_rolls: list[AdHocTableRollResponse] = Field(default_factory=list)


class AdHocPromoteRequest(BaseModel):
    kind: Literal["pc", "npc"]
    name: NonBlankStr = Field(..., min_length=1, max_length=200)
    hp_current: int | None = None
    hp_max: int | None = Field(default=None, ge=0)
    stats: dict[str, StatValue] = Field(default_factory=dict)
    traits: list[str] = Field(default_factory=list)
    statuses: list[str] = Field(default_factory=list)
    notes: str = Field(default="")
    role: str = Field(default="", max_length=200)


class AdHocPromoteResponse(BaseModel):
    kind: Literal["pc", "npc"]
    slug: str
    name: str
    pc: PCDetail | None = None
    npc: NPCDetail | None = None


def evaluate_roll_table(
    table: RollTableDefinition,
    rng: DiceRng | None = None,
) -> AdHocTableRollResponse:
    try:
        roll = roll_expression(table.dice, label=table.name, rng=rng)
    except DiceNotationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Invalid dice notation '{table.dice}' on table '{table.id}': {exc}",
        ) from exc

    matched = None
    for entry in table.entries:
        if entry.min_roll <= roll.total <= entry.max_roll:
            matched = entry
            break

    if matched is None and table.entries:
        # Clamp to closest boundary if roll falls outside declared bounds
        if roll.total < table.entries[0].min_roll:
            matched = table.entries[0]
        else:
            matched = table.entries[-1]

    return AdHocTableRollResponse(
        table_id=table.id,
        table_name=table.name,
        category=table.category,
        dice=table.dice,
        total=roll.total,
        result=matched.result if matched is not None else str(roll.total),
        effect=matched.effect if matched is not None else None,
        roll=roll,
    )


def _clamp_stat(value: int, field: StatFieldSchema) -> int:
    if field.min_value is not None:
        value = max(field.min_value, value)
    if field.max_value is not None:
        value = min(field.max_value, value)
    return value


def _extract_hp_max(stats: dict[str, StatValue]) -> int | None:
    for key in ("hp_max", "hp"):
        val = stats.get(key)
        if isinstance(val, int) and not isinstance(val, bool):
            return max(1, val)
    return None


def roll_adhoc_character(
    profile: SystemProfile,
    payload: AdHocCharacterRequest,
    rng: DiceRng | None = None,
) -> AdHocCharacterResponse:
    """Roll an ephemeral ad-hoc PC or NPC scratch card from a System Profile."""
    stats: dict[str, StatValue] = {}
    stat_rolls: dict[str, DiceRollResponse] = {}
    for field in profile.stat_schema:
        if field.roll_expression:
            roll = roll_expression(field.roll_expression, label=field.label, rng=rng)
            stat_rolls[field.key] = roll
            stats[field.key] = _clamp_stat(roll.total, field)
        elif field.default is not None:
            stats[field.key] = field.default

    hp_max = _extract_hp_max(stats)
    target_category = "pc_gen" if payload.kind == "pc" else "npc_gen"
    table_rolls: list[AdHocTableRollResponse] = []
    traits: list[str] = []
    for table in profile.roll_tables:
        if table.category == target_category:
            tr = evaluate_roll_table(table, rng=rng)
            table_rolls.append(tr)
            traits.append(tr.result)

    default_name = "Ad-Hoc PC" if payload.kind == "pc" else "Ad-Hoc NPC"
    resolved_name = (payload.name or "").strip() or default_name

    return AdHocCharacterResponse(
        scratch_id=uuid4().hex[:12],
        kind=payload.kind,
        name=resolved_name,
        system_profile_id=profile.id,
        stats=stats,
        hp_current=hp_max,
        hp_max=hp_max,
        traits=traits,
        statuses=[],
        stat_rolls=stat_rolls,
        table_rolls=table_rolls,
    )


def promote_adhoc_character(
    entities: EntityStore,
    campaign_slug: str,
    payload: AdHocPromoteRequest,
) -> AdHocPromoteResponse:
    """Persist an ephemeral ad-hoc scratch card as a Campaign PC or NPC."""
    if payload.kind == "pc":
        note_lines: list[str] = []
        if payload.traits:
            note_lines.append("Traits: " + "; ".join(payload.traits))
        if payload.notes.strip():
            note_lines.append(payload.notes.strip())

        pc = entities.create_pc(
            campaign_slug,
            PCWrite(
                name=payload.name,
                active=True,
                hp_current=payload.hp_current,
                hp_max=payload.hp_max,
                stats=payload.stats,
                statuses=payload.statuses,
                notes="\n\n".join(note_lines),
            ),
        )
        return AdHocPromoteResponse(
            kind="pc",
            slug=pc.slug,
            name=pc.name,
            pc=pc,
        )

    dm_lines: list[str] = []
    if payload.hp_max is not None or payload.hp_current is not None:
        hp_cur = payload.hp_current if payload.hp_current is not None else payload.hp_max
        hp_max = payload.hp_max if payload.hp_max is not None else payload.hp_current
        dm_lines.append(f"HP: {hp_cur}/{hp_max}")
    if payload.stats:
        stat_summary = ", ".join(f"{k}: {v}" for k, v in payload.stats.items())
        dm_lines.append(f"Stats: {stat_summary}")
    if payload.traits:
        dm_lines.append("Traits: " + "; ".join(payload.traits))
    if payload.statuses:
        dm_lines.append("Statuses: " + ", ".join(payload.statuses))
    if payload.notes.strip():
        dm_lines.append(payload.notes.strip())

    role = payload.role.strip() or (payload.traits[0] if payload.traits else "Ad-Hoc NPC")
    npc = entities.create_npc(
        campaign_slug,
        NPCWrite(
            name=payload.name,
            role=role,
            dm_only_notes="\n".join(dm_lines),
        ),
    )
    return AdHocPromoteResponse(
        kind="npc",
        slug=npc.slug,
        name=npc.name,
        npc=npc,
    )


def register_adhoc_routes(
    app: FastAPI,
    store: CampaignStore,
    entities: EntityStore,
    profiles: SystemProfileRegistry,
    dice_rng: DiceRng | None = None,
) -> None:
    @app.post(
        "/api/campaigns/{slug}/adhoc/character",
        response_model=AdHocCharacterResponse,
    )
    def roll_adhoc_character_route(
        slug: str, payload: AdHocCharacterRequest
    ) -> AdHocCharacterResponse:
        campaign = store.get(slug)
        profile = profiles.get(campaign.system_profile)
        return roll_adhoc_character(profile, payload, rng=dice_rng)

    @app.post(
        "/api/campaigns/{slug}/adhoc/table",
        response_model=AdHocTableRollResponse,
    )
    def roll_adhoc_table_route(slug: str, payload: AdHocTableRollRequest) -> AdHocTableRollResponse:
        campaign = store.get(slug)
        profile = profiles.get(campaign.system_profile)
        table = next((t for t in profile.roll_tables if t.id == payload.table_key), None)
        if table is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Roll table '{payload.table_key}' not found in profile '{profile.id}'.",
            )
        return evaluate_roll_table(table, rng=dice_rng)

    @app.post(
        "/api/campaigns/{slug}/adhoc/promote",
        response_model=AdHocPromoteResponse,
        status_code=status.HTTP_201_CREATED,
    )
    def promote_adhoc_character_route(
        slug: str, payload: AdHocPromoteRequest
    ) -> AdHocPromoteResponse:
        store.get(slug)
        return promote_adhoc_character(entities, slug, payload)
