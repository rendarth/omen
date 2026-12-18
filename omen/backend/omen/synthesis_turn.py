"""Run one synthesis turn: gather campaign/profile/entity context and invoke the LLM.

The route owns HTTP only. This module owns synthesis orchestration, mirroring
``npc_turn.py``: it loads the campaign, profile, and target entity, builds the
synthesis prompt, resolves the effective synthesis model, and returns a
``SynthesisResponse``.
"""

from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING

from omen.campaigns import CampaignStore
from omen.entities import EntityStore
from omen.llm import LLMConfigStore, LLMMessage, LLMProvider, LLMProviderError, is_local_model
from omen.models import (
    CampaignDetail,
    SynthesisAgent,
    SynthesisRequest,
    SynthesisResponse,
    SystemProfile,
)
from omen.off_script import detect_off_script
from omen.synthesis_prompts import (
    build_plot_thread_synthesis_messages,
    build_session_synthesis_messages,
)
from omen.system_profiles import (
    SystemProfileRegistry,
    resolve_effective_tone,
    resolve_synthesis_agent,
)

if TYPE_CHECKING:
    from omen.adventure_rail import AdventureRailDetail

_JSON_FENCE_RE = re.compile(r"```(?:json)?\s*\n?(.*?)```", re.DOTALL | re.IGNORECASE)


def resolve_synthesis_model(
    llm_config: LLMConfigStore,
    system_profile: str,
    *,
    agent: SynthesisAgent | None = None,
    model_override: str | None = None,
) -> tuple[str, str | None]:
    """Resolve the effective synthesis model and optional local api_base."""
    effective = llm_config.resolve(system_profile)
    model_to_use = (
        model_override or (agent.model_override if agent else None) or effective.synthesis
    )
    api_base = effective.api_base if is_local_model(model_to_use) else None
    return model_to_use, api_base


def format_editorial_system_prompt(
    *,
    campaign: CampaignDetail,
    profile: SystemProfile,
    effective_tone: str,
    agent: SynthesisAgent | None,
    guidance: str,
) -> str:
    """Build the shared editorial system prompt preamble for DM synthesis."""
    parts = [
        f"You are an editorial tabletop RPG assistant for the DM of '{campaign.name}'.",
        f"System Profile: {profile.name} (Tone: {effective_tone}).",
    ]
    if agent is not None:
        parts.append(f"Synthesis Agent: {agent.name}. {agent.prompt_style}")
    parts.append(guidance)
    return " ".join(parts)


def extract_json_object(raw: str, *, context: str = "LLM") -> dict[str, object]:
    """Extract a JSON object from raw or markdown-fenced LLM output."""
    text = raw.strip()
    fenced = _JSON_FENCE_RE.search(text)
    if fenced:
        text = fenced.group(1).strip()
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as exc:
        raise LLMProviderError(f"{context} returned invalid JSON: {exc.msg}") from exc
    if not isinstance(parsed, dict):
        raise LLMProviderError(f"{context} response must be a JSON object.")
    return parsed


def _complete_synthesis(
    *,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
    system_profile: str,
    target: str,
    messages: list[LLMMessage],
    agent: SynthesisAgent | None = None,
    model_override: str | None = None,
) -> SynthesisResponse:
    model_to_use, synth_api_base = resolve_synthesis_model(
        llm_config,
        system_profile,
        agent=agent,
        model_override=model_override,
    )
    content = llm.complete(
        model_to_use,
        messages,
        api_base=synth_api_base,
    )
    return SynthesisResponse(
        target=target,
        model=model_to_use,
        content=content,
        agent_id=agent.id if agent else None,
    )


def run_session_synthesis(
    *,
    store: CampaignStore,
    entities: EntityStore,
    profiles: SystemProfileRegistry,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
    sourcebook_chunks: list[dict[str, object]],
    adventure_rail: AdventureRailDetail | None,
    campaign_slug: str,
    session_slug: str,
    request: SynthesisRequest,
) -> SynthesisResponse:
    campaign = store.get(campaign_slug)
    profile = profiles.get(campaign.system_profile)
    session = entities.get_session(campaign_slug, session_slug)
    agent = resolve_synthesis_agent(
        profile,
        "session_synthesis",
        agent_override=request.agent_id,
        campaign_defaults=campaign.synthesis_agents,
    )
    effective_tone = resolve_effective_tone(
        profile,
        campaign_tone=campaign.default_tone,
        session_tone=request.tone_override or session.tone_override,
    )
    messages = build_session_synthesis_messages(
        campaign=campaign,
        profile=profile,
        session=session,
        target=request.target,
        instructions=request.instructions,
        agent=agent,
        effective_tone=effective_tone,
        sourcebook_chunks=sourcebook_chunks,
        adventure_rail=adventure_rail,
    )
    response = _complete_synthesis(
        llm_config=llm_config,
        llm=llm,
        system_profile=campaign.system_profile,
        target=request.target,
        messages=messages,
        agent=agent,
        model_override=request.model,
    )
    response.off_script_detection = detect_off_script(session, adventure_rail)
    return response


def run_plot_thread_synthesis(
    *,
    store: CampaignStore,
    entities: EntityStore,
    profiles: SystemProfileRegistry,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
    campaign_slug: str,
    thread_slug: str,
    request: SynthesisRequest,
) -> SynthesisResponse:
    campaign = store.get(campaign_slug)
    profile = profiles.get(campaign.system_profile)
    thread = entities.get_plot_thread(campaign_slug, thread_slug)
    agent = resolve_synthesis_agent(
        profile,
        "quest_thread_builder",
        agent_override=request.agent_id,
        campaign_defaults=campaign.synthesis_agents,
    )
    effective_tone = resolve_effective_tone(
        profile,
        campaign_tone=campaign.default_tone,
        session_tone=request.tone_override,
    )
    messages = build_plot_thread_synthesis_messages(
        campaign=campaign,
        profile=profile,
        thread=thread,
        target=request.target,
        instructions=request.instructions,
        agent=agent,
        effective_tone=effective_tone,
    )
    return _complete_synthesis(
        llm_config=llm_config,
        llm=llm,
        system_profile=campaign.system_profile,
        target=request.target,
        messages=messages,
        agent=agent,
        model_override=request.model,
    )
