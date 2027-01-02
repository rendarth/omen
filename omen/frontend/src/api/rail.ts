import { handleResponse } from "./http";
import type {
  AdventureRailDetail,
  AdventureRailExtractRequest,
  AdventureRailWrite,
} from "./types";

export async function getAdventureRail(
  campaignSlug: string
): Promise<AdventureRailDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/adventure-rail`
  );
  return handleResponse<AdventureRailDetail>(res);
}

export async function createAdventureRail(
  campaignSlug: string,
  input: AdventureRailWrite
): Promise<AdventureRailDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/adventure-rail`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  return handleResponse<AdventureRailDetail>(res);
}

export async function updateAdventureRail(
  campaignSlug: string,
  input: AdventureRailWrite
): Promise<AdventureRailDetail> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/adventure-rail`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  return handleResponse<AdventureRailDetail>(res);
}

export async function extractAdventureRail(
  campaignSlug: string,
  input: AdventureRailExtractRequest
): Promise<AdventureRailWrite> {
  const res = await fetch(
    `/api/campaigns/${encodeURIComponent(campaignSlug)}/adventure-rail/extract`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  return handleResponse<AdventureRailWrite>(res);
}
