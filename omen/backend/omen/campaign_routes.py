from fastapi import APIRouter, HTTPException, status

from omen.adventure_rail import (
    AdventureRailAlreadyExistsError,
    AdventureRailDetail,
    AdventureRailExtractRequest,
    AdventureRailNotFoundError,
    AdventureRailStore,
    AdventureRailWrite,
    extract_adventure_rail,
    gather_extract_chunks,
)
from omen.campaigns import (
    DEFAULT_SYSTEM_PROFILE,
    CampaignAlreadyExistsError,
    CampaignNotFoundError,
    CampaignStore,
)
from omen.entities import EntityStore
from omen.llm import LLMConfigStore, LLMProvider
from omen.models import (
    CampaignCreate,
    CampaignDetail,
    CampaignSummary,
    CampaignUpdate,
    SessionWrite,
    SystemProfileSwitchRequest,
)
from omen.off_script import OffScriptDetection, detect_off_script
from omen.sourcebooks import SourcebookStore
from omen.system_profiles import (
    SystemProfileNotFoundError,
    SystemProfileRegistry,
    resolve_synthesis_agent,
)


def build_campaign_router(
    *,
    store: CampaignStore,
    entities: EntityStore,
    profiles: SystemProfileRegistry,
    rulebooks: SourcebookStore,
    adventure_rail: AdventureRailStore,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
) -> APIRouter:
    router = APIRouter(prefix="/api/campaigns", tags=["campaigns"])

    @router.get("", response_model=list[CampaignSummary])
    def list_campaigns() -> list[CampaignSummary]:
        return store.list_all()

    @router.post(
        "",
        response_model=CampaignDetail,
        status_code=status.HTTP_201_CREATED,
    )
    def create_campaign(payload: CampaignCreate) -> CampaignDetail:
        system_profile_id = payload.system_profile or DEFAULT_SYSTEM_PROFILE
        profile = profiles.get(system_profile_id)
        seeded_agents = dict(profile.default_synthesis_agents)
        if payload.synthesis_agents:
            for role, agent_id in payload.synthesis_agents.items():
                resolve_synthesis_agent(profile, role, agent_override=agent_id)
                seeded_agents[role] = agent_id
        try:
            detail = store.create(
                payload,
                system_profile=system_profile_id,
                synthesis_agents=seeded_agents,
                rulebook_ids=payload.rulebook_ids,
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc
        except CampaignAlreadyExistsError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=str(exc),
            ) from exc
        session_0 = entities.create_session(
            detail.slug,
            SessionWrite(title="Session 0", session_number=0, visibility="public"),
        )
        return detail.model_copy(update={"initial_session_slug": session_0.slug})

    @router.get("/{slug}", response_model=CampaignDetail)
    def get_campaign(slug: str) -> CampaignDetail:
        try:
            return store.get(slug)
        except CampaignNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    @router.patch("/{slug}", response_model=CampaignDetail)
    def update_campaign(slug: str, payload: CampaignUpdate) -> CampaignDetail:
        campaign = store.get(slug)
        if payload.synthesis_agents:
            profile = profiles.get(campaign.system_profile)
            for role, agent_id in payload.synthesis_agents.items():
                resolve_synthesis_agent(profile, role, agent_override=agent_id)
        return store.update(slug, payload)

    @router.patch("/{slug}/system-profile", response_model=CampaignDetail)
    def switch_campaign_system_profile(
        slug: str, payload: SystemProfileSwitchRequest
    ) -> CampaignDetail:
        if not payload.confirmed:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Explicit confirmation is required to switch a Campaign's System Profile.",
            )
        try:
            profile = profiles.get(payload.system_profile)
            return store.switch_system_profile(
                slug,
                payload.system_profile,
                synthesis_agents=dict(profile.default_synthesis_agents),
            )
        except (SystemProfileNotFoundError, CampaignNotFoundError) as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    @router.get("/{slug}/adventure-rail", response_model=AdventureRailDetail)
    def get_adventure_rail(slug: str) -> AdventureRailDetail:
        try:
            return adventure_rail.get(slug)
        except AdventureRailNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    @router.post(
        "/{slug}/adventure-rail",
        response_model=AdventureRailDetail,
        status_code=status.HTTP_201_CREATED,
    )
    def create_adventure_rail(slug: str, payload: AdventureRailWrite) -> AdventureRailDetail:
        try:
            return adventure_rail.create(slug, payload)
        except CampaignNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc
        except AdventureRailAlreadyExistsError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=str(exc),
            ) from exc

    @router.put("/{slug}/adventure-rail", response_model=AdventureRailDetail)
    def update_adventure_rail(slug: str, payload: AdventureRailWrite) -> AdventureRailDetail:
        try:
            return adventure_rail.update(slug, payload)
        except AdventureRailNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    @router.post("/{slug}/adventure-rail/extract", response_model=AdventureRailWrite)
    def extract_adventure_rail_endpoint(
        slug: str, payload: AdventureRailExtractRequest
    ) -> AdventureRailWrite:
        """Extract an Adventure Rail from attached Sourcebook chunks (unpersisted draft)."""
        try:
            campaign = store.get(slug)  # 404 if campaign missing
        except CampaignNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

        attached = set(campaign.rulebook_ids)
        unattached = [rid for rid in payload.rulebook_ids if rid not in attached]
        if unattached:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=("Rulebook(s) not attached to this campaign: " + ", ".join(unattached)),
            )

        chunks = gather_extract_chunks(
            campaign=campaign,
            rulebooks=rulebooks,
            rulebook_ids=payload.rulebook_ids,
        )

        return extract_adventure_rail(
            store=store,
            profiles=profiles,
            llm_config=llm_config,
            llm=llm,
            campaign_slug=slug,
            rulebook_chunks=chunks,
            model=payload.model,
            agent_id=payload.agent_id,
            instructions=payload.instructions or "",
        )

    @router.post(
        "/{slug}/sessions/{session_slug}/off-script-check",
        response_model=OffScriptDetection,
    )
    def check_session_off_script(slug: str, session_slug: str) -> OffScriptDetection:
        """Check whether a Session's play log/recap diverges from the active Adventure Rail."""
        session = entities.get_session(slug, session_slug)
        try:
            rail = adventure_rail.get(slug)
        except AdventureRailNotFoundError:
            rail = None
        detection = detect_off_script(session, rail)
        if detection is None:
            return OffScriptDetection(off_script=False, reason="", diverged_beats=[])
        return detection

    return router
