"""Deterministic NPC social difficulty computation from System Profile rules (ADR-0003)."""

from fastapi import FastAPI

from omen.campaigns import CampaignStore
from omen.models import (
    NPCDifficultyPreviewRequest,
    NPCDifficultyPreviewResponse,
    NPCWrite,
    SocialDifficultyRule,
    SystemProfile,
)
from omen.system_profiles import SystemProfileRegistry

_DISPOSITION_ALIASES: dict[str, str] = {
    "cooperative": "friendly",
    "helpful": "friendly",
    "warm": "friendly",
    "guarded": "neutral",
    "indifferent": "neutral",
    "wary": "neutral",
    "unfriendly": "hostile",
    "adversarial": "hostile",
}

_RESISTANCE_ALIASES: dict[str, str] = {
    "pushover": "low",
    "yielding": "low",
    "easy": "low",
    "medium": "moderate",
    "stubborn": "high",
    "unyielding": "high",
    "hard": "high",
}

_FALLBACK_DISPOSITION_MOD: dict[str, int] = {
    "friendly": -2,
    "neutral": 0,
    "hostile": 2,
}

_FALLBACK_RESISTANCE_MOD: dict[str, int] = {
    "low": -2,
    "moderate": 0,
    "high": 2,
}

_FALLBACK_DISPOSITION_POSTURE: dict[str, str] = {
    "friendly": "Warm, cooperative, and inclined to give the party the benefit of the doubt.",
    "neutral": "Cautious, pragmatic, and weighing self-interest before committing.",
    "hostile": "Suspicious, adversarial, and quick to reject or leverage demands.",
}

_FALLBACK_RESISTANCE_POSTURE: dict[str, str] = {
    "low": "Easily swayed by reasonable arguments, flattery, or modest incentives.",
    "moderate": "Requires concrete leverage, credible proof, or a fair exchange to budge.",
    "high": "Deeply entrenched; yields only to overwhelming leverage or exceptional persuasion.",
}


def _find_matching_rule(
    rules: list[SocialDifficultyRule],
    disposition: str,
    resistance: str,
) -> SocialDifficultyRule | None:
    disp = disposition.strip().lower()
    res = resistance.strip().lower()
    for rule in rules:
        if rule.disposition.strip().lower() == disp and rule.resistance.strip().lower() == res:
            return rule

    canonical_disp = _DISPOSITION_ALIASES.get(disp, disp)
    canonical_res = _RESISTANCE_ALIASES.get(res, res)
    for rule in rules:
        r_disp = _DISPOSITION_ALIASES.get(
            rule.disposition.strip().lower(), rule.disposition.strip().lower()
        )
        r_res = _RESISTANCE_ALIASES.get(
            rule.resistance.strip().lower(), rule.resistance.strip().lower()
        )
        if r_disp == canonical_disp and r_res == canonical_res:
            return rule
    return None


def compute_npc_difficulty(
    profile: SystemProfile,
    disposition: str,
    resistance: str,
    overrides: dict[str, int] | None = None,
) -> NPCDifficultyPreviewResponse:
    """Compute mechanical social stats/DCs and roleplay posture from a System Profile."""
    disp = disposition.strip().lower()
    res = resistance.strip().lower()
    rule = _find_matching_rule(profile.social_difficulty, disp, res)

    if rule is not None:
        computed_stats = dict(rule.stat_modifiers)
        if not computed_stats and rule.dc is not None:
            computed_stats = {"social_dc": rule.dc}
        dc = rule.dc
        posture = rule.roleplay_posture.strip()
    else:
        canonical_disp = _DISPOSITION_ALIASES.get(disp, disp)
        canonical_res = _RESISTANCE_ALIASES.get(res, res)
        dc = max(
            2,
            12
            + _FALLBACK_DISPOSITION_MOD.get(canonical_disp, 0)
            + _FALLBACK_RESISTANCE_MOD.get(canonical_res, 0),
        )
        computed_stats = {"social_dc": dc}
        d_posture = _FALLBACK_DISPOSITION_POSTURE.get(
            canonical_disp, _FALLBACK_DISPOSITION_POSTURE["neutral"]
        )
        r_posture = _FALLBACK_RESISTANCE_POSTURE.get(
            canonical_res, _FALLBACK_RESISTANCE_POSTURE["moderate"]
        )
        posture = f"{d_posture} {r_posture}"

    merged_stats = dict(computed_stats)
    if overrides:
        for key, value in overrides.items():
            cleaned_key = key.strip()
            if cleaned_key:
                merged_stats[cleaned_key] = int(value)

    return NPCDifficultyPreviewResponse(
        disposition=disp,
        resistance=res,
        dc=dc,
        social_stats=merged_stats,
        roleplay_posture=posture,
    )


def apply_npc_difficulty(payload: NPCWrite, profile: SystemProfile) -> NPCWrite:
    """Auto-populate social_stats and roleplay_posture when difficulty tuning is set.

    Manual DM overrides in ``payload.social_stats`` and custom ``payload.roleplay_posture``
    are always preserved.
    """
    if not payload.disposition or not payload.resistance:
        return payload

    computed = compute_npc_difficulty(
        profile=profile,
        disposition=payload.disposition,
        resistance=payload.resistance,
        overrides=payload.social_stats,
    )
    return payload.model_copy(
        update={
            "disposition": computed.disposition,
            "resistance": computed.resistance,
            "social_stats": computed.social_stats,
            "roleplay_posture": payload.roleplay_posture.strip() or computed.roleplay_posture,
        }
    )


def register_npc_difficulty_routes(
    app: FastAPI,
    *,
    store: CampaignStore,
    profiles: SystemProfileRegistry,
) -> None:
    @app.post(
        "/api/campaigns/{slug}/npcs/difficulty-preview",
        response_model=NPCDifficultyPreviewResponse,
    )
    def preview_npc_difficulty(
        slug: str, payload: NPCDifficultyPreviewRequest
    ) -> NPCDifficultyPreviewResponse:
        profile = profiles.get(store.get(slug).system_profile)
        return compute_npc_difficulty(
            profile=profile,
            disposition=payload.disposition,
            resistance=payload.resistance,
            overrides=payload.social_stats,
        )
