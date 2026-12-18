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
from omen.models import GenerateNextSessionRequest, SessionDetail, SessionWrite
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
    return created
