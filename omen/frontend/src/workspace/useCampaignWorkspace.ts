import { useEffect, useState } from "react";
import {
  CampaignDetail,
  CampaignSummary,
  NPCSummary,
  PlotThreadSummary,
  SessionSummary,
  SystemProfile,
  createCampaign,
  getCampaign,
  listCampaigns,
  listNPCs,
  listPlotThreads,
  listSessions,
  listSystemProfiles,
  switchCampaignSystemProfile,
} from "../api";
import { applyTheme, resetTheme } from "../theme";
import { resolveTerms } from "../terminology";

export type WorkspaceSection =
  | "overview"
  | "sessions"
  | "npcs"
  | "threads"
  | "profile";

/**
 * All campaign-level state and actions for the app shell: the campaign list,
 * the active campaign and its ledger, system profiles, and the profile-switch
 * flow. Components stay presentational and call these actions.
 */
export function useCampaignWorkspace() {
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [systemProfiles, setSystemProfiles] = useState<SystemProfile[]>([]);
  const [activeCampaign, setActiveCampaign] = useState<CampaignDetail | null>(
    null
  );
  const [section, setSection] = useState<WorkspaceSection>("overview");
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [npcs, setNpcs] = useState<NPCSummary[]>([]);
  const [threads, setThreads] = useState<PlotThreadSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingProfileId, setPendingProfileId] = useState<string | null>(null);
  const [switchingProfile, setSwitchingProfile] = useState(false);
  const [switchProfileError, setSwitchProfileError] = useState<string | null>(
    null
  );

  async function loadCampaignLedger(slug: string) {
    try {
      const [sessionItems, npcItems, threadItems] = await Promise.all([
        listSessions(slug),
        listNPCs(slug),
        listPlotThreads(slug),
      ]);
      setSessions(sessionItems);
      setNpcs(npcItems);
      setThreads(threadItems);
    } catch {
      // Non-fatal: ledger counts remain empty if endpoint is unavailable
    }
  }

  async function fetchCampaignsAndActive(selectSlug?: string) {
    const items = await listCampaigns();
    const targetSlug = selectSlug ?? items[0]?.slug;
    const detail = targetSlug ? await getCampaign(targetSlug) : null;
    return { items, detail };
  }

  async function refreshCampaigns(selectSlug?: string) {
    setLoadingList(true);
    try {
      const { items, detail } = await fetchCampaignsAndActive(selectSlug);
      setCampaigns(items);
      setActiveCampaign(detail);
      if (detail) {
        void loadCampaignLedger(detail.slug);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to load ${terms.campaign} list`
      );
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void fetchCampaignsAndActive()
      .then(({ items, detail }) => {
        if (cancelled) return;
        setCampaigns(items);
        setActiveCampaign(detail);
        if (detail) {
          void loadCampaignLedger(detail.slug);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : `Failed to load ${terms.campaign} list`
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingList(false);
        }
      });
    void listSystemProfiles()
      .then((profiles) => {
        if (!cancelled) setSystemProfiles(profiles);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load system profiles"
          );
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only load; terms.campaign is only used in fallback error text
  }, []);

  const activeProfile = activeCampaign
    ? (systemProfiles.find((p) => p.id === activeCampaign.system_profile) ??
      null)
    : null;

  // Single derivation of the active profile's terminology; App feeds this into
  // TerminologyContext.Provider and hook-level error messages use it directly.
  const terms = resolveTerms(activeProfile?.terminology);

  const pendingProfile = pendingProfileId
    ? (systemProfiles.find((p) => p.id === pendingProfileId) ?? null)
    : null;

  useEffect(() => {
    if (activeProfile) {
      applyTheme(activeProfile.resolved_theme);
    } else {
      resetTheme();
    }
  }, [activeProfile]);

  async function selectCampaign(slug: string) {
    setError(null);
    setCreating(false);
    try {
      const detail = await getCampaign(slug);
      setActiveCampaign(detail);
      void loadCampaignLedger(detail.slug);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to open ${terms.campaign}`
      );
    }
  }

  /** Resolves true when the campaign was created and selected. */
  async function create(name: string, description: string): Promise<boolean> {
    setError(null);
    try {
      const created = await createCampaign({ name, description });
      setCreating(false);
      setSection("overview");
      await refreshCampaigns(created.slug);
      return true;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to create ${terms.campaign}`
      );
      return false;
    }
  }

  async function confirmProfileSwitch() {
    if (!activeCampaign || !pendingProfileId) return;
    setSwitchProfileError(null);
    setSwitchingProfile(true);
    try {
      const updated = await switchCampaignSystemProfile(
        activeCampaign.slug,
        pendingProfileId,
        true
      );
      setActiveCampaign(updated);
      setCampaigns((prev) =>
        prev.map((c) =>
          c.slug === updated.slug
            ? { ...c, system_profile: updated.system_profile }
            : c
        )
      );
      setPendingProfileId(null);
      setSwitchProfileError(null);
    } catch (err) {
      setSwitchProfileError(
        err instanceof Error ? err.message : "Failed to switch System Profile"
      );
    } finally {
      setSwitchingProfile(false);
    }
  }

  function requestProfileSwitch(profileId: string) {
    if (activeCampaign && profileId !== activeCampaign.system_profile) {
      setPendingProfileId(profileId);
    }
  }

  function cancelProfileSwitch() {
    setPendingProfileId(null);
    setSwitchProfileError(null);
  }

  function openSection(next: WorkspaceSection) {
    setCreating(false);
    setSection(next);
  }

  return {
    campaigns,
    terms,
    systemProfiles,
    activeCampaign,
    activeProfile,
    pendingProfile,
    section,
    sessions,
    npcs,
    threads,
    loadingList,
    creating,
    error,
    switchingProfile,
    switchProfileError,
    setSection,
    setCreating,
    reportError: setError,
    openSection,
    selectCampaign,
    create,
    requestProfileSwitch,
    cancelProfileSwitch,
    confirmProfileSwitch,
  };
}

export type CampaignWorkspace = ReturnType<typeof useCampaignWorkspace>;
