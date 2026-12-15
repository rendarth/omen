import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware

from omen.campaigns import (
    CampaignAlreadyExistsError,
    CampaignNotFoundError,
    CampaignStore,
)
from omen.models import (
    CampaignCreate,
    CampaignDetail,
    CampaignSummary,
    SystemProfile,
    SystemProfileSwitchRequest,
)
from omen.system_profiles import (
    SystemProfileNotFoundError,
    SystemProfileRegistry,
)


def create_app(workspace_dir: Path | None = None) -> FastAPI:
    resolved_workspace = (
        workspace_dir
        if workspace_dir is not None
        else Path(os.environ.get("OMEN_WORKSPACE_DIR", "./workspace"))
    )
    store = CampaignStore(resolved_workspace)
    profiles = SystemProfileRegistry()

    app = FastAPI(title="Omen", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/system-profiles", response_model=list[SystemProfile])
    def list_system_profiles() -> list[SystemProfile]:
        return profiles.list_all()

    @app.get("/api/system-profiles/{profile_id}", response_model=SystemProfile)
    def get_system_profile(profile_id: str) -> SystemProfile:
        try:
            return profiles.get(profile_id)
        except SystemProfileNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    @app.get("/api/campaigns", response_model=list[CampaignSummary])
    def list_campaigns() -> list[CampaignSummary]:
        return store.list_all()

    @app.post(
        "/api/campaigns",
        response_model=CampaignDetail,
        status_code=status.HTTP_201_CREATED,
    )
    def create_campaign(payload: CampaignCreate) -> CampaignDetail:
        try:
            return store.create(payload)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc
        except CampaignAlreadyExistsError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=str(exc),
            ) from exc

    @app.get("/api/campaigns/{slug}", response_model=CampaignDetail)
    def get_campaign(slug: str) -> CampaignDetail:
        try:
            return store.get(slug)
        except CampaignNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    @app.patch(
        "/api/campaigns/{slug}/system-profile",
        response_model=CampaignDetail,
    )
    def switch_campaign_system_profile(
        slug: str, payload: SystemProfileSwitchRequest
    ) -> CampaignDetail:
        if not payload.confirmed:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Explicit confirmation is required to switch a Campaign's System Profile.",
            )
        try:
            profiles.get(payload.system_profile)
            return store.switch_system_profile(slug, payload.system_profile)
        except (SystemProfileNotFoundError, CampaignNotFoundError) as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    return app


app = create_app()
