import { FormEvent, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Calendar,
  ChevronDown,
  Code2,
  FileText,
  GitBranch,
  Plus,
  SlidersHorizontal,
  Users,
} from "lucide-react";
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
} from "./api";
import { applyTheme, resetTheme } from "./theme";
import { resolveTerm } from "./terminology";
import { MarkdownProse } from "./MarkdownProse";
import { CampaignEntitiesPanel } from "./CampaignEntitiesPanel";
import { RulebookPanel } from "./RulebookPanel";

type WorkspaceSection = "overview" | "sessions" | "npcs" | "threads" | "profile";

export function App() {
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [systemProfiles, setSystemProfiles] = useState<SystemProfile[]>([]);
  const [activeCampaign, setActiveCampaign] = useState<CampaignDetail | null>(
    null
  );
  const [section, setSection] = useState<WorkspaceSection>("overview");
  const [showSource, setShowSource] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [npcs, setNpcs] = useState<NPCSummary[]>([]);
  const [threads, setThreads] = useState<PlotThreadSummary[]>([]);

  const [loadingList, setLoadingList] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingProfileId, setPendingProfileId] = useState<string | null>(null);
  const [switchingProfile, setSwitchingProfile] = useState(false);
  const [switchProfileError, setSwitchProfileError] = useState<string | null>(null);

  const switcherContainerRef = useRef<HTMLDivElement | null>(null);
  const switcherButtonRef = useRef<HTMLButtonElement | null>(null);
  const switcherMenuRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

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

  async function refreshCampaigns(selectSlug?: string) {
    setLoadingList(true);
    try {
      const items = await listCampaigns();
      setCampaigns(items);
      const targetSlug = selectSlug ?? items[0]?.slug;
      if (targetSlug) {
        const detail = await getCampaign(targetSlug);
        setActiveCampaign(detail);
        void loadCampaignLedger(detail.slug);
      } else {
        setActiveCampaign(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load campaigns");
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on mount
    void refreshCampaigns();
    void listSystemProfiles()
      .then(setSystemProfiles)
      .catch((err) => {
        setError(
          err instanceof Error ? err.message : "Failed to load system profiles"
        );
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only load; refreshCampaigns is not stable
  }, []);

  const activeProfile = activeCampaign
    ? systemProfiles.find((p) => p.id === activeCampaign.system_profile) ?? null
    : null;

  const pendingProfile = pendingProfileId
    ? systemProfiles.find((p) => p.id === pendingProfileId) ?? null
    : null;

  useEffect(() => {
    if (activeProfile) {
      applyTheme(activeProfile.resolved_theme);
    } else {
      resetTheme();
    }
  }, [activeProfile]);

  useEffect(() => {
    if (!switcherOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSwitcherOpen(false);
        switcherButtonRef.current?.focus();
        return;
      }
      if (
        e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === "Home" ||
        e.key === "End"
      ) {
        const items = Array.from(
          switcherMenuRef.current?.querySelectorAll<HTMLElement>(
            '[role="menuitem"]'
          ) ?? []
        );
        if (items.length === 0) return;
        e.preventDefault();
        const currentIndex = items.indexOf(
          document.activeElement as HTMLElement
        );
        if (e.key === "Home") {
          items[0].focus();
        } else if (e.key === "End") {
          items[items.length - 1].focus();
        } else if (e.key === "ArrowDown") {
          items[(currentIndex + 1) % items.length].focus();
        } else {
          items[
            currentIndex <= 0 ? items.length - 1 : currentIndex - 1
          ].focus();
        }
      }
    }
    function onMouseDown(e: MouseEvent) {
      if (
        switcherContainerRef.current &&
        !switcherContainerRef.current.contains(e.target as Node)
      ) {
        setSwitcherOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [switcherOpen]);

  useEffect(() => {
    if (!pendingProfile) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    confirmButtonRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !switchingProfile) {
        setPendingProfileId(null);
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey) {
          if (
            document.activeElement === first ||
            !dialogRef.current.contains(document.activeElement)
          ) {
            e.preventDefault();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !dialogRef.current.contains(document.activeElement)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [pendingProfile, switchingProfile]);

  async function handleConfirmSwitchProfile() {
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

  async function handleSelectCampaign(slug: string) {
    setError(null);
    setShowCreateForm(false);
    setSwitcherOpen(false);
    setShowSource(false);
    try {
      const detail = await getCampaign(slug);
      setActiveCampaign(detail);
      void loadCampaignLedger(detail.slug);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open campaign");
    }
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError(`${campaignLabel} name is required.`);
      return;
    }
    setSubmitting(true);
    try {
      const created = await createCampaign({
        name: name.trim(),
        description: description.trim(),
      });
      setName("");
      setDescription("");
      setShowCreateForm(false);
      setSection("overview");
      await refreshCampaigns(created.slug);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create campaign"
      );
    } finally {
      setSubmitting(false);
    }
  }

  const terminology = activeProfile?.terminology;
  const campaignLabel = resolveTerm(terminology, "campaign");
  const dmLabel = resolveTerm(terminology, "dm");
  const sessionsLabel = resolveTerm(terminology, "sessions");
  const npcsLabel = resolveTerm(terminology, "npcs");
  const threadsLabel = resolveTerm(terminology, "plot_threads");
  const rulebooksLabel = resolveTerm(terminology, "rulebooks");

  const navItems: Array<{
    id: WorkspaceSection;
    label: string;
    icon: typeof FileText;
    count?: number;
  }> = [
    { id: "overview", label: "Overview", icon: FileText },
    { id: "sessions", label: sessionsLabel, icon: Calendar, count: sessions.length },
    { id: "npcs", label: npcsLabel, icon: Users, count: npcs.length },
    { id: "threads", label: threadsLabel, icon: GitBranch, count: threads.length },
    {
      id: "profile",
      label: `System Profile & ${rulebooksLabel}`,
      icon: SlidersHorizontal,
    },
  ];

  const activeThreads = threads.filter((t) => t.status === "active");

  return (
    <div
      className="flex min-h-screen"
      style={{
        backgroundColor: "var(--bg-canvas)",
        color: "var(--text-primary)",
        fontFamily: "var(--font-body)",
      }}
    >
      {/* Left Two-Level Sidebar (240px) */}
      <aside
        className="flex w-60 shrink-0 flex-col border-r"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {/* Campaign Switcher Header */}
        <div
          ref={switcherContainerRef}
          className="relative border-b p-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <button
            ref={switcherButtonRef}
            type="button"
            aria-label={`Switch ${campaignLabel.toLowerCase()}: ${activeCampaign?.name ?? "None selected"}`}
            aria-haspopup="menu"
            aria-expanded={switcherOpen}
            onClick={() => setSwitcherOpen((open) => !open)}
            className="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-left transition-colors"
            style={{
              backgroundColor: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-md)",
            }}
          >
            <div className="min-w-0">
              <div
                className="text-[10px] uppercase tracking-[0.14em]"
                style={{
                  color: "var(--text-muted)",
                  fontFamily: "var(--font-mono)",
                }}
              >
                {campaignLabel}
              </div>
              <div className="truncate text-sm font-medium">
                {activeCampaign ? activeCampaign.name : `Select ${campaignLabel}`}
              </div>
              {activeProfile && (
                <div
                  className="truncate text-[11px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {activeProfile.name}
                </div>
              )}
            </div>
            <ChevronDown
              className="h-4 w-4 shrink-0"
              style={{ color: "var(--text-muted)" }}
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </button>

          {switcherOpen && (
            <div
              ref={switcherMenuRef}
              role="menu"
              aria-label={`${campaignLabel} switcher`}
              className="absolute left-3 right-3 top-[74px] z-20 border p-1.5"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-strong)",
                borderRadius: "var(--radius-md)",
              }}
            >
              {campaigns.map((c) => {
                const isSelected = activeCampaign?.slug === c.slug;
                return (
                  <button
                    key={c.slug}
                    role="menuitem"
                    type="button"
                    onClick={() => void handleSelectCampaign(c.slug)}
                    className="w-full cursor-pointer px-2.5 py-1.5 text-left text-sm transition-colors"
                    style={{
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: isSelected
                        ? "var(--accent-subtle)"
                        : "transparent",
                      color: isSelected
                        ? "var(--accent-primary)"
                        : "var(--text-primary)",
                    }}
                  >
                    <div className="truncate font-medium">{c.name}</div>
                  </button>
                );
              })}

              <div
                className="mt-1 border-t pt-1"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <button
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setShowCreateForm(true);
                  }}
                  className="flex w-full cursor-pointer items-center gap-1.5 px-2.5 py-1.5 text-xs transition-colors"
                  style={{
                    color: "var(--text-secondary)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  New {campaignLabel}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Active Campaign Sections */}
        <nav
          aria-label={`${campaignLabel} sections`}
          className="flex-1 space-y-0.5 overflow-y-auto p-3"
        >
          {activeCampaign ? (
            navItems.map((item) => {
              const Icon = item.icon;
              const isActive = !showCreateForm && section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => {
                    setShowCreateForm(false);
                    setSection(item.id);
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-left text-sm transition-colors"
                  style={{
                    borderRadius: "var(--radius-sm)",
                    backgroundColor: isActive
                      ? "var(--accent-subtle)"
                      : "transparent",
                    color: isActive
                      ? "var(--accent-primary)"
                      : "var(--text-secondary)",
                    borderLeft: isActive
                      ? "2px solid var(--accent-primary)"
                      : "2px solid transparent",
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon
                      className="h-4 w-4 shrink-0"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span
                      className="text-xs tabular-nums"
                      style={{
                        color: "var(--text-muted)",
                        fontFamily: "var(--font-mono)",
                      }}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })
          ) : (
            <p className="px-2 py-4 text-xs" style={{ color: "var(--text-muted)" }}>
              {loadingList
                ? "Loading workspace..."
                : `No active ${campaignLabel.toLowerCase()}.`}
            </p>
          )}
        </nav>

        <div
          className="border-t px-4 py-3 text-[11px]"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-muted)",
            fontFamily: "var(--font-mono)",
          }}
        >
          OMEN · Local-First {dmLabel} Companion
        </div>
      </aside>

      {/* Main Editorial Workspace */}
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-8 py-8">
          {error && (
            <div
              role="alert"
              className="mb-6 border px-4 py-3 text-sm"
              style={{
                borderColor: "var(--danger)",
                backgroundColor: "var(--danger-subtle)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {error}
            </div>
          )}

          {showCreateForm ? (
            <section
              className="border p-6"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
                borderRadius: "var(--radius-md)",
              }}
            >
              <h1
                className="text-2xl font-medium"
                style={{ fontFamily: "var(--font-display)" }}
              >
                New {campaignLabel}
              </h1>
              <p
                className="mt-1 text-sm"
                style={{ color: "var(--text-secondary)" }}
              >
                Creates a local Markdown workspace directory on disk.
              </p>

              <form onSubmit={handleCreateSubmit} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="campaign-name"
                    className="mb-1 block text-xs font-medium uppercase tracking-wider"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Name
                  </label>
                  <input
                    id="campaign-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Ashen Vale"
                    className="w-full border px-3 py-2 text-sm outline-none"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  />
                </div>

                <div>
                  <label
                    htmlFor="campaign-description"
                    className="mb-1 block text-xs font-medium uppercase tracking-wider"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Description
                  </label>
                  <textarea
                    id="campaign-description"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Premise, tone, or starting region..."
                    className="w-full border px-3 py-2 text-sm outline-none"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  />
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="cursor-pointer px-4 py-2 text-sm font-medium disabled:opacity-60"
                    style={{
                      backgroundColor: "var(--accent-primary)",
                      color: "var(--bg-canvas)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    {submitting ? "Creating..." : `Create ${campaignLabel}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(false)}
                    className="cursor-pointer border px-4 py-2 text-sm"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          ) : !activeCampaign ? (
            <div className="py-20 text-center">
              <h1
                className="text-3xl font-medium"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Welcome to Omen
              </h1>
              <p
                className="mx-auto mt-2 max-w-md text-sm"
                style={{ color: "var(--text-secondary)" }}
              >
                Create a {campaignLabel} to initialize its local Markdown notebook on
                disk.
              </p>
              <button
                type="button"
                onClick={() => setShowCreateForm(true)}
                className="mt-6 inline-flex cursor-pointer items-center gap-1.5 px-4 py-2 text-sm font-medium"
                style={{
                  backgroundColor: "var(--accent-primary)",
                  color: "var(--bg-canvas)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                Create Your First {campaignLabel}
              </button>
            </div>
          ) : section === "overview" ? (
            <article>
              {/* Editorial Masthead */}
              <header
                className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b pb-4"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div>
                  <div
                    className="text-xs uppercase tracking-[0.14em]"
                    style={{
                      color: "var(--text-muted)",
                      fontFamily: "var(--font-mono)",
                    }}
                  >
                    {activeCampaign.slug}/campaign.md
                  </div>
                  <h1
                    className="mt-1 text-3xl font-medium tracking-tight"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    {activeCampaign.name}
                  </h1>
                  {activeCampaign.description && (
                    <p
                      className="mt-1 text-sm"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {activeCampaign.description}
                    </p>
                  )}
                </div>

                {/* Prose | Source Segmented Toggle */}
                <div
                  role="group"
                  aria-label="Document view mode"
                  className="inline-flex border p-0.5"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-subtle)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  <button
                    type="button"
                    aria-pressed={!showSource}
                    onClick={() => setShowSource(false)}
                    className="inline-flex cursor-pointer items-center gap-1.5 px-2.5 py-1 text-xs font-medium"
                    style={{
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: !showSource
                        ? "var(--bg-elevated)"
                        : "transparent",
                      color: !showSource
                        ? "var(--text-primary)"
                        : "var(--text-muted)",
                    }}
                  >
                    <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    Prose
                  </button>
                  <button
                    type="button"
                    aria-pressed={showSource}
                    onClick={() => setShowSource(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 px-2.5 py-1 text-xs font-medium"
                    style={{
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: showSource
                        ? "var(--bg-elevated)"
                        : "transparent",
                      color: showSource
                        ? "var(--text-primary)"
                        : "var(--text-muted)",
                    }}
                  >
                    <Code2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    Source
                  </button>
                </div>
              </header>

              {showSource ? (
                <pre
                  className="overflow-x-auto border p-4 text-xs leading-relaxed"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-subtle)",
                    borderRadius: "var(--radius-sm)",
                    fontFamily: "var(--font-mono)",
                    color: "var(--text-secondary)",
                  }}
                >
                  {activeCampaign.markdown}
                </pre>
              ) : (
                <MarkdownProse content={activeCampaign.markdown} stripLeadingHeading />
              )}
            </article>
          ) : section === "sessions" ||
            section === "npcs" ||
            section === "threads" ? (
            <CampaignEntitiesPanel
              campaignSlug={activeCampaign.slug}
              terminology={activeProfile?.terminology}
              controlledTab={
                section === "threads" ? "plot-threads" : section
              }
            />
          ) : (
            <div className="space-y-8">
              <header
                className="border-b pb-4"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div
                  className="text-xs uppercase tracking-[0.14em]"
                  style={{
                    color: "var(--text-muted)",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  Ruleset Identity
                </div>
                <h1
                  className="mt-1 text-3xl font-medium"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  System Profile & {rulebooksLabel}
                </h1>
              </header>

              <section
                className="border p-5"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                  borderRadius: "var(--radius-md)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-medium">
                      Active System Profile
                    </h2>
                    <p
                      className="mt-0.5 text-xs"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {activeProfile?.description ??
                        activeCampaign.system_profile}
                    </p>
                  </div>
                  <select
                    aria-label="System Profile"
                    value={activeCampaign.system_profile}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      if (nextId !== activeCampaign.system_profile) {
                        setPendingProfileId(nextId);
                      }
                    }}
                    className="border px-3 py-1.5 text-sm outline-none"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    {systemProfiles.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.name}
                      </option>
                    ))}
                  </select>
                </div>
              </section>

              <RulebookPanel
                terminology={activeProfile?.terminology}
                profileId={activeCampaign.system_profile}
                profileName={
                  activeProfile?.name ?? activeCampaign.system_profile
                }
              />
            </div>
          )}
        </div>
      </main>

      {/* Right Margin Rail (256px, xl+) */}
      {activeCampaign && (
        <aside
          aria-label={`${campaignLabel} ledger`}
          className="hidden w-64 shrink-0 flex-col gap-6 border-l p-5 xl:flex"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {/* Active System Profile */}
          <div>
            <div
              className="text-[10px] uppercase tracking-[0.14em]"
              style={{
                color: "var(--text-muted)",
                fontFamily: "var(--font-mono)",
              }}
            >
              System Profile
            </div>
            {systemProfiles.length > 0 ? (
              <select
                aria-label="Quick switch profile"
                value={activeCampaign.system_profile}
                onChange={(e) => {
                  const nextId = e.target.value;
                  if (nextId !== activeCampaign.system_profile) {
                    setPendingProfileId(nextId);
                  }
                }}
                className="mt-1.5 w-full border px-2 py-1 text-xs font-medium outline-none"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                {systemProfiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="mt-1 text-sm font-medium">
                {activeProfile?.name ?? activeCampaign.system_profile}
              </div>
            )}
            {activeProfile?.tone && (
              <p
                className="mt-1 text-xs leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                {activeProfile.tone}
              </p>
            )}
          </div>

          {/* Active Plot Threads Ledger */}
          <div
            className="border-t pt-4"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div
              className="text-[10px] uppercase tracking-[0.14em]"
              style={{
                color: "var(--text-muted)",
                fontFamily: "var(--font-mono)",
              }}
            >
              Active {threadsLabel}
            </div>
            {activeThreads.length === 0 ? (
              <p
                className="mt-2 text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                No active {threadsLabel.toLowerCase()}.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {activeThreads.slice(0, 5).map((thread) => (
                  <li key={thread.slug}>
                    <button
                      type="button"
                      onClick={() => setSection("threads")}
                      className="w-full cursor-pointer truncate text-left text-xs transition-colors hover:underline"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {thread.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Key NPCs Ledger */}
          <div
            className="border-t pt-4"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div
              className="text-[10px] uppercase tracking-[0.14em]"
              style={{
                color: "var(--text-muted)",
                fontFamily: "var(--font-mono)",
              }}
            >
              Key {npcsLabel}
            </div>
            {npcs.length === 0 ? (
              <p
                className="mt-2 text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                No {npcsLabel.toLowerCase()} yet.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {npcs.slice(0, 5).map((npc) => (
                  <li key={npc.slug}>
                    <button
                      type="button"
                      onClick={() => setSection("npcs")}
                      className="w-full cursor-pointer text-left transition-colors"
                    >
                      <div
                        className="truncate text-xs font-medium"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {npc.name}
                      </div>
                      {npc.role && (
                        <div
                          className="truncate text-[11px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {npc.role}
                        </div>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      )}

      {/* System Profile Switch Confirmation Dialog */}
      {pendingProfile && activeCampaign && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "var(--bg-scrim)" }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="switch-profile-dialog-title"
            className="w-full max-w-md border p-6"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-strong)",
              borderRadius: "var(--radius-md)",
            }}
          >
            <h2
              id="switch-profile-dialog-title"
              className="text-xl font-medium"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Switch System Profile?
            </h2>
            <p
              className="mt-2 text-sm leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              Switch <strong>{activeCampaign.name}</strong> from{" "}
              <strong>{activeProfile?.name ?? activeCampaign.system_profile}</strong>{" "}
              to <strong>{pendingProfile.name}</strong>? This updates the{" "}
              {campaignLabel.toLowerCase()} theme, terminology, and ruleset
              identity.
            </p>
            {switchProfileError && (
              <div
                role="alert"
                className="mt-4 border px-3 py-2 text-xs"
                style={{
                  borderColor: "var(--danger)",
                  backgroundColor: "var(--danger-subtle)",
                  color: "var(--danger)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                {switchProfileError}
              </div>
            )}
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={switchingProfile}
                onClick={() => {
                  setPendingProfileId(null);
                  setSwitchProfileError(null);
                }}
                className="cursor-pointer border px-3.5 py-1.5 text-sm"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-secondary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                Cancel
              </button>
              <button
                ref={confirmButtonRef}
                type="button"
                disabled={switchingProfile}
                onClick={() => void handleConfirmSwitchProfile()}
                className="cursor-pointer px-3.5 py-1.5 text-sm font-medium disabled:opacity-60"
                style={{
                  backgroundColor: "var(--accent-primary)",
                  color: "var(--bg-canvas)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                {switchingProfile ? "Switching..." : "Confirm Switch"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
