from collections.abc import Callable

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile, status

from omen.models import (
    SourcebookSearchResult,
    SourcebookSummary,
    SourcebookTagsUpdate,
    SystemProfile,
)
from omen.sourcebooks import (
    InvalidSourcebookTagError,
    SourcebookNotFoundError,
    SourcebookStore,
    UnsupportedSourcebookError,
)


def build_sourcebook_router(
    sourcebooks: SourcebookStore,
    require_profile: Callable[[str], SystemProfile],
) -> APIRouter:
    router = APIRouter(tags=["sourcebooks"])
    _require_profile = require_profile

    @router.get("/api/sourcebooks", response_model=list[SourcebookSummary])
    def list_sourcebooks() -> list[SourcebookSummary]:
        return sourcebooks.list_all()

    @router.post(
        "/api/sourcebooks",
        response_model=SourcebookSummary,
        status_code=status.HTTP_201_CREATED,
    )
    async def upload_sourcebook(
        file: UploadFile = File(...),
        tags: list[str] = Form(default_factory=list),
    ) -> SourcebookSummary:
        data = await file.read()
        try:
            return sourcebooks.ingest(
                filename=file.filename or "",
                content_type=file.content_type or "application/octet-stream",
                data=data,
                tags=tags,
            )
        except (UnsupportedSourcebookError, InvalidSourcebookTagError) as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    @router.put("/api/sourcebooks/{sourcebook_id}/tags", response_model=SourcebookSummary)
    def update_sourcebook_tags(sourcebook_id: str, body: SourcebookTagsUpdate) -> SourcebookSummary:
        try:
            return sourcebooks.update_tags(sourcebook_id, body.tags)
        except SourcebookNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
        except InvalidSourcebookTagError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    @router.delete("/api/sourcebooks/{sourcebook_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_sourcebook(sourcebook_id: str) -> None:
        try:
            sourcebooks.delete(sourcebook_id)
        except SourcebookNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    @router.get("/api/sourcebooks/search", response_model=list[SourcebookSearchResult])
    def search_sourcebooks(
        q: str = Query(..., min_length=1),
        limit: int = Query(default=10, ge=1, le=50),
    ) -> list[SourcebookSearchResult]:
        return sourcebooks.search(q, limit=limit)

    # Transitional System Profile-scoped routes; replaced by attach/detach endpoints in the
    # attachments slice of #69.
    @router.get(
        "/api/system-profiles/{profile_id}/rulebooks",
        response_model=list[SourcebookSummary],
    )
    def list_profile_sourcebooks(profile_id: str) -> list[SourcebookSummary]:
        _require_profile(profile_id)
        return sourcebooks.list_by_profile(profile_id)

    @router.post(
        "/api/system-profiles/{profile_id}/rulebooks",
        response_model=SourcebookSummary,
        status_code=status.HTTP_201_CREATED,
    )
    async def upload_profile_sourcebook(
        profile_id: str,
        file: UploadFile = File(...),
    ) -> SourcebookSummary:
        _require_profile(profile_id)
        data = await file.read()
        try:
            return sourcebooks.ingest(
                filename=file.filename or "",
                content_type=file.content_type or "application/octet-stream",
                data=data,
                attach_system_profile=profile_id,
            )
        except UnsupportedSourcebookError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    @router.delete(
        "/api/system-profiles/{profile_id}/rulebooks/{sourcebook_id}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def detach_profile_sourcebook(profile_id: str, sourcebook_id: str) -> None:
        _require_profile(profile_id)
        try:
            sourcebooks.detach_system_profile(profile_id, sourcebook_id)
        except SourcebookNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    @router.get(
        "/api/system-profiles/{profile_id}/rulebooks/search",
        response_model=list[SourcebookSearchResult],
    )
    def search_profile_sourcebooks(
        profile_id: str,
        q: str = Query(..., min_length=1),
        limit: int = Query(default=10, ge=1, le=50),
    ) -> list[SourcebookSearchResult]:
        _require_profile(profile_id)
        return sourcebooks.search(q, limit=limit, system_profile=profile_id)

    return router
