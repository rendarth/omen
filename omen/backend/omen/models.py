from typing import Annotated, Any, Literal
from urllib.parse import urlparse

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from omen.off_script import OffScriptDetection
from omen.sourcebook_models import (
    CampaignSourcebookSummary as CampaignSourcebookSummary,
)
from omen.sourcebook_models import (
    SourcebookSearchResult as SourcebookSearchResult,
)
from omen.sourcebook_models import (
    SourcebookSummary as SourcebookSummary,
)
from omen.sourcebook_models import (
    SourcebookTagsUpdate as SourcebookTagsUpdate,
)
from omen.spoiler_gate import validate_visibility

VisibilityTag = Annotated[str, AfterValidator(validate_visibility)]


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


def _validate_piper_model(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    if not stripped:
        return ""
    if len(stripped) > 512:
        raise ValueError("piper_model must be at most 512 characters")
    if stripped.startswith("-"):
        raise ValueError("piper_model must not start with '-'")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in stripped):
        raise ValueError("piper_model must not contain control characters")
    return stripped


PiperModelStr = Annotated[str | None, AfterValidator(_validate_piper_model)]
LLMMode = Literal["cloud", "local"]
LLMTaskTier = Literal["npc_dialogue", "synthesis", "embeddings"]
SynthesisRole = Literal["session_synthesis", "hook_synthesis", "quest_thread_builder"]


class ToneConfig(BaseModel):
    tags: list[str] = Field(default_factory=list)
    vibe_note: str = Field(default="", max_length=1000)


class SynthesisAgent(BaseModel):
    id: str
    name: str
    description: str
    prompt_style: str
    model_override: str | None = None


class CampaignCreate(BaseModel):
    name: NonBlankStr = Field(..., min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    system_profile: str | None = Field(default=None, max_length=80)
    default_tone: ToneConfig = Field(default_factory=ToneConfig)
    synthesis_agents: dict[SynthesisRole, str] | None = None
    rulebook_ids: list[str] = Field(default_factory=list)


class CampaignUpdate(BaseModel):
    name: NonBlankStr | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    default_tone: ToneConfig | None = None
    synthesis_agents: dict[SynthesisRole, str] | None = None
    rulebook_ids: list[str] | None = None


class CampaignSummary(BaseModel):
    slug: str
    name: str
    description: str
    system_profile: str
    default_tone: ToneConfig = Field(default_factory=ToneConfig)
    synthesis_agents: dict[SynthesisRole, str] = Field(default_factory=dict)
    rulebook_ids: list[str] = Field(default_factory=list)
    created_at: str


class CampaignDetail(CampaignSummary):
    markdown: str
    initial_session_slug: str | None = None


class StatFieldSchema(BaseModel):
    model_config = ConfigDict(extra="allow")

    key: str
    label: str
    field_type: Literal["integer", "modifier", "string", "dice", "boolean"] = "integer"
    category: Literal["ability", "combat", "resource", "info"] = "ability"
    default: int | str | bool | None = None
    roll_expression: str | None = None
    min_value: int | None = None
    max_value: int | None = None


class RollTableEntry(BaseModel):
    model_config = ConfigDict(extra="allow")

    min_roll: int
    max_roll: int
    result: str
    effect: str | None = None


class RollTableDefinition(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    name: str
    category: Literal["pc_gen", "npc_gen", "status", "outcome", "misc"] = "misc"
    dice: str
    entries: list[RollTableEntry] = Field(default_factory=list)


class SocialDifficultyRule(BaseModel):
    model_config = ConfigDict(extra="allow")

    disposition: str
    resistance: str
    dc: int | None = None
    stat_modifiers: dict[str, int] = Field(default_factory=dict)
    roleplay_posture: str


class EncounterDifficultyTier(BaseModel):
    model_config = ConfigDict(extra="allow")

    label: str
    multiplier: float
    notes: str = ""


class EncounterBalanceConfig(BaseModel):
    model_config = ConfigDict(extra="allow")

    party_power_metric: str
    creature_threat_metric: str
    tiers: dict[str, EncounterDifficultyTier] = Field(default_factory=dict)


class BestiaryEntryTemplate(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    name: str
    role: str = ""
    threat_value: float = 1.0
    max_hp: int
    hp_dice: str | None = None
    defense: str | int | None = None
    attacks: list[str] = Field(default_factory=list)
    stats: dict[str, Any] = Field(default_factory=dict)
    notes: str = ""


class SystemProfile(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    name: str
    description: str
    tone: str
    terminology: dict[str, str]
    templates: dict[str, str]
    theme_overrides: dict[str, str] = Field(default_factory=dict)
    resolved_theme: dict[str, str] = Field(default_factory=dict)
    polarity: Literal["dark", "light"] = "dark"
    stat_schema: list[StatFieldSchema] = Field(default_factory=list)
    roll_tables: list[RollTableDefinition] = Field(default_factory=list)
    social_difficulty: list[SocialDifficultyRule] = Field(default_factory=list)
    encounter_balance: EncounterBalanceConfig | None = None
    starter_bestiary: list[BestiaryEntryTemplate] = Field(default_factory=list)
    synthesis_agents: list[SynthesisAgent] = Field(default_factory=list)
    default_synthesis_agents: dict[SynthesisRole, str] = Field(default_factory=dict)


class SystemProfileSwitchRequest(BaseModel):
    system_profile: NonBlankStr = Field(..., min_length=1)
    confirmed: bool = False


class SessionWrite(BaseModel):
    title: NonBlankStr = Field(..., min_length=1, max_length=200)
    session_number: int | None = Field(default=None, ge=0)
    visibility: VisibilityTag = Field(default="public", max_length=60)
    tone_override: ToneConfig | None = None
    prep: str = Field(default="")
    play_log: str = Field(default="")
    recap: str = Field(default="")
    dm_only_notes: str = Field(default="")


class SessionSummary(BaseModel):
    slug: str
    title: str
    session_number: int | None = None
    visibility: str = "public"
    tone_override: ToneConfig | None = None
    created_at: str
    updated_at: str


class SessionDetail(SessionSummary):
    prep: str
    play_log: str
    recap: str
    dm_only_notes: str
    markdown: str
    off_script_detection: OffScriptDetection | None = None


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
    disposition: str | None = Field(default=None, max_length=60)
    resistance: str | None = Field(default=None, max_length=60)
    social_stats: dict[str, int] = Field(default_factory=dict)
    roleplay_posture: str = Field(default="")


class NPCSummary(BaseModel):
    slug: str
    name: str
    role: str
    visibility: str = "public"
    voice: NPCVoiceConfig
    disposition: str | None = None
    resistance: str | None = None
    created_at: str
    updated_at: str


class NPCDetail(NPCSummary):
    relationships: list[str]
    public_knowledge: str
    dm_only_notes: str
    social_stats: dict[str, int] = Field(default_factory=dict)
    roleplay_posture: str = ""
    markdown: str


class NPCDifficultyPreviewRequest(BaseModel):
    disposition: NonBlankStr = Field(..., min_length=1, max_length=60)
    resistance: NonBlankStr = Field(..., min_length=1, max_length=60)
    social_stats: dict[str, int] = Field(default_factory=dict)


class NPCDifficultyPreviewResponse(BaseModel):
    disposition: str
    resistance: str
    dc: int | None = None
    social_stats: dict[str, int] = Field(default_factory=dict)
    roleplay_posture: str = ""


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


class QuestWrite(BaseModel):
    title: NonBlankStr = Field(..., min_length=1, max_length=200)
    status: str = Field(default="active", max_length=60)
    visibility: VisibilityTag = Field(default="public", max_length=60)
    objective: str = Field(default="")
    quest_giver: str = Field(default="", max_length=200)
    stakes_rewards: str = Field(default="")
    dm_only_notes: str = Field(default="")


class QuestSummary(BaseModel):
    slug: str
    title: str
    status: str
    visibility: str = "public"
    quest_giver: str = ""
    created_at: str
    updated_at: str


class QuestDetail(QuestSummary):
    objective: str
    stakes_rewards: str
    dm_only_notes: str
    markdown: str


StatValue = int | float | str | bool | None


class PCWrite(BaseModel):
    name: NonBlankStr = Field(..., min_length=1, max_length=200)
    active: bool = Field(default=True)
    level: int | None = Field(default=None, ge=0)
    hp_current: int | None = Field(default=None)
    hp_max: int | None = Field(default=None, ge=0)
    stats: dict[str, StatValue] = Field(default_factory=dict)
    resources: dict[str, StatValue] = Field(default_factory=dict)
    statuses: list[str] = Field(default_factory=list)
    inventory: str = Field(default="")
    notes: str = Field(default="")
    dm_only_notes: str = Field(default="")


class PCSummary(BaseModel):
    slug: str
    name: str
    active: bool = True
    level: int | None = None
    hp_current: int | None = None
    hp_max: int | None = None
    statuses: list[str] = Field(default_factory=list)
    created_at: str
    updated_at: str


class PCDetail(PCSummary):
    stats: dict[str, StatValue] = Field(default_factory=dict)
    resources: dict[str, StatValue] = Field(default_factory=dict)
    inventory: str = ""
    notes: str = ""
    dm_only_notes: str = ""
    markdown: str


class LLMTaskPreset(BaseModel):
    cloud: str
    local: str
    alternatives: list[str] = Field(default_factory=list)


class LLMConfigResponse(BaseModel):
    mode: str = "cloud"
    api_base: str | None = None
    ollama_base_url: str = "http://localhost:11434"
    presets: dict[str, LLMTaskPreset]
    global_overrides: dict[str, str] = Field(default_factory=dict)
    profile_overrides: dict[str, dict[str, str]] = Field(default_factory=dict)


class LLMConfigUpdate(BaseModel):
    mode: LLMMode | None = None
    api_base: ApiBaseUrl = None
    ollama_base_url: ApiBaseUrl = None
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
    model: str | None = None
    agent_id: str | None = None
    tone_override: ToneConfig | None = None


class SynthesisResponse(BaseModel):
    target: str
    model: str
    content: str
    agent_id: str | None = None
    off_script_detection: OffScriptDetection | None = None


class GenerateNextSessionRequest(BaseModel):
    previous_session_slug: NonBlankStr = Field(..., min_length=1, max_length=200)
    model: str | None = None
    instructions: str = Field(default="", max_length=2000)
    agent_id: str | None = None
    tone_override: ToneConfig | None = None
    tangent_mode: Literal["auto", "confirm_tangent", "override_on_rail"] | None = None


class SessionZeroRequestBase(BaseModel):
    prompt: str = Field(default="", max_length=4000)
    agent_id: str | None = None
    tone_override: ToneConfig | None = None
    player_count: int | None = Field(default=None, ge=1, le=20)
    quest_giver_name: str = Field(default="", max_length=120)
    use_sourcebook: bool = False


class SessionZeroHooksRequest(SessionZeroRequestBase):
    pass


class SessionZeroHooksResponse(BaseModel):
    content: str
    model: str
    agent_id: str


class StarterContentRequest(SessionZeroRequestBase):
    include_npcs: bool = True
    include_quests: bool = True
    include_plot_threads: bool = True
    npc_disposition: str | None = Field(default=None, max_length=60)
    npc_resistance: str | None = Field(default=None, max_length=60)


class StarterContentResponse(BaseModel):
    npcs: list[NPCWrite] = Field(default_factory=list)
    quests: list[QuestWrite] = Field(default_factory=list)
    plot_threads: list[PlotThreadWrite] = Field(default_factory=list)
    model: str
    agent_id: str


class QuestThreadBuilderRequest(BaseModel):
    entity_kind: Literal["quest", "plot_thread"]
    entity_slug: str | None = None
    session_slugs: list[str] = Field(default_factory=list)
    milestone_goal: str = ""
    tone_override: ToneConfig | None = None
    agent_id: str | None = None


class QuestThreadBuilderResponse(BaseModel):
    entity_kind: Literal["quest", "plot_thread"]
    quest_draft: QuestWrite | None = None
    plot_thread_draft: PlotThreadWrite | None = None
    model: str
    agent_id: str


class CredentialsConfigured(BaseModel):
    """Masked provider status: configured (key present) or not."""

    providers: dict[str, bool]
    api_bases: dict[str, str] = Field(default_factory=dict)


class CredentialsUpdate(BaseModel):
    """Set or clear a single provider's API key (and optional api_base)."""

    key: str | None = None
    api_base: ApiBaseUrl = None


class CredentialsTestResponse(BaseModel):
    ok: bool
    provider: str
    detail: str | None = None


class OllamaModel(BaseModel):
    name: str
    size: int | None = None
    digest: str | None = None


class OllamaPullRequest(BaseModel):
    model: NonBlankStr = Field(..., min_length=1, max_length=200)


class OllamaTierAssignment(BaseModel):
    tier: LLMTaskTier
    model: NonBlankStr = Field(..., min_length=1, max_length=200)


TTSSettingSource = Literal["gui", "env", "unset"]


class TTSConfigResponse(BaseModel):
    local_tts_url: str | None = None
    piper_model: str | None = None
    local_tts_url_source: TTSSettingSource = "unset"
    piper_model_source: TTSSettingSource = "unset"


BestiarySource = Literal["system_profile", "override", "campaign"]


class BestiaryEntryWrite(BaseModel):
    slug: str | None = None
    name: NonBlankStr = Field(..., min_length=1, max_length=200)
    role: str = Field(default="", max_length=120)
    threat_value: float = Field(default=1.0, ge=0.0)
    max_hp: int = Field(..., ge=1)
    hp_dice: str | None = None
    defense: str | int | None = None
    attacks: list[str] = Field(default_factory=list)
    stats: dict[str, Any] = Field(default_factory=dict)
    tags: list[str] = Field(default_factory=list)
    notes: str = ""


class BestiaryEntryDetail(BaseModel):
    id: str
    slug: str
    name: str
    role: str = ""
    threat_value: float = 1.0
    max_hp: int
    hp_dice: str | None = None
    defense: str | int | None = None
    attacks: list[str] = Field(default_factory=list)
    stats: dict[str, Any] = Field(default_factory=dict)
    tags: list[str] = Field(default_factory=list)
    notes: str = ""
    source: BestiarySource
    markdown: str = ""


class BestiaryDraftRequest(BaseModel):
    prompt: NonBlankStr = Field(..., min_length=1, max_length=2000)
    use_rulebooks: bool = True
    model: str | None = None


class BestiaryDraftResponse(BaseModel):
    draft: BestiaryEntryWrite
    rulebook_citations: list[str] = Field(default_factory=list)


class TTSConfigUpdate(BaseModel):
    local_tts_url: ApiBaseUrl = None
    piper_model: PiperModelStr = None
