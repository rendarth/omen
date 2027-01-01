import { handleResponse } from "./http";
import type {
  CampaignSourcebookSummary,
  SourcebookSearchResult,
  SourcebookSummary,
} from "./types";

export async function listSourcebooks(): Promise<SourcebookSummary[]> {
  const res = await fetch("/api/sourcebooks");
  return handleResponse<SourcebookSummary[]>(res);
}

export async function uploadSourcebook(
  file: File,
  tags: string[] = [],
  campaignSlug?: string
): Promise<SourcebookSummary> {
  const form = new FormData();
  form.append("file", file);
  for (const tag of tags) {
    form.append("tags", tag);
  }
  if (campaignSlug) {
    form.append("campaign_slug", campaignSlug);
  }
  const res = await fetch("/api/sourcebooks", {
    method: "POST",
    body: form,
  });
  return handleResponse<SourcebookSummary>(res);
}

export async function updateSourcebookTags(
  sourcebookId: string,
  tags: string[]
): Promise<SourcebookSummary> {
  const res = await fetch(
    `/api/sourcebooks/${encodeURIComponent(sourcebookId)}/tags`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags }),
    }
  );
  return handleResponse<SourcebookSummary>(res);
}

export async function resyncSourcebook(
  sourcebookId: string,
  campaignSlug?: string
): Promise<SourcebookSummary> {
  const params = campaignSlug
    ? `?campaign_slug=${encodeURIComponent(campaignSlug)}`
    : "";
  const res = await fetch(
    `/api/sourcebooks/${encodeURIComponent(sourcebookId)}/resync${params}`,
    { method: "POST" }
  );
  return handleResponse<SourcebookSummary>(res);
}

export async function deleteSourcebook(sourcebookId: string): Promise<void> {
  const res = await fetch(
    `/api/sourcebooks/${encodeURIComponent(sourcebookId)}`,
    { method: "DELETE" }
  );
  await handleResponse<void>(res);
}

export async function searchSourcebooks(
  query: string,
  limit = 8
): Promise<SourcebookSearchResult[]> {
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  const res = await fetch(`/api/sourcebooks/search?${params.toString()}`);
  return handleResponse<SourcebookSearchResult[]>(res);
}

export async function listProfileSourcebooks(
  profileId: string
): Promise<SourcebookSummary[]> {
  const res = await fetch(
    `/api/system-profiles/${encodeURIComponent(profileId)}/sourcebooks`
  );
  return handleResponse<SourcebookSummary[]>(res);
}

export async function attachSourcebookToProfile(
  profileId: string,
  sourcebookId: string
): Promise<SourcebookSummary> {
  const res = await fetch(
    `/api/system-profiles/${encodeURIComponent(profileId)}/sourcebooks/${encodeURIComponent(sourcebookId)}`,
    { method: "POST" }
  );
  return handleResponse<SourcebookSummary>(res);
}

export async function detachSourcebookFromProfile(
  profileId: string,
  sourcebookId: string
): Promise<void> {
  const res = await fetch(
    `/api/system-profiles/${encodeURIComponent(profileId)}/sourcebooks/${encodeURIComponent(sourcebookId)}`,
    { method: "DELETE" }
  );
  await handleResponse<void>(res);
}

export async function listCampaignSourcebooks(
  slug: string
): Promise<CampaignSourcebookSummary[]> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(slug)}/sourcebooks`
  );
  return handleResponse<CampaignSourcebookSummary[]>(res);
}

export async function attachSourcebookToCampaign(
  slug: string,
  sourcebookId: string
): Promise<SourcebookSummary> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(slug)}/sourcebooks/${encodeURIComponent(sourcebookId)}`,
    { method: "POST" }
  );
  return handleResponse<SourcebookSummary>(res);
}

export async function detachSourcebookFromCampaign(
  slug: string,
  sourcebookId: string
): Promise<void> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(slug)}/sourcebooks/${encodeURIComponent(sourcebookId)}`,
    { method: "DELETE" }
  );
  await handleResponse<void>(res);
}

export async function searchCampaignSourcebooks(
  slug: string,
  query: string,
  limit = 8
): Promise<SourcebookSearchResult[]> {
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(slug)}/sourcebooks/search?${params.toString()}`
  );
  return handleResponse<SourcebookSearchResult[]>(res);
}
