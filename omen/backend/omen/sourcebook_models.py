from pydantic import BaseModel, Field

from omen.spoiler_gate import DM_ONLY


class SourcebookSummary(BaseModel):
    id: str
    filename: str
    content_type: str
    chunk_count: int
    tags: list[str] = Field(default_factory=list)
    visibility: str = DM_ONLY
    created_at: str
    bestiary_entries_synced: int = 0
    parse_warning: str | None = None


class CampaignSourcebookSummary(SourcebookSummary):
    attached_directly: bool = False
    inherited_from_profile: bool = False


class SourcebookTagsUpdate(BaseModel):
    tags: list[str]


class SourcebookSearchResult(BaseModel):
    sourcebook_id: str
    filename: str
    page: int | None
    chunk_index: int
    content: str
    score: float
    visibility: str = DM_ONLY
