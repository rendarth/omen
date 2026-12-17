import { assertOk, handleResponse, readSseEvents } from "./api/http";
import type {
  CampaignCreateInput,
  CampaignDetail,
  CampaignSummary,
  CredentialsConfigured,
  CredentialsTestResponse,
  DiceAppendRequest,
  DiceRollRequest,
  DiceRollResponse,
  EffectiveLLMConfig,
  GenerateNextSessionInput,
  LLMConfigResponse,
  LLMConfigUpdate,
  NPCDetail,
  NPCDifficultyPreviewRequest,
  NPCDifficultyPreviewResponse,
  NPCSummary,
  NPCWriteInput,
  OllamaModel,
  OllamaPullProgress,
  OllamaStatus,
  PCDetail,
  PCSummary,
  PCWriteInput,
  PlotThreadDetail,
  PlotThreadSummary,
  PlotThreadWriteInput,
  RulebookSearchResult,
  RulebookSummary,
  SessionDetail,
  SessionSummary,
  SessionWriteInput,
  SystemProfile,
  TTSConfigResponse,
  TTSConfigUpdate,
} from "./api/types";

export * from "./api/types";

export async function listCampaigns(): Promise<CampaignSummary[]> {
  const res = await fetch("/api/campaigns");
  return handleResponse<CampaignSummary[]>(res);
}

export async function createCampaign(
  input: CampaignCreateInput
): Promise<CampaignDetail> {
  const res = await fetch("/api/campaigns", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return handleResponse<CampaignDetail>(res);
}

export async function getCampaign(slug: string): Promise<CampaignDetail> {
  const res = await fetch(`/api/campaigns/${encodeURIComponent(slug)}`);
  return handleResponse<CampaignDetail>(res);
}

export async function listSystemProfiles(): Promise<SystemProfile[]> {
  const res = await fetch("/api/system-profiles");
  return handleResponse<SystemProfile[]>(res);
}

export async function getEffectiveLlmConfig(
  systemProfile: string
): Promise<EffectiveLLMConfig> {
  const params = new URLSearchParams({ system_profile: systemProfile });
  const res = await fetch(
    `/api/llm/config/effective?${params.toString()}`
  );
  return handleResponse<EffectiveLLMConfig>(res);
}

export async function getLlmConfig(): Promise<LLMConfigResponse> {
  const res = await fetch("/api/llm/config");
  return handleResponse<LLMConfigResponse>(res);
}

export async function updateLlmConfig(
  payload: LLMConfigUpdate
): Promise<LLMConfigResponse> {
  const res = await fetch("/api/llm/config", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleResponse<LLMConfigResponse>(res);
}

export async function getTtsConfig(): Promise<TTSConfigResponse> {
  const res = await fetch("/api/tts/config");
  return handleResponse<TTSConfigResponse>(res);
}

export async function updateTtsConfig(
  payload: TTSConfigUpdate
): Promise<TTSConfigResponse> {
  const res = await fetch("/api/tts/config", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleResponse<TTSConfigResponse>(res);
}

export async function clearTtsConfig(): Promise<TTSConfigResponse> {
  const res = await fetch("/api/tts/config", {
    method: "DELETE",
  });
  return handleResponse<TTSConfigResponse>(res);
}

export async function switchCampaignSystemProfile(
  slug: string,
  systemProfile: string,
  confirmed: boolean
): Promise<CampaignDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(slug)}/system-profile`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_profile: systemProfile,
        confirmed,
      }),
    }
  );
  return handleResponse<CampaignDetail>(res);
}

export async function listRulebooks(
  profileId: string
): Promise<RulebookSummary[]> {
  const res = await fetch(
    `/api/system-profiles/${encodeURIComponent(profileId)}/rulebooks`
  );
  return handleResponse<RulebookSummary[]>(res);
}

export async function uploadRulebook(
  profileId: string,
  file: File
): Promise<RulebookSummary> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(
    `/api/system-profiles/${encodeURIComponent(profileId)}/rulebooks`,
    {
      method: "POST",
      body: form,
    }
  );
  return handleResponse<RulebookSummary>(res);
}

export async function deleteRulebook(
  profileId: string,
  rulebookId: string
): Promise<void> {
  const res = await fetch(
    `/api/system-profiles/${encodeURIComponent(profileId)}/rulebooks/${encodeURIComponent(rulebookId)}`,
    { method: "DELETE" }
  );
  await handleResponse<void>(res);
}

export async function searchRulebooks(
  profileId: string,
  query: string,
  limit = 8
): Promise<RulebookSearchResult[]> {
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  const res = await fetch(
    `/api/system-profiles/${encodeURIComponent(profileId)}/rulebooks/search?${params.toString()}`
  );
  return handleResponse<RulebookSearchResult[]>(res);
}

// --- Campaign Entities Generic Client ---

function createEntityClient<TSummary, TDetail, TWrite>(resource: string) {
  const baseUrl = (campaignSlug: string) =>
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/${resource}`;

  return {
    async list(campaignSlug: string): Promise<TSummary[]> {
      const res = await fetch(baseUrl(campaignSlug));
      return handleResponse<TSummary[]>(res);
    },
    async create(campaignSlug: string, input: TWrite): Promise<TDetail> {
      const res = await fetch(baseUrl(campaignSlug), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      return handleResponse<TDetail>(res);
    },
    async get(campaignSlug: string, entitySlug: string): Promise<TDetail> {
      const res = await fetch(
        `${baseUrl(campaignSlug)}/${encodeURIComponent(entitySlug)}`
      );
      return handleResponse<TDetail>(res);
    },
    async update(
      campaignSlug: string,
      entitySlug: string,
      input: TWrite
    ): Promise<TDetail> {
      const res = await fetch(
        `${baseUrl(campaignSlug)}/${encodeURIComponent(entitySlug)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        }
      );
      return handleResponse<TDetail>(res);
    },
    async remove(campaignSlug: string, entitySlug: string): Promise<void> {
      const res = await fetch(
        `${baseUrl(campaignSlug)}/${encodeURIComponent(entitySlug)}`,
        { method: "DELETE" }
      );
      await handleResponse<void>(res);
    },
  };
}

const sessionClient = createEntityClient<
  SessionSummary,
  SessionDetail,
  SessionWriteInput
>("sessions");
const npcClient = createEntityClient<NPCSummary, NPCDetail, NPCWriteInput>(
  "npcs"
);
const plotThreadClient = createEntityClient<
  PlotThreadSummary,
  PlotThreadDetail,
  PlotThreadWriteInput
>("plot-threads");
const pcClient = createEntityClient<PCSummary, PCDetail, PCWriteInput>("pcs");

export const listSessions = sessionClient.list;
export const createSession = sessionClient.create;
export const getSession = sessionClient.get;
export const updateSession = sessionClient.update;
export const deleteSession = sessionClient.remove;

export const listNPCs = npcClient.list;
export const createNPC = npcClient.create;
export const getNPC = npcClient.get;
export const updateNPC = npcClient.update;
export const deleteNPC = npcClient.remove;

export async function previewNpcDifficulty(
  campaignSlug: string,
  payload: NPCDifficultyPreviewRequest
): Promise<NPCDifficultyPreviewResponse> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/npcs/difficulty-preview`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse<NPCDifficultyPreviewResponse>(res);
}

export const listPlotThreads = plotThreadClient.list;
export const createPlotThread = plotThreadClient.create;
export const getPlotThread = plotThreadClient.get;
export const updatePlotThread = plotThreadClient.update;
export const deletePlotThread = plotThreadClient.remove;

export async function listPCs(
  campaignSlug: string,
  options?: { activeOnly?: boolean }
): Promise<PCSummary[]> {
  const query = options?.activeOnly ? "?active_only=true" : "";
  const resp = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/pcs${query}`
  );
  return handleResponse<PCSummary[]>(resp);
}
export const createPC = pcClient.create;
export const getPC = pcClient.get;
export const updatePC = pcClient.update;
export const deletePC = pcClient.remove;

export async function rollAdHocCharacter(
  campaignSlug: string,
  payload: import("./api/types").AdHocCharacterRequest
): Promise<import("./api/types").AdHocCharacterResponse> {
  const resp = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/adhoc/character`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse<import("./api/types").AdHocCharacterResponse>(resp);
}

export async function rollAdHocTable(
  campaignSlug: string,
  tableKey: string
): Promise<import("./api/types").AdHocTableRollResponse> {
  const resp = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/adhoc/table`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ table_key: tableKey }),
    }
  );
  return handleResponse<import("./api/types").AdHocTableRollResponse>(resp);
}

export async function promoteAdHocCharacter(
  campaignSlug: string,
  payload: import("./api/types").AdHocPromoteRequest
): Promise<import("./api/types").AdHocPromoteResponse> {
  const resp = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/adhoc/promote`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse<import("./api/types").AdHocPromoteResponse>(resp);
}

export interface DialogueTurn {
  role: "user" | "assistant";
  content: string;
}

export interface DialogueAudioChunk {
  seq: number;
  text: string;
  media_type: string;
  data_base64: string;
  provider: string;
  voice_id: string;
}

export interface StreamNPCDialogueOptions {
  streamAudio?: boolean;
  signal?: AbortSignal;
  onAudioChunk?: (chunk: DialogueAudioChunk) => void;
  onAudioError?: (message: string) => void;
}

export interface SynthesisResponse {
  target: string;
  model: string;
  content: string;
}

export async function streamNPCDialogue(
  campaignSlug: string,
  npcSlug: string,
  prompt: string,
  history: DialogueTurn[],
  onToken: (token: string) => void,
  options?: StreamNPCDialogueOptions
): Promise<string> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/npcs/${encodeURIComponent(npcSlug)}/dialogue`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        history,
        stream_audio: Boolean(options?.streamAudio),
      }),
      signal: options?.signal,
    }
  );
  if (!res.ok || !res.body) {
    await assertOk(res);
    throw new Error(`Request failed (${res.status})`);
  }
  let model = "";
  await readSseEvents<{
    token?: string;
    audio?: DialogueAudioChunk;
    audio_error?: string;
    done?: boolean;
    model?: string;
    error?: string;
  }>(res.body, (payload) => {
    if (payload.error) {
      throw new Error(payload.error);
    }
    if (payload.token) {
      onToken(payload.token);
    }
    if (payload.audio) {
      options?.onAudioChunk?.(payload.audio);
    }
    if (payload.audio_error) {
      options?.onAudioError?.(payload.audio_error);
    }
    if (payload.model) {
      model = payload.model;
    }
  });
  return model;
}

export async function generateNextSession(
  campaignSlug: string,
  input: GenerateNextSessionInput
): Promise<SessionDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/sessions/generate-next-session`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        previous_session_slug: input.previous_session_slug,
        model: input.model ?? null,
        instructions: input.instructions,
      }),
    }
  );
  return handleResponse<SessionDetail>(res);
}

export async function synthesizeSession(
  campaignSlug: string,
  sessionSlug: string,
  target: "prep" | "recap",
  instructions = ""
): Promise<SynthesisResponse> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/sessions/${encodeURIComponent(sessionSlug)}/synthesize`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target, instructions }),
    }
  );
  return handleResponse<SynthesisResponse>(res);
}

export async function synthesizePlotThread(
  campaignSlug: string,
  threadSlug: string,
  target = "what_might_happen",
  instructions = ""
): Promise<SynthesisResponse> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/plot-threads/${encodeURIComponent(threadSlug)}/synthesize`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target, instructions }),
    }
  );
  return handleResponse<SynthesisResponse>(res);
}

export async function listTTSProviders(): Promise<string[]> {
  const res = await fetch("/api/tts/providers");
  const data = await handleResponse<{ providers: string[] }>(res);
  return data.providers;
}

export async function getCredentials(): Promise<CredentialsConfigured> {
  const res = await fetch("/api/credentials");
  return handleResponse<CredentialsConfigured>(res);
}

export async function updateCredential(
  provider: string,
  key?: string | null,
  apiBase?: string | null
): Promise<CredentialsConfigured> {
  const payload: { key?: string | null; api_base?: string | null } = {};
  if (key !== undefined) {
    payload.key = key;
  }
  if (apiBase !== undefined) {
    payload.api_base = apiBase;
  }
  const res = await fetch(`/api/credentials/${encodeURIComponent(provider)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleResponse<CredentialsConfigured>(res);
}

export async function clearCredential(provider: string): Promise<void> {
  const res = await fetch(
    `/api/credentials/${encodeURIComponent(provider)}`,
    { method: "DELETE" }
  );
  await handleResponse<void>(res);
}

export async function testCredential(
  provider: string
): Promise<CredentialsTestResponse> {
  const res = await fetch(
    `/api/credentials/${encodeURIComponent(provider)}/test`,
    { method: "POST" }
  );
  return handleResponse<CredentialsTestResponse>(res);
}

export async function listOllamaModels(): Promise<OllamaModel[]> {
  const res = await fetch("/api/ollama/models");
  return handleResponse<OllamaModel[]>(res);
}

export async function pullOllamaModel(
  model: string,
  onProgress?: (event: OllamaPullProgress) => void
): Promise<void> {
  const res = await fetch("/api/ollama/models/pull", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model }),
  });
  await assertOk(res);
  if (!res.body) {
    return;
  }
  await readSseEvents<OllamaPullProgress>(res.body, (payload) => {
    if (payload.error) {
      throw new Error(payload.error);
    }
    onProgress?.(payload);
  });
}

export async function deleteOllamaModel(model: string): Promise<void> {
  const res = await fetch(
    `/api/ollama/models/${encodeURIComponent(model)}`,
    { method: "DELETE" }
  );
  await handleResponse<void>(res);
}

export async function getOllamaStatus(): Promise<OllamaStatus> {
  const res = await fetch("/api/ollama/status");
  return handleResponse<OllamaStatus>(res);
}

export async function assignOllamaTier(
  tier: string,
  model: string
): Promise<LLMConfigResponse> {
  const res = await fetch(`/api/ollama/tier/${encodeURIComponent(tier)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tier, model }),
  });
  return handleResponse<LLMConfigResponse>(res);
}

export async function rollDice(
  payload: DiceRollRequest
): Promise<DiceRollResponse> {
  const res = await fetch("/api/dice/roll", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleResponse<DiceRollResponse>(res);
}

export async function appendDiceRoll(
  payload: DiceAppendRequest
): Promise<DiceRollResponse> {
  const res = await fetch("/api/dice/append", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleResponse<DiceRollResponse>(res);
}
