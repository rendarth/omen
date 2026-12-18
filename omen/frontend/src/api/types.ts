export type SynthesisRole =
  | "session_synthesis"
  | "hook_synthesis"
  | "quest_thread_builder";

export interface ToneConfig {
  tags: string[];
  vibe_note: string;
}

export interface SynthesisAgent {
  id: string;
  name: string;
  description: string;
  prompt_style: string;
  model_override?: string | null;
}

export interface CampaignSummary {
  slug: string;
  name: string;
  description: string;
  system_profile: string;
  default_tone?: ToneConfig;
  synthesis_agents?: Partial<Record<SynthesisRole, string>>;
  rulebook_ids?: string[];
  created_at: string;
}

export interface CampaignDetail extends CampaignSummary {
  markdown: string;
  initial_session_slug?: string | null;
}

export interface CampaignCreateInput {
  name: string;
  description: string;
  system_profile?: string | null;
  default_tone?: ToneConfig;
  synthesis_agents?: Partial<Record<SynthesisRole, string>> | null;
}

export type CampaignCreate = CampaignCreateInput;

export interface CampaignUpdateInput {
  name?: string | null;
  description?: string | null;
  default_tone?: ToneConfig | null;
  synthesis_agents?: Partial<Record<SynthesisRole, string>> | null;
}

export type CampaignUpdate = CampaignUpdateInput;

export interface StatFieldSchema {
  key: string;
  label: string;
  field_type: "integer" | "modifier" | "string" | "dice" | "boolean";
  category: "ability" | "combat" | "resource" | "info";
  default?: number | string | boolean | null;
  roll_expression?: string | null;
  min_value?: number | null;
  max_value?: number | null;
}

export interface RollTableEntry {
  min_roll: number;
  max_roll: number;
  result: string;
  effect?: string | null;
}

export interface RollTableDefinition {
  id: string;
  name: string;
  category: "pc_gen" | "npc_gen" | "status" | "outcome" | "misc";
  dice: string;
  entries: RollTableEntry[];
}

export interface SocialDifficultyRule {
  disposition: string;
  resistance: string;
  dc?: number | null;
  stat_modifiers: Record<string, number>;
  roleplay_posture: string;
}

export interface EncounterDifficultyTier {
  label: string;
  multiplier: number;
  notes: string;
}

export interface EncounterBalanceConfig {
  party_power_metric: string;
  creature_threat_metric: string;
  tiers: Record<string, EncounterDifficultyTier>;
}

export interface BestiaryEntryTemplate {
  id: string;
  name: string;
  role: string;
  threat_value: number;
  max_hp: number;
  hp_dice?: string | null;
  defense?: string | number | null;
  attacks: string[];
  stats: Record<string, unknown>;
  notes: string;
}

export interface SystemProfile {
  id: string;
  name: string;
  description: string;
  tone: string;
  terminology: Record<string, string>;
  templates: Record<string, string>;
  theme_overrides: Record<string, string>;
  resolved_theme: Record<string, string>;
  polarity: "dark" | "light";
  stat_schema?: StatFieldSchema[];
  roll_tables?: RollTableDefinition[];
  social_difficulty?: SocialDifficultyRule[];
  encounter_balance?: EncounterBalanceConfig | null;
  starter_bestiary?: BestiaryEntryTemplate[];
  synthesis_agents?: SynthesisAgent[];
  default_synthesis_agents?: Partial<Record<SynthesisRole, string>>;
}

export interface EffectiveLLMConfig {
  system_profile: string;
  mode: string;
  api_base: string | null;
  npc_dialogue: string;
  synthesis: string;
  embeddings: string;
}

export interface GenerateNextSessionInput {
  previous_session_slug: string;
  model?: string | null;
  instructions: string;
  agent_id?: string | null;
  tone_override?: ToneConfig | null;
  tangent_mode?: "auto" | "confirm_tangent" | "override_on_rail";
}

export type SourcebookTag = "Rules" | "Bestiary" | "Adventure" | "Setting"; // term-ok: canonical backend Sourcebook role tag

export const SOURCEBOOK_TAGS: readonly SourcebookTag[] = [
  "Rules",
  "Bestiary", // term-ok: canonical backend Sourcebook role tag
  "Adventure",
  "Setting",
];

export interface SourcebookSummary {
  id: string;
  filename: string;
  content_type: string;
  chunk_count: number;
  tags: string[];
  visibility?: string;
  created_at: string;
}

export interface CampaignSourcebookSummary extends SourcebookSummary {
  attached_directly: boolean;
  inherited_from_profile: boolean;
}

export interface SourcebookSearchResult {
  sourcebook_id: string;
  filename: string;
  page: number | null;
  chunk_index: number;
  content: string;
  score: number;
  visibility?: string;
}

export type RulebookSummary = SourcebookSummary;
export type RulebookSearchResult = SourcebookSearchResult;

export interface SessionWriteInput {
  title: string;
  session_number: number | null;
  visibility?: string;
  tone_override?: ToneConfig | null;
  prep: string;
  play_log: string;
  recap: string;
  dm_only_notes: string;
}

export type SessionWrite = SessionWriteInput;

export interface SessionSummary {
  slug: string;
  title: string;
  session_number: number | null;
  visibility: string;
  tone_override?: ToneConfig | null;
  created_at: string;
  updated_at: string;
}

export interface SessionDetail extends SessionSummary {
  prep: string;
  play_log: string;
  recap: string;
  dm_only_notes: string;
  markdown: string;
  off_script_detection?: import("./railTypes").OffScriptDetection | null;
}

export interface NPCVoiceConfig {
  provider: string;
  voice_id: string;
}

export interface NPCWriteInput {
  name: string;
  role: string;
  visibility?: string;
  voice: NPCVoiceConfig;
  relationships: string[];
  public_knowledge: string;
  dm_only_notes: string;
  disposition?: string | null;
  resistance?: string | null;
  social_stats?: Record<string, number>;
  roleplay_posture?: string;
}

export interface NPCSummary {
  slug: string;
  name: string;
  role: string;
  visibility: string;
  voice: NPCVoiceConfig;
  disposition?: string | null;
  resistance?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NPCDetail extends NPCSummary {
  relationships: string[];
  public_knowledge: string;
  dm_only_notes: string;
  social_stats?: Record<string, number>;
  roleplay_posture?: string;
  markdown: string;
}

export interface NPCDifficultyPreviewRequest {
  disposition: string;
  resistance: string;
  social_stats?: Record<string, number>;
}

export interface NPCDifficultyPreviewResponse {
  disposition: string;
  resistance: string;
  dc: number | null;
  social_stats: Record<string, number>;
  roleplay_posture: string;
}

export interface PlotThreadWriteInput {
  title: string;
  status: string;
  visibility?: string;
  what_happened: string;
  active_tensions: string;
  what_might_happen: string;
  dm_only_notes: string;
}

export interface PlotThreadSummary {
  slug: string;
  title: string;
  status: string;
  visibility: string;
  created_at: string;
  updated_at: string;
}

export interface PlotThreadDetail extends PlotThreadSummary {
  what_happened: string;
  active_tensions: string;
  what_might_happen: string;
  dm_only_notes: string;
  markdown: string;
}

export type StatValue = number | string | boolean | null;

export interface PCWriteInput {
  name: string;
  active?: boolean;
  level?: number | null;
  hp_current?: number | null;
  hp_max?: number | null;
  stats?: Record<string, StatValue>;
  resources?: Record<string, StatValue>;
  statuses?: string[];
  inventory?: string;
  notes?: string;
  dm_only_notes?: string;
}

export interface PCSummary {
  slug: string;
  name: string;
  active: boolean;
  level: number | null;
  hp_current: number | null;
  hp_max: number | null;
  statuses: string[];
  created_at: string;
  updated_at: string;
}

export interface PCDetail extends PCSummary {
  stats: Record<string, StatValue>;
  resources: Record<string, StatValue>;
  inventory: string;
  notes: string;
  dm_only_notes: string;
  markdown: string;
}

export type AdHocKind = "pc" | "npc";

export interface AdHocCharacterRequest {
  kind: AdHocKind;
  name?: string | null;
}

export interface AdHocTableRollResponse {
  table_id: string;
  table_name: string;
  category: string;
  dice: string;
  total: number;
  result: string;
  effect: string | null;
  roll: DiceRollResponse;
}

export interface AdHocCharacterResponse {
  scratch_id: string;
  kind: AdHocKind;
  name: string;
  system_profile_id: string;
  stats: Record<string, StatValue>;
  hp_current: number | null;
  hp_max: number | null;
  traits: string[];
  statuses: string[];
  stat_rolls: Record<string, DiceRollResponse>;
  table_rolls: AdHocTableRollResponse[];
}

export interface AdHocPromoteRequest {
  kind: AdHocKind;
  name: string;
  hp_current?: number | null;
  hp_max?: number | null;
  stats?: Record<string, StatValue>;
  traits?: string[];
  statuses?: string[];
  notes?: string;
  role?: string;
}

export interface AdHocPromoteResponse {
  kind: AdHocKind;
  slug: string;
  name: string;
  pc: PCDetail | null;
  npc: NPCDetail | null;
}

export interface CredentialsConfigured {
  providers: Record<string, boolean>;
  api_bases?: Record<string, string>;
}

export interface CredentialsTestResponse {
  ok: boolean;
  provider: string;
  detail: string | null;
}

export const CREDENTIAL_PROVIDERS: Array<{
  id: string;
  label: string;
  hint: string;
  supportsApiBase?: boolean;
}> = [
  {
    id: "openai",
    label: "OpenAI",
    hint: "sk-...",
  },
  {
    id: "anthropic",
    label: "Anthropic",
    hint: "sk-ant-...",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    hint: "sk-or-...",
  },
  {
    id: "gemini",
    label: "Gemini",
    hint: "AIza...",
  },
  {
    id: "custom-openai-compatible",
    label: "Custom OpenAI-compatible",
    hint: "API key + custom api_base URL",
    supportsApiBase: true,
  },
  {
    id: "elevenlabs",
    label: "ElevenLabs",
    hint: "sk_...",
  },
];

export interface OllamaModel {
  name: string;
  size: number | null;
  digest: string | null;
}

export interface OllamaStatus {
  available: boolean;
  base_url: string;
}

export interface OllamaPullProgress {
  status: string;
  completed?: number;
  total?: number;
  percent?: number;
  digest?: string;
  done?: boolean;
  model?: string;
  error?: string;
}

export interface LLMTaskPreset {
  cloud: string;
  local: string;
  alternatives: string[];
}

export type LLMMode = "cloud" | "local";

export type LLMTaskTier = "npc_dialogue" | "synthesis" | "embeddings";

export interface LLMConfigResponse {
  mode: string;
  api_base: string | null;
  ollama_base_url?: string;
  presets: Record<string, LLMTaskPreset>;
  global_overrides: Record<string, string>;
  profile_overrides: Record<string, Record<string, string>>;
}

export interface LLMConfigUpdate {
  mode?: LLMMode | null;
  api_base?: string | null;
  ollama_base_url?: string | null;
  global_overrides?: Partial<Record<LLMTaskTier, string>> | null;
  profile_overrides?: Record<string, Partial<Record<LLMTaskTier, string>>> | null;
}

export type TTSSettingSource = "gui" | "env" | "unset";

export interface TTSConfigResponse {
  local_tts_url: string | null;
  piper_model: string | null;
  local_tts_url_source: TTSSettingSource;
  piper_model_source: TTSSettingSource;
}

export interface TTSConfigUpdate {
  local_tts_url?: string | null;
  piper_model?: string | null;
}

export interface DieRoll {
  sides: number;
  value: number;
  kept: boolean;
  dropped: boolean;
  exploded: boolean;
  is_crit: boolean;
  is_fumble: boolean;
}

export interface DiceTermResult {
  sign: 1 | -1;
  kind: "dice" | "modifier";
  count?: number | null;
  sides?: number | null;
  keep_drop?: string | null;
  exploding: boolean;
  rolls: DieRoll[];
  value?: number | null;
  subtotal: number;
}

export interface DiceRollRequest {
  expression: string;
  label?: string | null;
  campaign_id?: string | null;
  session_id?: string | null;
  append_to_session?: boolean;
}

export interface DiceRollResponse {
  expression: string;
  label?: string | null;
  terms: DiceTermResult[];
  rolls: DieRoll[];
  modifier: number;
  total: number;
  appended_to_session: boolean;
}

export interface DiceAppendRequest {
  campaign_id: string;
  session_id: string;
  roll: DiceRollResponse;
}

export type BestiarySource = "system_profile" | "override" | "campaign";

export interface BestiaryEntryWrite {
  slug?: string | null;
  name: string;
  role?: string;
  threat_value?: number;
  max_hp: number;
  hp_dice?: string | null;
  defense?: string | number | null;
  attacks?: string[];
  stats?: Record<string, unknown>;
  tags?: string[];
  notes?: string;
}

export interface BestiaryEntryDetail {
  id: string;
  slug: string;
  name: string;
  role: string;
  threat_value: number;
  max_hp: number;
  hp_dice: string | null;
  defense: string | number | null;
  attacks: string[];
  stats: Record<string, unknown>;
  tags: string[];
  notes: string;
  source: BestiarySource;
  markdown: string;
}

export interface BestiaryDraftRequest {
  prompt: string;
  use_rulebooks?: boolean;
  model?: string | null;
}

export interface BestiaryDraftResponse {
  draft: BestiaryEntryWrite;
  rulebook_citations: string[];
}

export type {
  AdventureBeat,
  AdventureRailDetail,
  AdventureRailExtractRequest,
  AdventureRailSnapshot,
  AdventureRailWrite,
  OffScriptDetection,
} from "./railTypes";
