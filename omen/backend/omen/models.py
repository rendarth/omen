from pydantic import BaseModel, Field


class CampaignCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)


class CampaignSummary(BaseModel):
    slug: str
    name: str
    description: str
    system_profile: str
    created_at: str


class CampaignDetail(CampaignSummary):
    markdown: str
