"""FastAPI routes for Encounter Generator & Combatant Tracker (US 24-30)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, status

from omen.bestiary import BestiaryStore
from omen.campaigns import CampaignNotFoundError, CampaignStore
from omen.dice import DiceRng
from omen.encounters import (
    EncounterDetail,
    EncounterGenerateRequest,
    EncounterGenerateResponse,
    EncounterNotFoundError,
    EncounterStore,
    EncounterSummary,
    EncounterWrite,
)
from omen.entities import EntityStore
from omen.llm import LLMConfigStore, LLMProvider, LLMProviderError
from omen.sourcebooks import SourcebookStore
from omen.system_profiles import SystemProfileNotFoundError, SystemProfileRegistry


def build_encounter_router(
    *,
    store: CampaignStore,
    entities: EntityStore,
    profiles: SystemProfileRegistry,
    sourcebooks: SourcebookStore,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
    dice_rng: DiceRng | None = None,
) -> APIRouter:
    router = APIRouter()
    bestiary = BestiaryStore(store, profiles)
    encounters = EncounterStore(store, entities, profiles, bestiary)

    @router.post(
        "/api/campaigns/{slug}/encounters/generate",
        response_model=EncounterGenerateResponse,
    )
    def generate_encounter(
        slug: str,
        payload: EncounterGenerateRequest,
    ) -> EncounterGenerateResponse:
        try:
            return encounters.generate_encounter(
                slug,
                payload,
                rng=dice_rng,
                sourcebooks=sourcebooks,
                llm_config=llm_config,
                llm=llm,
            )
        except (CampaignNotFoundError, SystemProfileNotFoundError) as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
        except LLMProviderError as exc:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    @router.get(
        "/api/campaigns/{slug}/encounters",
        response_model=list[EncounterSummary],
    )
    def list_encounters(
        slug: str,
        session_slug: str | None = Query(default=None),
    ) -> list[EncounterSummary]:
        try:
            return encounters.list_encounters(slug, session_slug=session_slug)
        except CampaignNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    @router.post(
        "/api/campaigns/{slug}/encounters",
        response_model=EncounterDetail,
        status_code=status.HTTP_201_CREATED,
    )
    def create_encounter(slug: str, payload: EncounterWrite) -> EncounterDetail:
        try:
            return encounters.create_encounter(slug, payload)
        except CampaignNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    @router.get(
        "/api/campaigns/{slug}/encounters/{encounter_slug}",
        response_model=EncounterDetail,
    )
    def get_encounter(slug: str, encounter_slug: str) -> EncounterDetail:
        try:
            return encounters.get_encounter(slug, encounter_slug)
        except (CampaignNotFoundError, EncounterNotFoundError) as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    @router.put(
        "/api/campaigns/{slug}/encounters/{encounter_slug}",
        response_model=EncounterDetail,
    )
    def update_encounter(
        slug: str,
        encounter_slug: str,
        payload: EncounterWrite,
    ) -> EncounterDetail:
        try:
            return encounters.update_encounter(slug, encounter_slug, payload)
        except (CampaignNotFoundError, EncounterNotFoundError) as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    @router.delete(
        "/api/campaigns/{slug}/encounters/{encounter_slug}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def delete_encounter(slug: str, encounter_slug: str) -> None:
        try:
            encounters.delete_encounter(slug, encounter_slug)
        except (CampaignNotFoundError, EncounterNotFoundError) as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    return router
