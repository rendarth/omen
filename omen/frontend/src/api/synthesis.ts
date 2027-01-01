import { handleResponse } from "./http";
import type {
  GenerateNextSessionInput,
  NPCWriteInput,
  OffScriptDetection,
  PlotThreadWriteInput,
  SessionDetail,
  ToneConfig,
} from "./types";

export interface QuestWriteInput {
  title: string;
  status: string;
  visibility?: string;
  objective: string;
  quest_giver: string;
  stakes_rewards: string;
  dm_only_notes: string;
}

export type QuestWrite = QuestWriteInput;

export interface QuestSummary {
  slug: string;
  title: string;
  status: string;
  visibility: string;
  quest_giver: string;
  created_at: string;
  updated_at: string;
}

export interface QuestDetail extends QuestSummary {
  objective: string;
  stakes_rewards: string;
  dm_only_notes: string;
  markdown: string;
}

export interface SynthesisResponse {
  target: string;
  model: string;
  content: string;
  agent_id?: string | null;
  off_script_detection?: OffScriptDetection | null;
}

export interface SynthesisOptions {
  model?: string | null;
  agent_id?: string | null;
  tone_override?: ToneConfig | null;
}

export interface SessionZeroHooksRequest {
  prompt?: string;
  agent_id?: string | null;
  tone_override?: ToneConfig | null;
  player_count?: number | null;
  quest_giver_name?: string;
  use_sourcebook?: boolean;
}

export interface SessionZeroHooksResponse {
  content: string;
  model: string;
  agent_id: string;
}

export interface StarterContentRequest {
  prompt?: string;
  agent_id?: string | null;
  tone_override?: ToneConfig | null;
  include_npcs?: boolean;
  include_quests?: boolean;
  include_plot_threads?: boolean;
  player_count?: number | null;
  quest_giver_name?: string;
  npc_disposition?: string | null;
  npc_resistance?: string | null;
  use_sourcebook?: boolean;
}

export interface StarterContentResponse {
  npcs: NPCWriteInput[];
  quests: QuestWriteInput[];
  plot_threads: PlotThreadWriteInput[];
  model: string;
  agent_id: string;
}

export type QuestThreadBuilderTarget = "quest" | "plot_thread";

export interface QuestThreadBuilderRequest {
  entity_kind: QuestThreadBuilderTarget;
  entity_slug?: string | null;
  session_slugs?: string[];
  milestone_goal?: string;
  tone_override?: ToneConfig | null;
  agent_id?: string | null;
}

export interface QuestThreadBuilderResponse {
  entity_kind: QuestThreadBuilderTarget;
  quest_draft?: QuestWrite | null;
  plot_thread_draft?: PlotThreadWriteInput | null;
  model: string;
  agent_id: string;
}

export async function checkSessionOffScript(
  campaignSlug: string,
  sessionSlug: string
): Promise<OffScriptDetection> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/sessions/${encodeURIComponent(sessionSlug)}/off-script-check`,
    { method: "POST" }
  );
  return handleResponse<OffScriptDetection>(res);
}

export async function generateNextSession(
  campaignSlug: string,
  input: GenerateNextSessionInput
): Promise<SessionDetail> {
  const body: Record<string, unknown> = {
    previous_session_slug: input.previous_session_slug,
    model: input.model ?? null,
    instructions: input.instructions,
  };
  if (input.agent_id !== undefined) {
    body.agent_id = input.agent_id;
  }
  if (input.tone_override !== undefined) {
    body.tone_override = input.tone_override;
  }
  if (input.tangent_mode !== undefined) {
    body.tangent_mode = input.tangent_mode;
  }
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/sessions/generate-next-session`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );
  return handleResponse<SessionDetail>(res);
}

function buildSynthesisBody(
  target: string,
  instructions: string,
  options?: SynthesisOptions
): Record<string, unknown> {
  const body: Record<string, unknown> = { target, instructions };
  if (options?.model !== undefined) body.model = options.model;
  if (options?.agent_id !== undefined) body.agent_id = options.agent_id;
  if (options?.tone_override !== undefined) {
    body.tone_override = options.tone_override;
  }
  return body;
}

export async function synthesizeSession(
  campaignSlug: string,
  sessionSlug: string,
  target: "prep" | "recap",
  instructions = "",
  options?: SynthesisOptions
): Promise<SynthesisResponse> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/sessions/${encodeURIComponent(sessionSlug)}/synthesize`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildSynthesisBody(target, instructions, options)),
    }
  );
  return handleResponse<SynthesisResponse>(res);
}

export async function synthesizePlotThread(
  campaignSlug: string,
  threadSlug: string,
  target = "what_might_happen",
  instructions = "",
  options?: SynthesisOptions
): Promise<SynthesisResponse> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/plot-threads/${encodeURIComponent(threadSlug)}/synthesize`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildSynthesisBody(target, instructions, options)),
    }
  );
  return handleResponse<SynthesisResponse>(res);
}

export async function synthesizeSessionZeroHooks(
  campaignSlug: string,
  payload: SessionZeroHooksRequest = {}
): Promise<SessionZeroHooksResponse> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/session-zero/hooks`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse<SessionZeroHooksResponse>(res);
}

export async function generateStarterContent(
  campaignSlug: string,
  payload: StarterContentRequest = {}
): Promise<StarterContentResponse> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/session-zero/starter-content`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse<StarterContentResponse>(res);
}

export async function buildQuestOrThread(
  campaignSlug: string,
  payload: QuestThreadBuilderRequest
): Promise<QuestThreadBuilderResponse> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/synthesis/builder`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse<QuestThreadBuilderResponse>(res);
}
