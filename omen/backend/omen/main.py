import os
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Query, UploadFile, status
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
    RulebookSearchResult,
    RulebookSummary,
    SystemProfile,
    SystemProfileSwitchRequest,
)
from omen.rulebooks import (
    EmbeddingProvider,
    RulebookNotFoundError,
    RulebookStore,
    UnsupportedRulebookError,
)
from omen.system_profiles import (
    SystemProfileNotFoundError,
    SystemProfileRegistry,
)


def create_app(
    workspace_dir: Path | None = None,
    embedding_provider: EmbeddingProvider | None = None,
) -> FastAPI:
    resolved_workspace = (
        workspace_dir
        if workspace_dir is not None
        else Path(os.environ.get("OMEN_WORKSPACE_DIR", "./workspace"))
    )
    store = CampaignStore(resolved_workspace)
    profiles = SystemProfileRegistry()
    rulebooks = RulebookStore(
        db_path=resolved_workspace / "rulebooks.db",
        embedding_provider=embedding_provider,
    )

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

    @app.get(
        "/api/system-profiles/{profile_id}/rulebooks",
        response_model=list[RulebookSummary],
    )
    def list_rulebooks(profile_id: str) -> list[RulebookSummary]:
        try:
            profiles.get(profile_id)
        except SystemProfileNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc
        return rulebooks.list_by_profile(profile_id)

    @app.post(
        "/api/system-profiles/{profile_id}/rulebooks",
        response_model=RulebookSummary,
        status_code=status.HTTP_201_CREATED,
    )
    async def upload_rulebook(
        profile_id: str,
        file: UploadFile = File(...),
    ) -> RulebookSummary:
        try:
            profiles.get(profile_id)
        except SystemProfileNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

        filename = file.filename or ""
        content_type = file.content_type or "application/octet-stream"
        data = await file.read()
        try:
            return rulebooks.ingest(
                system_profile=profile_id,
                filename=filename,
                content_type=content_type,
                data=data,
            )
        except UnsupportedRulebookError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            ) from exc

    @app.delete(
        "/api/system-profiles/{profile_id}/rulebooks/{rulebook_id}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def delete_rulebook(profile_id: str, rulebook_id: str) -> None:
        try:
            profiles.get(profile_id)
            rulebooks.delete(profile_id, rulebook_id)
        except (SystemProfileNotFoundError, RulebookNotFoundError) as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    @app.get(
        "/api/system-profiles/{profile_id}/rulebooks/search",
        response_model=list[RulebookSearchResult],
    )
    def search_rulebooks(
        profile_id: str,
        q: str = Query(..., min_length=1),
        limit: int = Query(default=10, ge=1, le=50),
    ) -> list[RulebookSearchResult]:
        try:
            profiles.get(profile_id)
        except SystemProfileNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc
        return rulebooks.search(profile_id, q, limit=limit)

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
