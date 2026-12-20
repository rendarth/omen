from collections.abc import Callable

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile, status

from omen.bestiary import BestiaryStore
from omen.bestiary_parser import extract_bestiary_entries_from_text
from omen.campaigns import CampaignStore
from omen.models import (
    CampaignSourcebookSummary,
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
    campaigns: CampaignStore,
    bestiary: BestiaryStore | None = None,
) -> APIRouter:
    router = APIRouter(tags=["sourcebooks"])

    def _sync_bestiary_for_campaign(
        summary: SourcebookSummary, campaign_slug: str
    ) -> SourcebookSummary:
        if bestiary is None:
            return summary
        try:
            filename, full_text = sourcebooks.get_full_text(summary.id)
            entries = extract_bestiary_entries_from_text(full_text, filename)
            synced = bestiary.sync_entries(campaign_slug, entries)
        except Exception as exc:
            return summary.model_copy(update={"parse_warning": f"Bestiary parsing failed: {exc}"})
        warning: str | None = None
        if synced == 0 and "Bestiary" in summary.tags:
            warning = (
                "No monster stat blocks were detected in this sourcebook. "
                "Ensure entries include Armor Class (AC) and Hit Points (HP)."
            )
        return summary.model_copy(
            update={"bestiary_entries_synced": synced, "parse_warning": warning}
        )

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
        campaign_slug: str | None = Form(default=None),
    ) -> SourcebookSummary:
        data = await file.read()
        try:
            summary = sourcebooks.ingest(
                filename=file.filename or "",
                content_type=file.content_type or "application/octet-stream",
                data=data,
                tags=tags,
            )
        except (UnsupportedSourcebookError, InvalidSourcebookTagError) as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        if campaign_slug:
            campaigns.get(campaign_slug)
            sourcebooks.attach(summary.id, "campaign", campaign_slug)
            summary = _sync_bestiary_for_campaign(summary, campaign_slug)
        return summary

    @router.put("/api/sourcebooks/{sourcebook_id}/tags", response_model=SourcebookSummary)
    def update_sourcebook_tags(sourcebook_id: str, body: SourcebookTagsUpdate) -> SourcebookSummary:
        try:
            return sourcebooks.update_tags(sourcebook_id, body.tags)
        except SourcebookNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
        except InvalidSourcebookTagError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    @router.post("/api/sourcebooks/{sourcebook_id}/resync", response_model=SourcebookSummary)
    def resync_sourcebook(
        sourcebook_id: str,
        campaign_slug: str | None = Query(default=None),
    ) -> SourcebookSummary:
        try:
            summary = sourcebooks.resync(sourcebook_id)
        except SourcebookNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
        except UnsupportedSourcebookError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        if campaign_slug:
            campaigns.get(campaign_slug)
            summary = _sync_bestiary_for_campaign(summary, campaign_slug)
        return summary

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

    @router.get(
        "/api/system-profiles/{profile_id}/sourcebooks",
        response_model=list[SourcebookSummary],
    )
    def list_system_profile_sourcebooks(profile_id: str) -> list[SourcebookSummary]:
        require_profile(profile_id)
        return sourcebooks.list_by_profile(profile_id)

    @router.post(
        "/api/system-profiles/{profile_id}/sourcebooks/{sourcebook_id}",
        response_model=SourcebookSummary,
    )
    def attach_sourcebook_to_profile(profile_id: str, sourcebook_id: str) -> SourcebookSummary:
        require_profile(profile_id)
        try:
            return sourcebooks.attach(sourcebook_id, "system_profile", profile_id)
        except SourcebookNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    @router.delete(
        "/api/system-profiles/{profile_id}/sourcebooks/{sourcebook_id}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def detach_sourcebook_from_profile(profile_id: str, sourcebook_id: str) -> None:
        require_profile(profile_id)
        try:
            sourcebooks.detach(sourcebook_id, "system_profile", profile_id)
        except SourcebookNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    @router.get(
        "/api/system-profiles/{profile_id}/sourcebooks/search",
        response_model=list[SourcebookSearchResult],
    )
    def search_system_profile_sourcebooks(
        profile_id: str,
        q: str = Query(..., min_length=1),
        limit: int = Query(default=10, ge=1, le=50),
    ) -> list[SourcebookSearchResult]:
        require_profile(profile_id)
        return sourcebooks.search(q, limit=limit, system_profile=profile_id)

    @router.get(
        "/api/campaigns/{slug}/sourcebooks",
        response_model=list[CampaignSourcebookSummary],
    )
    def list_campaign_sourcebooks(slug: str) -> list[CampaignSourcebookSummary]:
        campaign = campaigns.get(slug)
        return sourcebooks.list_for_campaign(slug, campaign.system_profile)

    @router.post(
        "/api/campaigns/{slug}/sourcebooks/{sourcebook_id}",
        response_model=SourcebookSummary,
    )
    def attach_sourcebook_to_campaign(slug: str, sourcebook_id: str) -> SourcebookSummary:
        campaigns.get(slug)
        try:
            summary = sourcebooks.attach(sourcebook_id, "campaign", slug)
        except SourcebookNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
        return _sync_bestiary_for_campaign(summary, slug)

    @router.delete(
        "/api/campaigns/{slug}/sourcebooks/{sourcebook_id}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def detach_sourcebook_from_campaign(slug: str, sourcebook_id: str) -> None:
        campaigns.get(slug)
        try:
            sourcebooks.detach(sourcebook_id, "campaign", slug)
        except SourcebookNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    @router.get(
        "/api/campaigns/{slug}/sourcebooks/search",
        response_model=list[SourcebookSearchResult],
    )
    def search_campaign_sourcebooks(
        slug: str,
        q: str = Query(..., min_length=1),
        limit: int = Query(default=10, ge=1, le=50),
    ) -> list[SourcebookSearchResult]:
        campaign = campaigns.get(slug)
        return sourcebooks.search(
            q,
            limit=limit,
            system_profile=campaign.system_profile,
            campaign_slug=slug,
        )

    return router
