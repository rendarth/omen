import { useCallback, useEffect, useState } from "react";
import {
  BestiaryEntryDetail,
  CampaignCreateInput,
  CampaignDetail,
  CampaignSummary,
  CampaignUpdateInput,
  NPCSummary,
  PCSummary,
  PlotThreadSummary,
  QuestSummary,
  SessionSummary,
  SystemProfile,
  createCampaign,
  getCampaign,
  listBestiary,
  listCampaigns,
  listNPCs,
  listPCs,
  listPlotThreads,
  listQuests,
  listSessions,
  listSystemProfiles,
  switchCampaignSystemProfile,
  updateCampaign,
} from "../api";
import { applyTheme, resetTheme } from "../theme";
import { resolveTerms } from "../terminology";

export type WorkspaceSection =
  | "overview"
  | "sessions"
  | "pcs"
  | "npcs"
  | "threads"
  | "quests"
  | "adhoc"
  | "bestiary"
  | "encounters"
  | "rail"
  | "profile"
  | "sourcebooks"
  | "settings"
  | "ollama";

async function fetchCampaignsAndActive(selectSlug?: string) {
  const items = await listCampaigns();
  const targetSlug = selectSlug ?? items[0]?.slug;
  const detail = targetSlug ? await getCampaign(targetSlug) : null;
  return { items, detail };
}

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
  const [initialSessionSlug, setInitialSessionSlug] = useState<string | null>(
    null
  );
  const [initialEntitySlug, setInitialEntitySlug] = useState<string | null>(
    null
  );
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [npcs, setNpcs] = useState<NPCSummary[]>([]);
  const [pcs, setPcs] = useState<PCSummary[]>([]);
  const [threads, setThreads] = useState<PlotThreadSummary[]>([]);
  const [quests, setQuests] = useState<QuestSummary[]>([]);
  const [bestiary, setBestiary] = useState<BestiaryEntryDetail[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingProfileId, setPendingProfileId] = useState<string | null>(null);
  const [switchingProfile, setSwitchingProfile] = useState(false);
  const [switchProfileError, setSwitchProfileError] = useState<string | null>(
    null
  );
  const [pendingCampaignSlug, setPendingCampaignSlug] = useState<string | null>(
    null
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [liveMode, setLiveMode] = useState(false);

  const loadCampaignLedger = useCallback(async (slug: string) => {
    try {
      const [
        sessionItems,
        npcItems,
        pcItems,
        threadItems,
        questItems,
        bestiaryItems,
      ] = await Promise.all([
        listSessions(slug),
        listNPCs(slug),
        listPCs(slug).catch(() => []),
        listPlotThreads(slug),
        listQuests(slug).catch(() => []),
        listBestiary(slug).catch(() => []),
      ]);
      setSessions(sessionItems);
      setNpcs(npcItems);
      setPcs(pcItems);
      setThreads(threadItems);
      setQuests(questItems);
      setBestiary(bestiaryItems);
    } catch {
      // Non-fatal: ledger counts remain empty if endpoint is unavailable
    }
  }, []);

  const applyCampaignLoad = useCallback(
    (items: CampaignSummary[], detail: CampaignDetail | null) => {
      setCampaigns(items);
      setActiveCampaign(detail);
      if (detail) {
        void loadCampaignLedger(detail.slug);
      }
    },
    [loadCampaignLedger]
  );

  async function refreshCampaigns(selectSlug?: string) {
    setLoadingList(true);
    try {
      const { items, detail } = await fetchCampaignsAndActive(selectSlug);
      applyCampaignLoad(items, detail);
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
        if (!cancelled) applyCampaignLoad(items, detail);
      })
      .catch((err) => {
        if (!cancelled) {
          const defaultTerms = resolveTerms(undefined);
          setError(
            err instanceof Error
              ? err.message
              : `Failed to load ${defaultTerms.campaign} list`
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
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
  }, [applyCampaignLoad]);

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

  const pendingCampaign = pendingCampaignSlug
    ? (campaigns.find((c) => c.slug === pendingCampaignSlug) ?? null)
    : null;

  useEffect(() => {
    if (activeProfile) {
      applyTheme(activeProfile.resolved_theme, activeProfile.polarity);
    } else {
      resetTheme();
    }
  }, [activeProfile]);

  async function selectCampaign(slug: string) {
    setError(null);
    setCreating(false);
    setInitialSessionSlug(null);
    setInitialEntitySlug(null);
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
  async function create(input: CampaignCreateInput): Promise<boolean> {
    setError(null);
    try {
      const created = await createCampaign(input);
      setCreating(false);
      if (created.initial_session_slug) {
        setInitialSessionSlug(created.initial_session_slug);
        setSection("sessions");
      } else {
        setInitialSessionSlug(null);
        setSection("overview");
      }
      await refreshCampaigns(created.slug);
      return true;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to create ${terms.campaign}`
      );
      return false;
    }
  }

  /** Creates a campaign + Session 0 on disk while keeping the wizard open for Step 3. */
  async function createCampaignDraft(
    input: CampaignCreateInput
  ): Promise<CampaignDetail | null> {
    setError(null);
    try {
      const created = await createCampaign(input);
      return created;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to create ${terms.campaign}`
      );
      return null;
    }
  }

  /** Completes the wizard and hands off directly to Session 0. */
  async function finishCampaignWizard(created: CampaignDetail): Promise<void> {
    setCreating(false);
    if (created.initial_session_slug) {
      setInitialSessionSlug(created.initial_session_slug);
      setSection("sessions");
    } else {
      setInitialSessionSlug(null);
      setSection("overview");
    }
    await refreshCampaigns(created.slug);
  }

  async function updateActiveCampaign(
    patch: CampaignUpdateInput
  ): Promise<CampaignDetail | null> {
    if (!activeCampaign) return null;
    setError(null);
    try {
      const updated = await updateCampaign(activeCampaign.slug, patch);
      setActiveCampaign(updated);
      setCampaigns((prev) =>
        prev.map((c) =>
          c.slug === updated.slug
            ? {
                ...c,
                name: updated.name,
                description: updated.description,
                default_tone: updated.default_tone,
                synthesis_agents: updated.synthesis_agents,
              }
            : c
        )
      );
      return updated;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to update ${terms.campaign}`
      );
      return null;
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

  function requestCampaignSwitch(slug: string) {
    if (activeCampaign && slug !== activeCampaign.slug) {
      setPendingCampaignSlug(slug);
    } else if (!activeCampaign) {
      void selectCampaign(slug);
    }
  }

  async function confirmCampaignSwitch() {
    if (!pendingCampaignSlug) return;
    const slug = pendingCampaignSlug;
    setPendingCampaignSlug(null);
    await selectCampaign(slug);
  }

  function cancelCampaignSwitch() {
    setPendingCampaignSlug(null);
  }

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((open) => !open);
  }, []);

  const toggleLiveMode = useCallback(() => {
    setLiveMode((live) => !live);
  }, []);

  function openSection(next: WorkspaceSection, entitySlug?: string) {
    setCreating(false);
    setInitialSessionSlug(next === "sessions" ? (entitySlug ?? null) : null);
    setInitialEntitySlug(entitySlug ?? null);
    setSection(next);
  }

  return {
    campaigns,
    terms,
    systemProfiles,
    activeCampaign,
    activeProfile,
    pendingProfile,
    pendingCampaign,
    section,
    sidebarOpen,
    liveMode,
    initialSessionSlug,
    initialEntitySlug,
    sessions,
    npcs,
    pcs,
    threads,
    quests,
    bestiary,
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
    createCampaignDraft,
    finishCampaignWizard,
    updateActiveCampaign,
    requestProfileSwitch,
    cancelProfileSwitch,
    confirmProfileSwitch,
    requestCampaignSwitch,
    cancelCampaignSwitch,
    confirmCampaignSwitch,
    toggleSidebar,
    toggleLiveMode,
  };
}

export type CampaignWorkspace = ReturnType<typeof useCampaignWorkspace>;
