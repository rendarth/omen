"""FastAPI routes for dice rolling and optional Session play-log appending."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, status

from .dice import (
    DiceAppendRequest,
    DiceNotationError,
    DiceRng,
    DiceRollRequest,
    DiceRollResponse,
    format_roll_markdown,
    roll_expression,
)
from .entities import EntityStore


def build_dice_router(
    *,
    entities: EntityStore,
    dice_rng: DiceRng | None = None,
) -> APIRouter:
    """Create the dice rolling API router."""
    router = APIRouter(prefix="/api/dice", tags=["dice"])

    @router.post("/roll", response_model=DiceRollResponse)
    def roll_dice(payload: DiceRollRequest) -> DiceRollResponse:
        if payload.append_to_session and (not payload.campaign_id or not payload.session_id):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="campaign_id and session_id are required when append_to_session is true.",
            )
        try:
            result = roll_expression(payload.expression, label=payload.label, rng=dice_rng)
        except DiceNotationError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc

        if payload.append_to_session and payload.campaign_id and payload.session_id:
            entities.append_session_play_log(
                payload.campaign_id,
                payload.session_id,
                format_roll_markdown(result),
            )
            result = result.model_copy(update={"appended_to_session": True})

        return result

    @router.post("/append", response_model=DiceRollResponse)
    def append_dice_roll(payload: DiceAppendRequest) -> DiceRollResponse:
        entities.append_session_play_log(
            payload.campaign_id,
            payload.session_id,
            format_roll_markdown(payload.roll),
        )
        return payload.roll.model_copy(update={"appended_to_session": True})

    return router
