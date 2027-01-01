"""AI Quest & Plot Thread Builder orchestration.

DM-facing (ungated by Spoiler Gate, per ADR-0002). Loads campaign, system profile,
optional existing Quest or Plot Thread, and selected Session notes, then asks the
LLM to return a structured JSON draft parsed into ``QuestWrite`` or
``PlotThreadWrite`` without persisting anything to disk.
"""

from pydantic import ValidationError

from omen.campaigns import CampaignStore
from omen.entities import EntityStore
from omen.llm import LLMConfigStore, LLMMessage, LLMProvider, LLMProviderError
from omen.models import (
    CampaignDetail,
    PlotThreadDetail,
    PlotThreadWrite,
    QuestDetail,
    QuestThreadBuilderRequest,
    QuestThreadBuilderResponse,
    QuestWrite,
    SessionDetail,
    SynthesisAgent,
    SystemProfile,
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

_QUEST_SCHEMA_HINT = (
    'Return ONLY a valid JSON object with keys: "title" (string, required), '
    '"status" (string, e.g. "active"), "visibility" ("public" or "dm-only"), '
    '"objective" (string), "quest_giver" (string), "stakes_rewards" (string), '
    '"dm_only_notes" (string).'
)

_PLOT_THREAD_SCHEMA_HINT = (
    'Return ONLY a valid JSON object with keys: "title" (string, required), '
    '"status" (string, e.g. "active"), "visibility" ("public" or "dm-only"), '
    '"what_happened" (string), "active_tensions" (string), '
    '"what_might_happen" (string), "dm_only_notes" (string).'
)


def _format_sessions_context(sessions: list[SessionDetail]) -> str:
    if not sessions:
        return ""
    blocks: list[str] = []
    for session in sessions:
        parts = [f"### Session: {session.title} (slug: {session.slug})"]
        if session.prep:
            parts.append(f"Prep:\n{session.prep}")
        if session.play_log:
            parts.append(f"Play Log:\n{session.play_log}")
        if session.recap:
            parts.append(f"Recap:\n{session.recap}")
        if session.dm_only_notes:
            parts.append(f"DM-Only Notes:\n{session.dm_only_notes}")
        blocks.append("\n".join(parts))
    return "Selected Session Notes:\n" + "\n\n".join(blocks)


def _format_existing_entity(
    existing: QuestDetail | PlotThreadDetail | None,
) -> str:
    if existing is None:
        return ""
    if isinstance(existing, QuestDetail):
        return (
            f"Existing Quest to Update (slug: {existing.slug}):\n"
            f"Title: {existing.title}\n"
            f"Status: {existing.status}\n"
            f"Visibility: {existing.visibility}\n"
            f"Quest Giver: {existing.quest_giver}\n"
            f"Objective:\n{existing.objective or '(none)'}\n"
            f"Stakes & Rewards:\n{existing.stakes_rewards or '(none)'}\n"
            f"DM-Only Notes:\n{existing.dm_only_notes or '(none)'}"
        )
    return (
        f"Existing Plot Thread to Update (slug: {existing.slug}):\n"
        f"Title: {existing.title}\n"
        f"Status: {existing.status}\n"
        f"Visibility: {existing.visibility}\n"
        f"What Happened:\n{existing.what_happened or '(none)'}\n"
        f"Active Tensions:\n{existing.active_tensions or '(none)'}\n"
        f"What Might Happen:\n{existing.what_might_happen or '(none)'}\n"
        f"DM-Only Notes:\n{existing.dm_only_notes or '(none)'}"
    )


def _build_messages(
    *,
    campaign: CampaignDetail,
    profile: SystemProfile,
    agent: SynthesisAgent | None,
    effective_tone: str,
    entity_kind: str,
    existing: QuestDetail | PlotThreadDetail | None,
    sessions: list[SessionDetail],
    milestone_goal: str,
) -> list[LLMMessage]:
    schema_hint = _QUEST_SCHEMA_HINT if entity_kind == "quest" else _PLOT_THREAD_SCHEMA_HINT
    system_prompt = format_editorial_system_prompt(
        campaign=campaign,
        profile=profile,
        effective_tone=effective_tone,
        agent=agent,
        guidance=schema_hint,
    )

    action = "Update the existing" if existing is not None else "Draft a new"
    kind_label = "Quest" if entity_kind == "quest" else "Plot Thread"
    user_parts = [
        f"{action} {kind_label} for campaign '{campaign.name}'.",
        f"Campaign Description: {campaign.description or '(none)'}",
    ]
    existing_block = _format_existing_entity(existing)
    if existing_block:
        user_parts.append(existing_block)
    sessions_block = _format_sessions_context(sessions)
    if sessions_block:
        user_parts.append(sessions_block)
    if milestone_goal.strip():
        user_parts.append(f"Milestone Goal / DM Instructions:\n{milestone_goal.strip()}")

    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": "\n\n".join(user_parts)},
    ]


def run_quest_thread_builder(
    *,
    store: CampaignStore,
    entities: EntityStore,
    profiles: SystemProfileRegistry,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
    campaign_slug: str,
    request: QuestThreadBuilderRequest,
) -> QuestThreadBuilderResponse:
    """Draft a Quest or Plot Thread via the LLM without persisting to disk."""
    campaign = store.get(campaign_slug)
    profile = profiles.get(campaign.system_profile)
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

    existing: QuestDetail | PlotThreadDetail | None = None
    if request.entity_slug is not None:
        if request.entity_kind == "quest":
            existing = entities.get_quest(campaign_slug, request.entity_slug)
        else:
            existing = entities.get_plot_thread(campaign_slug, request.entity_slug)

    sessions = [
        entities.get_session(campaign_slug, session_slug) for session_slug in request.session_slugs
    ]

    messages = _build_messages(
        campaign=campaign,
        profile=profile,
        agent=agent,
        effective_tone=effective_tone,
        entity_kind=request.entity_kind,
        existing=existing,
        sessions=sessions,
        milestone_goal=request.milestone_goal,
    )

    model_to_use, synth_api_base = resolve_synthesis_model(
        llm_config,
        campaign.system_profile,
        agent=agent,
    )
    raw_response = llm.complete(
        model_to_use,
        messages,
        api_base=synth_api_base,
    )

    parsed = extract_json_object(raw_response, context="Builder LLM")
    resolved_agent_id = agent.id if agent else ""
    try:
        if request.entity_kind == "quest":
            quest_draft = QuestWrite.model_validate(parsed)
            return QuestThreadBuilderResponse(
                entity_kind="quest",
                quest_draft=quest_draft,
                plot_thread_draft=None,
                model=model_to_use,
                agent_id=resolved_agent_id,
            )
        plot_thread_draft = PlotThreadWrite.model_validate(parsed)
        return QuestThreadBuilderResponse(
            entity_kind="plot_thread",
            quest_draft=None,
            plot_thread_draft=plot_thread_draft,
            model=model_to_use,
            agent_id=resolved_agent_id,
        )
    except ValidationError as exc:
        raise LLMProviderError(f"Builder LLM response failed validation: {exc}") from exc
