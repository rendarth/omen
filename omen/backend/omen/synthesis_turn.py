"""Run one synthesis turn: gather campaign/profile/entity context and invoke the LLM.

The route owns HTTP only. This module owns synthesis orchestration, mirroring
``npc_turn.py``: it loads the campaign, profile, and target entity, builds the
synthesis prompt, resolves the effective synthesis model, and returns a
``SynthesisResponse``.
"""

from omen.campaigns import CampaignStore
from omen.entities import EntityStore
from omen.llm import LLMConfigStore, LLMMessage, LLMProvider, is_local_model
from omen.models import SynthesisRequest, SynthesisResponse
from omen.synthesis_prompts import (
    build_plot_thread_synthesis_messages,
    build_session_synthesis_messages,
)
from omen.system_profiles import SystemProfileRegistry


def _complete_synthesis(
    *,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
    system_profile: str,
    target: str,
    messages: list[LLMMessage],
) -> SynthesisResponse:
    effective = llm_config.resolve(system_profile)
    synth_api_base = effective.api_base if is_local_model(effective.synthesis) else None
    content = llm.complete(
        effective.synthesis,
        messages,
        api_base=synth_api_base,
    )
    return SynthesisResponse(
        target=target,
        model=effective.synthesis,
        content=content,
    )


def run_session_synthesis(
    *,
    store: CampaignStore,
    entities: EntityStore,
    profiles: SystemProfileRegistry,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
    campaign_slug: str,
    session_slug: str,
    request: SynthesisRequest,
) -> SynthesisResponse:
    campaign = store.get(campaign_slug)
    profile = profiles.get(campaign.system_profile)
    session = entities.get_session(campaign_slug, session_slug)
    messages = build_session_synthesis_messages(
        campaign=campaign,
        profile=profile,
        session=session,
        target=request.target,
        instructions=request.instructions,
    )
    return _complete_synthesis(
        llm_config=llm_config,
        llm=llm,
        system_profile=campaign.system_profile,
        target=request.target,
        messages=messages,
    )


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
    messages = build_plot_thread_synthesis_messages(
        campaign=campaign,
        profile=profile,
        thread=thread,
        target=request.target,
        instructions=request.instructions,
    )
    return _complete_synthesis(
        llm_config=llm_config,
        llm=llm,
        system_profile=campaign.system_profile,
        target=request.target,
        messages=messages,
    )
