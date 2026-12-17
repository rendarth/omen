import { assertOk, handleResponse, readSseEvents } from "./api/http";
import type {
  BestiaryDraftRequest,
  BestiaryDraftResponse,
  BestiaryEntryDetail,
  BestiaryEntryWrite,
  BestiarySource,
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
  NPCSummary,
  NPCWriteInput,
  OllamaModel,
  OllamaPullProgress,
  OllamaStatus,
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

export const listPlotThreads = plotThreadClient.list;
export const createPlotThread = plotThreadClient.create;
export const getPlotThread = plotThreadClient.get;
export const updatePlotThread = plotThreadClient.update;
export const deletePlotThread = plotThreadClient.remove;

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

export interface BestiaryListFilters {
  q?: string;
  tag?: string;
  source?: BestiarySource;
  min_threat?: number;
  max_threat?: number;
}

export async function listBestiary(
  campaignSlug: string,
  filters?: BestiaryListFilters
): Promise<BestiaryEntryDetail[]> {
  const params = new URLSearchParams();
  if (filters?.q) params.set("q", filters.q);
  if (filters?.tag) params.set("tag", filters.tag);
  if (filters?.source) params.set("source", filters.source);
  if (filters?.min_threat !== undefined) params.set("min_threat", String(filters.min_threat));
  if (filters?.max_threat !== undefined) params.set("max_threat", String(filters.max_threat));
  const qs = params.toString();
  const url = `/api/campaigns/${encodeURIComponent(campaignSlug)}/bestiary${qs ? `?${qs}` : ""}`; // term-ok: REST API route path
  const res = await fetch(url);
  return handleResponse<BestiaryEntryDetail[]>(res);
}

export async function createBestiaryEntry(
  campaignSlug: string,
  payload: BestiaryEntryWrite
): Promise<BestiaryEntryDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/bestiary`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse<BestiaryEntryDetail>(res);
}

export async function updateBestiaryEntry(
  campaignSlug: string,
  entrySlug: string,
  payload: BestiaryEntryWrite
): Promise<BestiaryEntryDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/bestiary/${encodeURIComponent(entrySlug)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse<BestiaryEntryDetail>(res);
}

export async function deleteBestiaryEntry(
  campaignSlug: string,
  entrySlug: string
): Promise<void> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/bestiary/${encodeURIComponent(entrySlug)}`,
    { method: "DELETE" }
  );
  await assertOk(res);
}

export async function draftBestiaryEntry(
  campaignSlug: string,
  payload: BestiaryDraftRequest
): Promise<BestiaryDraftResponse> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/bestiary/draft`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse<BestiaryDraftResponse>(res);
}
