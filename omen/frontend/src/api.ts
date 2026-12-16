export interface CampaignSummary {
  slug: string;
  name: string;
  description: string;
  system_profile: string;
  created_at: string;
}

export interface CampaignDetail extends CampaignSummary {
  markdown: string;
}

export interface CampaignCreateInput {
  name: string;
  description: string;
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
}

export interface RulebookSummary {
  id: string;
  system_profile: string;
  filename: string;
  content_type: string;
  chunk_count: number;
  created_at: string;
}

export interface RulebookSearchResult {
  rulebook_id: string;
  filename: string;
  page: number | null;
  chunk_index: number;
  content: string;
  score: number;
}

export interface SessionWriteInput {
  title: string;
  session_number: number | null;
  visibility?: string;
  prep: string;
  play_log: string;
  recap: string;
  dm_only_notes: string;
}

export interface SessionSummary {
  slug: string;
  title: string;
  session_number: number | null;
  visibility: string;
  created_at: string;
  updated_at: string;
}

export interface SessionDetail extends SessionSummary {
  prep: string;
  play_log: string;
  recap: string;
  dm_only_notes: string;
  markdown: string;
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
}

export interface NPCSummary {
  slug: string;
  name: string;
  role: string;
  visibility: string;
  voice: NPCVoiceConfig;
  created_at: string;
  updated_at: string;
}

export interface NPCDetail extends NPCSummary {
  relationships: string[];
  public_knowledge: string;
  dm_only_notes: string;
  markdown: string;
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

async function assertOk(response: Response): Promise<void> {
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { detail?: string };
      if (body.detail) {
        detail = body.detail;
      }
    } catch {
      // ignore JSON parse failure on error responses
    }
    throw new Error(detail);
  }
}

async function handleResponse<T>(response: Response): Promise<T> {
  await assertOk(response);
  if (response.status === 204) {
    return undefined as unknown as T;
  }
  return (await response.json()) as T;
}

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
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) detail = String(data.detail);
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let model = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      const line = part
        .split("\n")
        .find((entry) => entry.startsWith("data: "));
      if (!line) continue;
      const payload = JSON.parse(line.slice(6)) as {
        token?: string;
        audio?: DialogueAudioChunk;
        audio_error?: string;
        done?: boolean;
        model?: string;
        error?: string;
      };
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
    }
  }
  return model;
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
