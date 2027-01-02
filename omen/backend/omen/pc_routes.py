from fastapi import FastAPI, status

from omen.campaigns import CampaignStore
from omen.entities import EntityStore
from omen.models import (
    PCCloneRequest,
    PCDetail,
    PCImportRequest,
    PCImportResponse,
    PCSummary,
    PCWrite,
)
from omen.pc_import import clone_pc_into_campaign, import_pc_into_campaign


def register_pc_routes(
    app: FastAPI,
    entities: EntityStore,
    store: CampaignStore | None = None,
) -> None:
    @app.get("/api/campaigns/{slug}/pcs", response_model=list[PCSummary])
    def list_pcs_route(slug: str, active_only: bool = False) -> list[PCSummary]:
        return entities.list_pcs(slug, active_only=active_only)

    @app.post(
        "/api/campaigns/{slug}/pcs",
        response_model=PCDetail,
        status_code=status.HTTP_201_CREATED,
    )
    def create_pc_route(slug: str, payload: PCWrite) -> PCDetail:
        return entities.create_pc(slug, payload)

    @app.post(
        "/api/campaigns/{slug}/pcs/clone",
        response_model=PCImportResponse,
        status_code=status.HTTP_201_CREATED,
    )
    def clone_pc_route(slug: str, payload: PCCloneRequest) -> PCImportResponse:
        return clone_pc_into_campaign(
            entities=entities,
            store=store,
            target_campaign_slug=slug,
            payload=payload,
        )

    @app.post(
        "/api/campaigns/{slug}/pcs/import",
        response_model=PCImportResponse,
        status_code=status.HTTP_201_CREATED,
    )
    def import_pc_route(slug: str, payload: PCImportRequest) -> PCImportResponse:
        return import_pc_into_campaign(
            entities=entities,
            store=store,
            target_campaign_slug=slug,
            payload=payload,
        )

    @app.get("/api/campaigns/{slug}/pcs/{item_slug}", response_model=PCDetail)
    def get_pc_route(slug: str, item_slug: str) -> PCDetail:
        return entities.get_pc(slug, item_slug)

    @app.put("/api/campaigns/{slug}/pcs/{item_slug}", response_model=PCDetail)
    def update_pc_route(slug: str, item_slug: str, payload: PCWrite) -> PCDetail:
        return entities.update_pc(slug, item_slug, payload)

    @app.delete(
        "/api/campaigns/{slug}/pcs/{item_slug}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def delete_pc_route(slug: str, item_slug: str) -> None:
        entities.delete_pc(slug, item_slug)
