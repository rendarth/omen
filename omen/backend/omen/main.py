import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware

from omen.campaigns import (
    CampaignAlreadyExistsError,
    CampaignNotFoundError,
    CampaignStore,
)
from omen.models import CampaignCreate, CampaignDetail, CampaignSummary


def create_app(workspace_dir: Path | None = None) -> FastAPI:
    resolved_workspace = (
        workspace_dir
        if workspace_dir is not None
        else Path(os.environ.get("OMEN_WORKSPACE_DIR", "./workspace"))
    )
    store = CampaignStore(resolved_workspace)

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

    return app


app = create_app()
