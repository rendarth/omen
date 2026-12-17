import { assertOk, handleResponse } from "./http";
import type {
  BestiaryDraftRequest,
  BestiaryDraftResponse,
  BestiaryEntryDetail,
  BestiaryEntryWrite,
  BestiarySource,
  DiceAppendRequest,
  DiceRollRequest,
  DiceRollResponse,
} from "./types";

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
