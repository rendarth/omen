from fastapi import FastAPI, status

from omen.entities import EntityStore
from omen.models import PCDetail, PCSummary, PCWrite


def register_pc_routes(app: FastAPI, entities: EntityStore) -> None:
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
