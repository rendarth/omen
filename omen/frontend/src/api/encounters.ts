import { assertOk, handleResponse } from "./http";

export interface EncounterCombatant {
  instance_id: string;
  template_slug: string | null;
  label: string;
  role: string;
  threat_value: number;
  hp_current: number;
  hp_max: number;
  defense: string | number | null;
  attacks: string[];
  statuses: string[];
  initiative: number | null;
  stats: Record<string, unknown>;
  notes: string;
}

export interface EncounterWriteInput {
  name: string;
  difficulty: string;
  session_slug?: string | null;
  theme?: string | null;
  budget_target: number;
  budget_used: number;
  party_summary?: string;
  combatants: EncounterCombatant[];
  notes?: string;
}

export interface EncounterSummary {
  slug: string;
  name: string;
  difficulty: string;
  session_slug: string | null;
  theme: string | null;
  combatant_count: number;
  budget_target: number;
  budget_used: number;
}

export interface EncounterDetail extends EncounterSummary {
  party_summary: string;
  combatants: EncounterCombatant[];
  notes: string;
}

export interface EncounterGenerateRequest {
  difficulty: string;
  theme?: string | null;
  tags?: string[];
  allow_ai_fallback?: boolean;
  name?: string | null;
}

export interface EncounterGenerateResponse {
  name: string;
  difficulty: string;
  difficulty_label: string;
  theme: string | null;
  budget_target: number;
  budget_used: number;
  party_summary: string;
  active_pc_count: number;
  used_ai_fallback: boolean;
  combatants: EncounterCombatant[];
  notes: string;
}

export async function generateEncounter(
  campaignSlug: string,
  input: EncounterGenerateRequest
): Promise<EncounterGenerateResponse> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/encounters/generate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  return handleResponse<EncounterGenerateResponse>(res);
}

export async function listEncounters(
  campaignSlug: string,
  sessionSlug?: string
): Promise<EncounterSummary[]> {
  const qs = sessionSlug ? `?session_slug=${encodeURIComponent(sessionSlug)}` : "";
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/encounters${qs}`
  );
  return handleResponse<EncounterSummary[]>(res);
}

export async function getEncounter(
  campaignSlug: string,
  encounterSlug: string
): Promise<EncounterDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/encounters/${encodeURIComponent(encounterSlug)}`
  );
  return handleResponse<EncounterDetail>(res);
}

export async function createEncounter(
  campaignSlug: string,
  input: EncounterWriteInput
): Promise<EncounterDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/encounters`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  return handleResponse<EncounterDetail>(res);
}

export async function updateEncounter(
  campaignSlug: string,
  encounterSlug: string,
  input: EncounterWriteInput
): Promise<EncounterDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/encounters/${encodeURIComponent(encounterSlug)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  return handleResponse<EncounterDetail>(res);
}

export async function deleteEncounter(
  campaignSlug: string,
  encounterSlug: string
): Promise<void> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/encounters/${encodeURIComponent(encounterSlug)}`,
    { method: "DELETE" }
  );
  await assertOk(res);
}
