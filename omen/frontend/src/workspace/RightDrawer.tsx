import { FormEvent, useEffect, useId, useState } from "react";
import { Eye, Plus, Sparkles, X } from "lucide-react";
import {
  createNPC,
  createPC,
  createPlotThread,
  createQuest,
  createSession,
} from "../api";
import { handleRovingTabKeyDown, tabButtonAriaProps } from "../components/tabKeyboard";
import { SynthesisBox } from "../SynthesisBox";
import { useViewportTier } from "../hooks/useViewportTier";
import { useTerms } from "../terminology";
import {
  useRightDrawer,
  type CreateEntityKind,
  type RightDrawerTab,
} from "./RightDrawerContext";
import { SourcebookUploadForm } from "./SourcebookUploadForm";

interface RightDrawerProps {
  campaignSlug?: string;
  campaignName?: string;
  profileId?: string;
  profileName?: string;
}

export function RightDrawer({
  campaignSlug,
  campaignName,
  profileId,
  profileName,
}: RightDrawerProps) {
  const terms = useTerms();
  const tier = useViewportTier();
  const isOverlay = tier !== "desktop";
  const createKinds: Array<{ value: CreateEntityKind; label: string }> = [
    { value: "npc", label: terms.npc },
    { value: "pc", label: terms.pc },
    { value: "plot-thread", label: terms.plot_thread },
    { value: "quest", label: terms.quest },
    { value: "session", label: terms.session },
    { value: "sourcebook", label: "Sourcebook" },
  ];
  const {
    isOpen,
    activeTab,
    peekEntity,
    synthesisTarget,
    createKind,
    setCreateKind,
    notifyCreated,
    setActiveTab,
    close,
  } = useRightDrawer();

  const [name, setName] = useState("");
  const [summary, setSummary] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdNotice, setCreatedNotice] = useState<string | null>(null);

  const kindId = useId();
  const nameId = useId();
  const summaryId = useId();
  const tabIdPrefix = useId();

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !document.querySelector('[role="dialog"][aria-modal="true"]') &&
        !document.querySelector('[role="menu"]')
      ) {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, close]);

  if (!isOpen) {
    return null;
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    if (!campaignSlug) {
      setCreateError(`Select a ${terms.campaign} before creating an entry.`);
      return;
    }
    const trimmedName = name.trim();
    if (!trimmedName) {
      setCreateError("Name or title is required.");
      return;
    }
    const trimmedSummary = summary.trim();
    setSubmitting(true);
    setCreateError(null);
    setCreatedNotice(null);
    try {
      switch (createKind) {
        case "npc":
          await createNPC(campaignSlug, {
            name: trimmedName,
            role: trimmedSummary,
            voice: {
              provider: "",
              voice_id: "",
            },
            relationships: [],
            public_knowledge: "",
            dm_only_notes: "",
          });
          break;
        case "pc":
          await createPC(campaignSlug, {
            name: trimmedName,
            notes: trimmedSummary,
          });
          break;
        case "plot-thread":
          await createPlotThread(campaignSlug, {
            title: trimmedName,
            status: "active",
            what_happened: "",
            active_tensions: trimmedSummary,
            what_might_happen: "",
            dm_only_notes: "",
          });
          break;
        case "quest":
          await createQuest(campaignSlug, {
            title: trimmedName,
            status: "active",
            objective: trimmedSummary,
            quest_giver: "",
            stakes_rewards: "",
            dm_only_notes: "",
          });
          break;
        case "session":
          await createSession(campaignSlug, {
            title: trimmedName,
            session_number: null,
            prep: trimmedSummary,
            play_log: "",
            recap: "",
            dm_only_notes: "",
          });
          break;
      }
      notifyCreated(createKind);
      setCreatedNotice(`Created ${trimmedName}.`);
      setName("");
      setSummary("");
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Failed to create entry."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const tabs: Array<{ id: RightDrawerTab; label: string; icon: typeof Eye }> = [
    { id: "peek", label: "Entity Peek", icon: Eye },
    { id: "synthesis", label: `${terms.dm} Synthesis`, icon: Sparkles },
    { id: "create", label: "Create", icon: Plus },
  ];

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    handleRovingTabKeyDown(
      e,
      tabs.map((t) => t.id),
      activeTab,
      setActiveTab,
      tabIdPrefix
    );
  }

  return (
    <>
      {isOverlay && (
        <div
          data-testid="right-drawer-backdrop"
          aria-hidden="true"
          onClick={close}
          className="fixed inset-0 z-40"
          style={{ backgroundColor: "var(--bg-scrim)" }}
        />
      )}
      <aside
        aria-label="Right Drawer"
        data-drawer-mode={isOverlay ? "overlay" : "docked"}
        className={
          isOverlay
            ? "fixed inset-y-0 right-0 z-50 flex w-80 max-w-[calc(100vw-3.5rem)] flex-col border-l sm:w-96"
            : "flex w-80 shrink-0 flex-col border-l sm:w-96"
        }
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-primary)",
          ...(isOverlay ? { boxShadow: "var(--shadow-elevated)" } : {}),
        }}
      >
      {/* Header & mode switcher */}
      <div
        className="flex items-center justify-between border-b px-4 py-3"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div
          role="tablist"
          aria-label="Right Drawer Mode"
          className="flex items-center gap-1"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                {...tabButtonAriaProps(tabIdPrefix, tab.id, selected)}
                onKeyDown={handleTabKeyDown}
                onClick={() => setActiveTab(tab.id)}
                className="inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium transition-colors"
                style={{
                  borderRadius: "var(--radius-sm)",
                  borderColor: selected
                    ? "var(--accent-primary)"
                    : "transparent",
                  backgroundColor: selected
                    ? "var(--accent-subtle)"
                    : "transparent",
                  color: selected
                    ? "var(--text-primary)"
                    : "var(--text-muted)",
                }}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={close}
          aria-label="Close Right Drawer"
          className="p-1 opacity-75 hover:opacity-100"
          style={{ color: "var(--text-muted)" }}
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>

      {/* Body */}
      <div
        role="tabpanel"
        id={`${tabIdPrefix}-panel-${activeTab}`}
        aria-labelledby={`${tabIdPrefix}-tab-${activeTab}`}
        className="flex-1 overflow-y-auto p-4"
      >
        {activeTab === "peek" && (
          <div className="space-y-3 text-sm">
            {peekEntity ? (
              <>
                <div>
                  <span
                    className="text-[11px] uppercase tracking-wider"
                    style={{
                      color: "var(--text-muted)",
                      fontFamily: "var(--font-mono)",
                    }}
                  >
                    {peekEntity.kind}
                  </span>
                  <h3
                    className="mt-0.5 text-lg font-medium"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    {peekEntity.name}
                  </h3>
                  {peekEntity.subtitle && (
                    <p
                      className="text-xs"
                      style={{
                        color: "var(--text-muted)",
                        fontFamily: "var(--font-mono)",
                      }}
                    >
                      {peekEntity.subtitle}
                    </p>
                  )}
                </div>

                {peekEntity.stats && peekEntity.stats.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {peekEntity.stats.map((stat) => (
                      <div
                        key={stat.label}
                        className="border px-2.5 py-1.5"
                        style={{
                          borderColor: "var(--border-subtle)",
                          backgroundColor: "var(--bg-canvas)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        <div
                          className="text-[10px] uppercase tracking-wider"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {stat.label}
                        </div>
                        <div
                          className="text-sm font-semibold"
                          style={{ fontFamily: "var(--font-mono)" }}
                        >
                          {stat.value}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {peekEntity.summary && (
                  <p
                    className="leading-relaxed"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {peekEntity.summary}
                  </p>
                )}

                {peekEntity.dmOnlyNotes && (
                  <div
                    className="border-l-2 p-2.5 text-xs leading-relaxed"
                    style={{
                      backgroundColor: "var(--spoiler-dm-bg)",
                      borderColor: "var(--spoiler-dm-border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <div
                      className="mb-1 text-[10px] uppercase tracking-wider"
                      style={{
                        color: "var(--spoiler-dm-border)",
                        fontFamily: "var(--font-mono)",
                      }}
                    >
                      {terms.dm} Only
                    </div>
                    {peekEntity.dmOnlyNotes}
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Select an entity peek trigger from the workspace to inspect its
                stat block and notes here without leaving your current view.
              </p>
            )}
          </div>
        )}

        {activeTab === "synthesis" && (
          <div className="space-y-3">
            {synthesisTarget ? (
              <>
                {synthesisTarget.entityTitle && (
                  <div
                    className="border-b pb-2"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <span
                      className="text-[10px] uppercase tracking-wider"
                      style={{
                        color: "var(--text-muted)",
                        fontFamily: "var(--font-mono)",
                      }}
                    >
                      Active Context
                    </span>
                    <div
                      className="text-sm font-medium"
                      style={{ fontFamily: "var(--font-display)" }}
                    >
                      {synthesisTarget.entityTitle}
                    </div>
                  </div>
                )}
                <SynthesisBox
                  key={`${synthesisTarget.entityType}-${synthesisTarget.campaignSlug}-${synthesisTarget.entitySlug}`}
                  campaignSlug={synthesisTarget.campaignSlug}
                  entityType={synthesisTarget.entityType}
                  entitySlug={synthesisTarget.entitySlug}
                  agents={synthesisTarget.agents}
                  campaignDefaultAgents={synthesisTarget.campaignDefaultAgents}
                  profileDefaultAgents={synthesisTarget.profileDefaultAgents}
                  onAppendToDmNotes={synthesisTarget.onAppendToDmNotes}
                />
              </>
            ) : (
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
                {`Open a ${terms.session} or ${terms.plot_thread} to run contextual ${terms.dm} Synthesis here.`}
              </p>
            )}
          </div>
        )}

        {activeTab === "create" && (
          <div className="space-y-3">
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Create a structured entry without leaving your current view.
            </p>

            <div className="space-y-1">
              <label
                htmlFor={kindId}
                className="block text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                Entry Type
              </label>
              <select
                id={kindId}
                value={createKind}
                onChange={(e) =>
                  setCreateKind(e.target.value as CreateEntityKind)
                }
                className="w-full border px-2.5 py-2 text-sm"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                {createKinds.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            {createKind === "sourcebook" ? (
              <SourcebookUploadForm
                campaignSlug={campaignSlug}
                campaignName={campaignName}
                profileId={profileId}
                profileName={profileName}
                onUploaded={() => notifyCreated("sourcebook")}
              />
            ) : (
              <form
                onSubmit={(e) => void handleCreateSubmit(e)}
                className="space-y-3"
              >
                <div className="space-y-1">
                  <label
                    htmlFor={nameId}
                    className="block text-xs font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Entity Name
                  </label>
                  <input
                    id={nameId}
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Name or title..."
                    className="w-full border px-2.5 py-2 text-sm"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor={summaryId}
                    className="block text-xs font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Summary or Role
                  </label>
                  <textarea
                    id={summaryId}
                    rows={3}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="Short role, player name, or starting notes..."
                    className="w-full border px-2.5 py-2 text-sm"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  />
                </div>

                {createError && (
                  <div
                    role="alert"
                    className="border px-2.5 py-1.5 text-xs"
                    style={{
                      borderColor: "var(--danger)",
                      backgroundColor: "var(--danger-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    {createError}
                  </div>
                )}

                {createdNotice && (
                  <div
                    role="status"
                    className="border px-2.5 py-1.5 text-xs"
                    style={{
                      borderColor: "var(--success)",
                      backgroundColor: "var(--success-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    {createdNotice}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || !campaignSlug}
                  className="w-full border py-2 text-xs font-medium disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--accent-primary)",
                    borderColor: "var(--accent-primary)",
                    color: "var(--bg-canvas)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  {submitting ? "Creating..." : "Create Entry"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </aside>
    </>
  );
}
