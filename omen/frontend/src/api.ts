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
