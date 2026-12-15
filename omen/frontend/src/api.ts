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
  prep: string;
  play_log: string;
  recap: string;
  dm_only_notes: string;
}

export interface SessionSummary {
  slug: string;
  title: string;
  session_number: number | null;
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
  voice: NPCVoiceConfig;
  relationships: string[];
  public_knowledge: string;
  dm_only_notes: string;
}

export interface NPCSummary {
  slug: string;
  name: string;
  role: string;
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
  what_happened: string;
  active_tensions: string;
  what_might_happen: string;
  dm_only_notes: string;
}

export interface PlotThreadSummary {
  slug: string;
  title: string;
  status: string;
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

async function handleResponse<T>(response: Response): Promise<T> {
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
  if (!res.ok) {
    await handleResponse<void>(res);
  }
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

// --- Sessions ---

export async function listSessions(
  campaignSlug: string
): Promise<SessionSummary[]> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/sessions`
  );
  return handleResponse<SessionSummary[]>(res);
}

export async function createSession(
  campaignSlug: string,
  input: SessionWriteInput
): Promise<SessionDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/sessions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  return handleResponse<SessionDetail>(res);
}

export async function getSession(
  campaignSlug: string,
  sessionSlug: string
): Promise<SessionDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/sessions/${encodeURIComponent(sessionSlug)}`
  );
  return handleResponse<SessionDetail>(res);
}

export async function updateSession(
  campaignSlug: string,
  sessionSlug: string,
  input: SessionWriteInput
): Promise<SessionDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/sessions/${encodeURIComponent(sessionSlug)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  return handleResponse<SessionDetail>(res);
}

export async function deleteSession(
  campaignSlug: string,
  sessionSlug: string
): Promise<void> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/sessions/${encodeURIComponent(sessionSlug)}`,
    { method: "DELETE" }
  );
  if (!res.ok) {
    await handleResponse<void>(res);
  }
}

// --- NPCs ---

export async function listNPCs(campaignSlug: string): Promise<NPCSummary[]> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/npcs`
  );
  return handleResponse<NPCSummary[]>(res);
}

export async function createNPC(
  campaignSlug: string,
  input: NPCWriteInput
): Promise<NPCDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/npcs`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  return handleResponse<NPCDetail>(res);
}

export async function getNPC(
  campaignSlug: string,
  npcSlug: string
): Promise<NPCDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/npcs/${encodeURIComponent(npcSlug)}`
  );
  return handleResponse<NPCDetail>(res);
}

export async function updateNPC(
  campaignSlug: string,
  npcSlug: string,
  input: NPCWriteInput
): Promise<NPCDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/npcs/${encodeURIComponent(npcSlug)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  return handleResponse<NPCDetail>(res);
}

export async function deleteNPC(
  campaignSlug: string,
  npcSlug: string
): Promise<void> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/npcs/${encodeURIComponent(npcSlug)}`,
    { method: "DELETE" }
  );
  if (!res.ok) {
    await handleResponse<void>(res);
  }
}

// --- Plot Threads ---

export async function listPlotThreads(
  campaignSlug: string
): Promise<PlotThreadSummary[]> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/plot-threads`
  );
  return handleResponse<PlotThreadSummary[]>(res);
}

export async function createPlotThread(
  campaignSlug: string,
  input: PlotThreadWriteInput
): Promise<PlotThreadDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/plot-threads`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  return handleResponse<PlotThreadDetail>(res);
}

export async function getPlotThread(
  campaignSlug: string,
  threadSlug: string
): Promise<PlotThreadDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/plot-threads/${encodeURIComponent(threadSlug)}`
  );
  return handleResponse<PlotThreadDetail>(res);
}

export async function updatePlotThread(
  campaignSlug: string,
  threadSlug: string,
  input: PlotThreadWriteInput
): Promise<PlotThreadDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/plot-threads/${encodeURIComponent(threadSlug)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  return handleResponse<PlotThreadDetail>(res);
}

export async function deletePlotThread(
  campaignSlug: string,
  threadSlug: string
): Promise<void> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/plot-threads/${encodeURIComponent(threadSlug)}`,
    { method: "DELETE" }
  );
  if (!res.ok) {
    await handleResponse<void>(res);
  }
}
