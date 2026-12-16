import re
from typing import Annotated, Literal
from urllib.parse import urlparse

from pydantic import AfterValidator, BaseModel, Field

# ADR-0002 visibility tag grammar. The Spoiler Gate fails open on unknown
# tags, so the write path only accepts tags the gate understands.
_VISIBILITY_TAG_RE = re.compile(r"^(?:public|dm-only|npc:[a-z0-9_-]+)$")


def _normalize_visibility(value: str) -> str:
    normalized = value.strip().lower()
    if not normalized:
        return "public"
    if not _VISIBILITY_TAG_RE.fullmatch(normalized):
        raise ValueError("visibility must be 'public', 'dm-only', or 'npc:<npc-slug>'")
    return normalized


VisibilityTag = Annotated[str, AfterValidator(_normalize_visibility)]


def _require_non_blank(value: str) -> str:
    if not value.strip():
        raise ValueError("value must not be blank")
    return value


NonBlankStr = Annotated[str, AfterValidator(_require_non_blank)]


def _validate_api_base(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    if not stripped:
        return ""
    parsed = urlparse(stripped)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("api_base must be an http:// or https:// URL")
    return stripped


ApiBaseUrl = Annotated[str | None, AfterValidator(_validate_api_base)]
LLMMode = Literal["cloud", "local"]
LLMTaskTier = Literal["npc_dialogue", "synthesis", "embeddings"]


class CampaignCreate(BaseModel):
    name: NonBlankStr = Field(..., min_length=1, max_length=120)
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
    system_profile: NonBlankStr = Field(..., min_length=1)
    confirmed: bool = False


class RulebookSummary(BaseModel):
    id: str
    system_profile: str
    filename: str
    content_type: str
    chunk_count: int
    created_at: str


class RulebookSearchResult(BaseModel):
    rulebook_id: str
    filename: str
    page: int | None
    chunk_index: int
    content: str
    score: float


class SessionWrite(BaseModel):
    title: NonBlankStr = Field(..., min_length=1, max_length=200)
    session_number: int | None = Field(default=None, ge=0)
    visibility: VisibilityTag = Field(default="public", max_length=60)
    prep: str = Field(default="")
    play_log: str = Field(default="")
    recap: str = Field(default="")
    dm_only_notes: str = Field(default="")


class SessionSummary(BaseModel):
    slug: str
    title: str
    session_number: int | None = None
    visibility: str = "public"
    created_at: str
    updated_at: str


class SessionDetail(SessionSummary):
    prep: str
    play_log: str
    recap: str
    dm_only_notes: str
    markdown: str


class NPCVoiceConfig(BaseModel):
    provider: str = Field(default="local", max_length=80)
    voice_id: str = Field(default="", max_length=160)


class NPCWrite(BaseModel):
    name: NonBlankStr = Field(..., min_length=1, max_length=200)
    role: str = Field(default="", max_length=200)
    visibility: VisibilityTag = Field(default="public", max_length=60)
    voice: NPCVoiceConfig = Field(default_factory=NPCVoiceConfig)
    relationships: list[str] = Field(default_factory=list)
    public_knowledge: str = Field(default="")
    dm_only_notes: str = Field(default="")


class NPCSummary(BaseModel):
    slug: str
    name: str
    role: str
    visibility: str = "public"
    voice: NPCVoiceConfig
    created_at: str
    updated_at: str


class NPCDetail(NPCSummary):
    relationships: list[str]
    public_knowledge: str
    dm_only_notes: str
    markdown: str


class PlotThreadWrite(BaseModel):
    title: NonBlankStr = Field(..., min_length=1, max_length=200)
    status: str = Field(default="active", max_length=60)
    visibility: VisibilityTag = Field(default="public", max_length=60)
    what_happened: str = Field(default="")
    active_tensions: str = Field(default="")
    what_might_happen: str = Field(default="")
    dm_only_notes: str = Field(default="")


class PlotThreadSummary(BaseModel):
    slug: str
    title: str
    status: str
    visibility: str = "public"
    created_at: str
    updated_at: str


class PlotThreadDetail(PlotThreadSummary):
    what_happened: str
    active_tensions: str
    what_might_happen: str
    dm_only_notes: str
    markdown: str


class LLMTaskPreset(BaseModel):
    cloud: str
    local: str
    alternatives: list[str] = Field(default_factory=list)


class LLMConfigResponse(BaseModel):
    mode: str = "cloud"
    api_base: str | None = None
    presets: dict[str, LLMTaskPreset]
    global_overrides: dict[str, str] = Field(default_factory=dict)
    profile_overrides: dict[str, dict[str, str]] = Field(default_factory=dict)


class LLMConfigUpdate(BaseModel):
    mode: LLMMode | None = None
    api_base: ApiBaseUrl = None
    global_overrides: dict[LLMTaskTier, str] | None = None
    profile_overrides: dict[str, dict[LLMTaskTier, str]] | None = None


class EffectiveLLMConfig(BaseModel):
    system_profile: str
    mode: str
    api_base: str | None = None
    npc_dialogue: str
    synthesis: str
    embeddings: str


class NPCDialogueRequest(BaseModel):
    prompt: NonBlankStr = Field(..., min_length=1, max_length=4000)
    history: list[dict[str, str]] = Field(default_factory=list)
    stream_audio: bool = Field(default=False)


class SynthesisRequest(BaseModel):
    target: NonBlankStr = Field(default="recap", max_length=40)
    instructions: str = Field(default="", max_length=2000)


class SynthesisResponse(BaseModel):
    target: str
    model: str
    content: str
