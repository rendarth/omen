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


class SystemProfile(BaseModel):
    id: str
    name: str
    description: str
    tone: str
    terminology: dict[str, str]
    templates: dict[str, str]
    theme_overrides: dict[str, str] = Field(default_factory=dict)
    resolved_theme: dict[str, str] = Field(default_factory=dict)


class SystemProfileSwitchRequest(BaseModel):
    system_profile: str = Field(..., min_length=1)
    confirmed: bool = False
