"""Generate a draft next Session from a previous Session and active Plot Threads.

The route owns HTTP only. This module owns the session-generation orchestration:
loading the campaign, system profile, previous session, and plot threads,
building the synthesis prompt, calling the LLM provider, and persisting the
new draft Session.
"""

from omen.adventure_rail import AdventureRailDetail, AdventureRailStore, AdventureRailWrite
from omen.campaigns import CampaignStore
from omen.entities import EntityStore
from omen.llm import LLMConfigStore, LLMProvider, is_local_model
from omen.models import (
    GenerateNextSessionRequest,
    PlotThreadWrite,
    QuestWrite,
    SessionDetail,
    SessionWrite,
)
from omen.off_script import OffScriptDetection, detect_off_script
from omen.synthesis_prompts import build_next_session_messages
from omen.system_profiles import (
    SystemProfileRegistry,
    resolve_effective_tone,
    resolve_synthesis_agent,
)


def generate_next_session(
    *,
    store: CampaignStore,
    entities: EntityStore,
    profiles: SystemProfileRegistry,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
    sourcebook_chunks: list[dict[str, object]],
    adventure_rail: AdventureRailDetail | None,
    adventure_rail_store: AdventureRailStore | None = None,
    campaign_slug: str,
    request: GenerateNextSessionRequest,
) -> SessionDetail:
    """Orchestrate generating and persisting a draft next Session."""
    campaign = store.get(campaign_slug)
    profile = profiles.get(campaign.system_profile)
    previous = entities.get_session(campaign_slug, request.previous_session_slug)
    agent = resolve_synthesis_agent(
        profile,
        "session_synthesis",
        agent_override=request.agent_id,
        campaign_defaults=campaign.synthesis_agents,
    )
    effective_tone = resolve_effective_tone(
        profile,
        campaign_tone=campaign.default_tone,
        session_tone=request.tone_override,
    )

    detection = detect_off_script(previous, adventure_rail)
    if request.tangent_mode == "confirm_tangent":
        if (
            adventure_rail is not None
            and adventure_rail_store is not None
            and adventure_rail.rail_state == "on-rail"
        ):
            adventure_rail = adventure_rail_store.update(
                campaign_slug,
                AdventureRailWrite(
                    title=adventure_rail.title,
                    rail_state="tangent",
                    beats=adventure_rail.beats,
                    section_references=adventure_rail.section_references,
                ),
            )
    elif request.tangent_mode == "override_on_rail" and detection is not None:
        detection = OffScriptDetection(
            off_script=False,
            reason="DM overrode off-script detection to stay on-rail.",
            diverged_beats=[],
        )

    threads = entities.list_plot_threads(campaign_slug)
    messages = build_next_session_messages(
        campaign=campaign,
        profile=profile,
        previous=previous,
        threads=threads,
        instructions=request.instructions,
        agent=agent,
        effective_tone=effective_tone,
        sourcebook_chunks=sourcebook_chunks,
        adventure_rail=adventure_rail,
        tangent_mode=request.tangent_mode,
    )

    effective = llm_config.resolve(campaign.system_profile)
    model_to_use = request.model or (agent.model_override if agent else None) or effective.synthesis
    synth_api_base = effective.api_base if is_local_model(model_to_use) else None
    content = llm.complete(
        model_to_use,
        messages,
        api_base=synth_api_base,
    )

    existing = entities.list_session_details(campaign_slug)
    next_number = max((s.session_number or 0) for s in existing) + 1 if existing else 1
    title = f"Session {next_number}"
    created = entities.create_session(
        campaign_slug,
        SessionWrite(
            title=title,
            session_number=next_number,
            visibility="public",
            prep=content,
        ),
    )
    created.off_script_detection = detection

    is_tangent = request.tangent_mode == "confirm_tangent" or (
        adventure_rail is not None
        and adventure_rail.rail_state == "tangent"
        and request.tangent_mode != "override_on_rail"
    )
    if is_tangent:
        _sync_tangent_entities(entities, campaign_slug, previous, created)

    return created


def _sync_tangent_entities(
    entities: EntityStore,
    campaign_slug: str,
    previous: SessionDetail,
    created: SessionDetail,
) -> None:
    """Create or update a tangent Plot Thread and Quest for continued off-script play."""
    snippet = (previous.recap or previous.play_log or previous.title).strip()
    note_line = f"- {previous.title} -> {created.title}: {snippet}"

    existing_threads = [
        t for t in entities.list_plot_threads(campaign_slug) if t.title.startswith("Tangent:")
    ]
    if existing_threads:
        detail = entities.get_plot_thread(campaign_slug, existing_threads[0].slug)
        updated_happened = (
            f"{detail.what_happened}\n{note_line}".strip() if detail.what_happened else note_line
        )
        entities.update_plot_thread(
            campaign_slug,
            detail.slug,
            PlotThreadWrite(
                title=detail.title,
                status="active",
                visibility=detail.visibility,
                what_happened=updated_happened,
                active_tensions=detail.active_tensions,
                what_might_happen=detail.what_might_happen,
                dm_only_notes=detail.dm_only_notes,
            ),
        )
    else:
        entities.create_plot_thread(
            campaign_slug,
            PlotThreadWrite(
                title="Tangent: Off-Script Storyline",
                status="active",
                visibility="dm-only",
                what_happened=note_line,
                active_tensions="Party diverged from the active Adventure Rail.",
            ),
        )

    existing_quests = [
        q for q in entities.list_quests(campaign_slug) if q.title.startswith("Tangent:")
    ]
    if existing_quests:
        q_detail = entities.get_quest(campaign_slug, existing_quests[0].slug)
        updated_obj = (
            f"{q_detail.objective}\n{note_line}".strip() if q_detail.objective else note_line
        )
        entities.update_quest(
            campaign_slug,
            q_detail.slug,
            QuestWrite(
                title=q_detail.title,
                status="active",
                visibility=q_detail.visibility,
                objective=updated_obj,
                quest_giver=q_detail.quest_giver,
                stakes_rewards=q_detail.stakes_rewards,
                dm_only_notes=q_detail.dm_only_notes,
            ),
        )
    else:
        entities.create_quest(
            campaign_slug,
            QuestWrite(
                title="Tangent: Off-Script Objective",
                status="active",
                visibility="dm-only",
                objective=note_line,
                quest_giver="Emergent (Off-Script)",
            ),
        )
