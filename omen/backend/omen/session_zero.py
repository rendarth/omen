"""Session 0 AI synthesis: adventure hooks and starter content drafts.

DM-facing endpoints (ungated by Spoiler Gate per ADR-0002). Neither endpoint
persists anything to disk; they return editable drafts for the DM to review.
"""

from fastapi import FastAPI
from pydantic import ValidationError

from omen.campaigns import CampaignStore
from omen.entities import EntityStore
from omen.llm import LLMConfigStore, LLMMessage, LLMProvider, LLMProviderError
from omen.models import (
    CampaignDetail,
    NPCWrite,
    PlotThreadWrite,
    QuestWrite,
    SessionZeroHooksRequest,
    SessionZeroHooksResponse,
    StarterContentRequest,
    StarterContentResponse,
    SynthesisAgent,
    SystemProfile,
    ToneConfig,
)
from omen.synthesis_turn import (
    extract_json_object,
    format_editorial_system_prompt,
    resolve_synthesis_model,
)
from omen.system_profiles import (
    SystemProfileRegistry,
    resolve_effective_tone,
    resolve_synthesis_agent,
)


def _find_session_zero_tone(entities: EntityStore, campaign_slug: str) -> ToneConfig | None:
    for session in entities.list_session_details(campaign_slug):
        if session.session_number == 0:
            return session.tone_override
    return None


def _has_tone(tone: ToneConfig | None) -> bool:
    if tone is None:
        return False
    return bool([t for t in tone.tags if t.strip()] or tone.vibe_note.strip())


def _resolve_session_zero_tone(
    *,
    entities: EntityStore,
    campaign: CampaignDetail,
    profile: SystemProfile,
    request_tone: ToneConfig | None,
) -> str:
    session_zero_tone = _find_session_zero_tone(entities, campaign.slug)
    # Use Session 0's tone_override if present, else request tone_override, else Campaign default_tone
    chosen_session_tone = (
        session_zero_tone
        if _has_tone(session_zero_tone)
        else (request_tone if _has_tone(request_tone) else None)
    )
    return resolve_effective_tone(
        profile,
        campaign_tone=campaign.default_tone,
        session_tone=chosen_session_tone,
    )


def _build_hooks_messages(
    *,
    campaign: CampaignDetail,
    profile: SystemProfile,
    effective_tone: str,
    agent: SynthesisAgent | None,
    prompt: str,
) -> list[LLMMessage]:
    system_prompt = format_editorial_system_prompt(
        campaign=campaign,
        profile=profile,
        effective_tone=effective_tone,
        agent=agent,
        guidance=(
            "Draft compelling Session 0 adventure hooks, rumors, and opening situations "
            "as clear, structured Markdown prose for the DM."
        ),
    )
    user_parts = [
        f"Campaign: {campaign.name}",
        f"Campaign Description: {campaign.description or '(none)'}",
    ]
    if prompt.strip():
        user_parts.append(f"DM Prompt:\n{prompt.strip()}")
    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": "\n\n".join(user_parts)},
    ]


def run_session_zero_hooks(
    *,
    store: CampaignStore,
    entities: EntityStore,
    profiles: SystemProfileRegistry,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
    campaign_slug: str,
    request: SessionZeroHooksRequest,
) -> SessionZeroHooksResponse:
    campaign = store.get(campaign_slug)
    profile = profiles.get(campaign.system_profile)
    agent = resolve_synthesis_agent(
        profile,
        "hook_synthesis",
        agent_override=request.agent_id,
        campaign_defaults=campaign.synthesis_agents,
    )
    effective_tone = _resolve_session_zero_tone(
        entities=entities,
        campaign=campaign,
        profile=profile,
        request_tone=request.tone_override,
    )
    messages = _build_hooks_messages(
        campaign=campaign,
        profile=profile,
        effective_tone=effective_tone,
        agent=agent,
        prompt=request.prompt,
    )
    model_to_use, api_base = resolve_synthesis_model(
        llm_config,
        campaign.system_profile,
        agent=agent,
    )
    content = llm.complete(model_to_use, messages, api_base=api_base)
    return SessionZeroHooksResponse(
        content=content,
        model=model_to_use,
        agent_id=agent.id if agent else "",
    )


def _build_starter_content_messages(
    *,
    campaign: CampaignDetail,
    profile: SystemProfile,
    effective_tone: str,
    agent: SynthesisAgent | None,
    request: StarterContentRequest,
) -> list[LLMMessage]:
    requested_sections: list[str] = []
    if request.include_npcs:
        requested_sections.append(
            '"npcs": [{"name": "...", "role": "...", "public_knowledge": "...", "dm_only_notes": "..."}]'
        )
    if request.include_quests:
        requested_sections.append(
            '"quests": [{"title": "...", "quest_giver": "...", "objective": "...", "stakes_rewards": "...", "dm_only_notes": "..."}]'
        )
    if request.include_plot_threads:
        requested_sections.append(
            '"plot_threads": [{"title": "...", "what_happened": "...", "active_tensions": "...", "what_might_happen": "...", "dm_only_notes": "..."}]'
        )

    schema_hint = "{" + ", ".join(requested_sections) + "}"
    system_prompt = format_editorial_system_prompt(
        campaign=campaign,
        profile=profile,
        effective_tone=effective_tone,
        agent=agent,
        guidance=(
            "Return ONLY a single valid JSON object (no surrounding prose) matching this shape: "
            f"{schema_hint}"
        ),
    )
    user_parts = [
        f"Generate Session 0 starter content drafts for '{campaign.name}'.",
        f"Campaign Description: {campaign.description or '(none)'}",
    ]
    if request.prompt.strip():
        user_parts.append(f"DM Prompt:\n{request.prompt.strip()}")
    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": "\n\n".join(user_parts)},
    ]


def run_session_zero_starter_content(
    *,
    store: CampaignStore,
    entities: EntityStore,
    profiles: SystemProfileRegistry,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
    campaign_slug: str,
    request: StarterContentRequest,
) -> StarterContentResponse:
    campaign = store.get(campaign_slug)
    profile = profiles.get(campaign.system_profile)
    agent = resolve_synthesis_agent(
        profile,
        "hook_synthesis",
        agent_override=request.agent_id,
        campaign_defaults=campaign.synthesis_agents,
    )
    effective_tone = _resolve_session_zero_tone(
        entities=entities,
        campaign=campaign,
        profile=profile,
        request_tone=request.tone_override,
    )
    messages = _build_starter_content_messages(
        campaign=campaign,
        profile=profile,
        effective_tone=effective_tone,
        agent=agent,
        request=request,
    )
    model_to_use, api_base = resolve_synthesis_model(
        llm_config,
        campaign.system_profile,
        agent=agent,
    )
    raw = llm.complete(model_to_use, messages, api_base=api_base)
    data = extract_json_object(raw, context="Starter content LLM")

    raw_npcs = data.get("npcs")
    raw_quests = data.get("quests")
    raw_threads = data.get("plot_threads")
    try:
        npcs = (
            [NPCWrite.model_validate(item) for item in raw_npcs]
            if request.include_npcs and isinstance(raw_npcs, list)
            else []
        )
        quests = (
            [QuestWrite.model_validate(item) for item in raw_quests]
            if request.include_quests and isinstance(raw_quests, list)
            else []
        )
        plot_threads = (
            [PlotThreadWrite.model_validate(item) for item in raw_threads]
            if request.include_plot_threads and isinstance(raw_threads, list)
            else []
        )
    except ValidationError as exc:
        raise LLMProviderError(
            f"LLM returned starter content failing schema validation: {exc.errors()}"
        ) from exc

    return StarterContentResponse(
        npcs=npcs,
        quests=quests,
        plot_threads=plot_threads,
        model=model_to_use,
        agent_id=agent.id if agent else "",
    )


def register_session_zero_routes(
    app: FastAPI,
    *,
    store: CampaignStore,
    entities: EntityStore,
    profiles: SystemProfileRegistry,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
) -> None:
    @app.post(
        "/api/campaigns/{slug}/session-zero/hooks",
        response_model=SessionZeroHooksResponse,
    )
    def synthesize_session_zero_hooks(
        slug: str,
        payload: SessionZeroHooksRequest,
    ) -> SessionZeroHooksResponse:
        return run_session_zero_hooks(
            store=store,
            entities=entities,
            profiles=profiles,
            llm_config=llm_config,
            llm=llm,
            campaign_slug=slug,
            request=payload,
        )

    @app.post(
        "/api/campaigns/{slug}/session-zero/starter-content",
        response_model=StarterContentResponse,
    )
    def synthesize_session_zero_starter_content(
        slug: str,
        payload: StarterContentRequest,
    ) -> StarterContentResponse:
        return run_session_zero_starter_content(
            store=store,
            entities=entities,
            profiles=profiles,
            llm_config=llm_config,
            llm=llm,
            campaign_slug=slug,
            request=payload,
        )
