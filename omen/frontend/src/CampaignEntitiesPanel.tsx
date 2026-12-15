import { FormEvent, useEffect, useState } from "react";
import { Code, FileText, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import {
  NPCDetail,
  NPCSummary,
  PlotThreadDetail,
  PlotThreadSummary,
  SessionDetail,
  SessionSummary,
  createNPC,
  createPlotThread,
  createSession,
  deleteNPC,
  deletePlotThread,
  deleteSession,
  getNPC,
  getPlotThread,
  getSession,
  listNPCs,
  listPlotThreads,
  listSessions,
  updateNPC,
  updatePlotThread,
  updateSession,
} from "./api";

type EntityTab = "sessions" | "npcs" | "plot-threads";

interface CampaignEntitiesPanelProps {
  campaignSlug: string;
  terminology?: Record<string, string>;
}

const VOICE_PROVIDERS = ["local", "kokoro", "piper", "elevenlabs", "openai"];
const PLOT_STATUSES = ["active", "dormant", "resolved"];

function pluralize(term: string, fallback: string): string {
  const cleaned = term.trim();
  if (!cleaned) return fallback;
  return cleaned.endsWith("s") ? cleaned : `${cleaned}s`;
}

function DMOnlyBlock({ content }: { content: string }) {
  return (
    <div
      className="rounded-sm border-l-2 px-4 py-3"
      style={{
        backgroundColor: "var(--spoiler-dm-bg)",
        borderLeftColor: "var(--spoiler-dm-border)",
      }}
    >
      <div className="mb-2 flex items-center gap-2">
        <span
          className="inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider"
          style={{
            borderColor: "var(--spoiler-dm-border)",
            color: "var(--text-primary)",
          }}
        >
          <Lock className="h-3 w-3" strokeWidth={1.5} />
          DM Only
        </span>
        <span className="text-xs" style={{ color: "var(--text-muted)" }}>
          Hidden from AI NPCs by Spoiler Gate
        </span>
      </div>
      <p
        className="whitespace-pre-wrap text-sm leading-relaxed"
        style={{ color: "var(--text-primary)" }}
      >
        {content.trim() || "No restricted DM-only notes."}
      </p>
    </div>
  );
}

function EditorialSection({
  heading,
  content,
  emptyLabel,
}: {
  heading: string;
  content: string;
  emptyLabel: string;
}) {
  return (
    <div className="space-y-1.5">
      <h4
        className="text-xs font-semibold uppercase tracking-wider"
        style={{ color: "var(--text-secondary)" }}
      >
        {heading}
      </h4>
      {content.trim() ? (
        <p
          className="whitespace-pre-wrap text-sm leading-relaxed"
          style={{ color: "var(--text-primary)" }}
        >
          {content}
        </p>
      ) : (
        <p className="text-sm italic" style={{ color: "var(--text-muted)" }}>
          {emptyLabel}
        </p>
      )}
    </div>
  );
}

export function CampaignEntitiesPanel({
  campaignSlug,
  terminology,
}: CampaignEntitiesPanelProps) {
  const sessionSingular = terminology?.session || "Session";
  const npcSingular = terminology?.npc || "NPC";
  const plotSingular = terminology?.plot_thread || "Plot Thread";

  const labels: Record<EntityTab, { singular: string; plural: string }> = {
    sessions: {
      singular: sessionSingular,
      plural: pluralize(sessionSingular, "Sessions"),
    },
    npcs: {
      singular: npcSingular,
      plural: pluralize(npcSingular, "NPCs"),
    },
    "plot-threads": {
      singular: plotSingular,
      plural: pluralize(plotSingular, "Plot Threads"),
    },
  };

  const [tab, setTab] = useState<EntityTab>("sessions");
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [npcs, setNpcs] = useState<NPCSummary[]>([]);
  const [threads, setThreads] = useState<PlotThreadSummary[]>([]);

  const [selectedSession, setSelectedSession] = useState<SessionDetail | null>(
    null
  );
  const [selectedNpc, setSelectedNpc] = useState<NPCDetail | null>(null);
  const [selectedThread, setSelectedThread] =
    useState<PlotThreadDetail | null>(null);

  const [mode, setMode] = useState<"view" | "create" | "edit">("view");
  const [showSource, setShowSource] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Session form state
  const [sessionTitle, setSessionTitle] = useState("");
  const [sessionNumber, setSessionNumber] = useState("");
  const [sessionPrep, setSessionPrep] = useState("");
  const [sessionPlayLog, setSessionPlayLog] = useState("");
  const [sessionRecap, setSessionRecap] = useState("");
  const [sessionDmOnly, setSessionDmOnly] = useState("");

  // NPC form state
  const [npcName, setNpcName] = useState("");
  const [npcRole, setNpcRole] = useState("");
  const [npcVoiceProvider, setNpcVoiceProvider] = useState("local");
  const [npcVoiceId, setNpcVoiceId] = useState("");
  const [npcRelationships, setNpcRelationships] = useState("");
  const [npcPublicKnowledge, setNpcPublicKnowledge] = useState("");
  const [npcDmOnly, setNpcDmOnly] = useState("");

  // Plot Thread form state
  const [threadTitle, setThreadTitle] = useState("");
  const [threadStatus, setThreadStatus] = useState("active");
  const [threadWhatHappened, setThreadWhatHappened] = useState("");
  const [threadActiveTensions, setThreadActiveTensions] = useState("");
  const [threadWhatMightHappen, setThreadWhatMightHappen] = useState("");
  const [threadDmOnly, setThreadDmOnly] = useState("");

  async function refreshCurrentTab(selectSlug?: string) {
    setLoading(true);
    setError(null);
    try {
      if (tab === "sessions") {
        const items = await listSessions(campaignSlug);
        setSessions(items);
        if (selectSlug) {
          setSelectedSession(await getSession(campaignSlug, selectSlug));
        } else if (items.length > 0 && !selectedSession) {
          setSelectedSession(await getSession(campaignSlug, items[0].slug));
        } else if (items.length === 0) {
          setSelectedSession(null);
        }
      } else if (tab === "npcs") {
        const items = await listNPCs(campaignSlug);
        setNpcs(items);
        if (selectSlug) {
          setSelectedNpc(await getNPC(campaignSlug, selectSlug));
        } else if (items.length > 0 && !selectedNpc) {
          setSelectedNpc(await getNPC(campaignSlug, items[0].slug));
        } else if (items.length === 0) {
          setSelectedNpc(null);
        }
      } else {
        const items = await listPlotThreads(campaignSlug);
        setThreads(items);
        if (selectSlug) {
          setSelectedThread(await getPlotThread(campaignSlug, selectSlug));
        } else if (items.length > 0 && !selectedThread) {
          setSelectedThread(await getPlotThread(campaignSlug, items[0].slug));
        } else if (items.length === 0) {
          setSelectedThread(null);
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load campaign entities"
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setSelectedSession(null);
    setSelectedNpc(null);
    setSelectedThread(null);
    setMode("view");
    setShowSource(false);
  }, [campaignSlug]);

  useEffect(() => {
    setMode("view");
    setShowSource(false);
    void refreshCurrentTab();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignSlug, tab]);

  function openCreateForm() {
    setError(null);
    setShowSource(false);
    if (tab === "sessions") {
      setSessionTitle("");
      setSessionNumber(String(sessions.length + 1));
      setSessionPrep("");
      setSessionPlayLog("");
      setSessionRecap("");
      setSessionDmOnly("");
    } else if (tab === "npcs") {
      setNpcName("");
      setNpcRole("");
      setNpcVoiceProvider("local");
      setNpcVoiceId("");
      setNpcRelationships("");
      setNpcPublicKnowledge("");
      setNpcDmOnly("");
    } else {
      setThreadTitle("");
      setThreadStatus("active");
      setThreadWhatHappened("");
      setThreadActiveTensions("");
      setThreadWhatMightHappen("");
      setThreadDmOnly("");
    }
    setMode("create");
  }

  function openEditForm() {
    setError(null);
    setShowSource(false);
    if (tab === "sessions" && selectedSession) {
      setSessionTitle(selectedSession.title);
      setSessionNumber(
        selectedSession.session_number !== null
          ? String(selectedSession.session_number)
          : ""
      );
      setSessionPrep(selectedSession.prep);
      setSessionPlayLog(selectedSession.play_log);
      setSessionRecap(selectedSession.recap);
      setSessionDmOnly(selectedSession.dm_only_notes);
      setMode("edit");
    } else if (tab === "npcs" && selectedNpc) {
      setNpcName(selectedNpc.name);
      setNpcRole(selectedNpc.role);
      setNpcVoiceProvider(selectedNpc.voice.provider);
      setNpcVoiceId(selectedNpc.voice.voice_id);
      setNpcRelationships(selectedNpc.relationships.join("\n"));
      setNpcPublicKnowledge(selectedNpc.public_knowledge);
      setNpcDmOnly(selectedNpc.dm_only_notes);
      setMode("edit");
    } else if (tab === "plot-threads" && selectedThread) {
      setThreadTitle(selectedThread.title);
      setThreadStatus(selectedThread.status);
      setThreadWhatHappened(selectedThread.what_happened);
      setThreadActiveTensions(selectedThread.active_tensions);
      setThreadWhatMightHappen(selectedThread.what_might_happen);
      setThreadDmOnly(selectedThread.dm_only_notes);
      setMode("edit");
    }
  }

  async function handleSelectItem(slug: string) {
    setError(null);
    setMode("view");
    setShowSource(false);
    try {
      if (tab === "sessions") {
        setSelectedSession(await getSession(campaignSlug, slug));
      } else if (tab === "npcs") {
        setSelectedNpc(await getNPC(campaignSlug, slug));
      } else {
        setSelectedThread(await getPlotThread(campaignSlug, slug));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load item");
    }
  }

  async function handleSaveSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    const parsedNum = sessionNumber.trim()
      ? Number.parseInt(sessionNumber.trim(), 10)
      : null;
    const payload = {
      title: sessionTitle.trim(),
      session_number: Number.isNaN(parsedNum) ? null : parsedNum,
      prep: sessionPrep,
      play_log: sessionPlayLog,
      recap: sessionRecap,
      dm_only_notes: sessionDmOnly,
    };
    try {
      const saved =
        mode === "create"
          ? await createSession(campaignSlug, payload)
          : await updateSession(
              campaignSlug,
              selectedSession!.slug,
              payload
            );
      setSelectedSession(saved);
      setMode("view");
      await refreshCurrentTab(saved.slug);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save session");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveNpc(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    const payload = {
      name: npcName.trim(),
      role: npcRole.trim(),
      voice: {
        provider: npcVoiceProvider.trim() || "local",
        voice_id: npcVoiceId.trim(),
      },
      relationships: npcRelationships
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
      public_knowledge: npcPublicKnowledge,
      dm_only_notes: npcDmOnly,
    };
    try {
      const saved =
        mode === "create"
          ? await createNPC(campaignSlug, payload)
          : await updateNPC(campaignSlug, selectedNpc!.slug, payload);
      setSelectedNpc(saved);
      setMode("view");
      await refreshCurrentTab(saved.slug);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save NPC");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveThread(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    const payload = {
      title: threadTitle.trim(),
      status: threadStatus.trim() || "active",
      what_happened: threadWhatHappened,
      active_tensions: threadActiveTensions,
      what_might_happen: threadWhatMightHappen,
      dm_only_notes: threadDmOnly,
    };
    try {
      const saved =
        mode === "create"
          ? await createPlotThread(campaignSlug, payload)
          : await updatePlotThread(
              campaignSlug,
              selectedThread!.slug,
              payload
            );
      setSelectedThread(saved);
      setMode("view");
      await refreshCurrentTab(saved.slug);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save plot thread"
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCurrent() {
    setError(null);
    try {
      if (tab === "sessions" && selectedSession) {
        await deleteSession(campaignSlug, selectedSession.slug);
        setSelectedSession(null);
      } else if (tab === "npcs" && selectedNpc) {
        await deleteNPC(campaignSlug, selectedNpc.slug);
        setSelectedNpc(null);
      } else if (tab === "plot-threads" && selectedThread) {
        await deletePlotThread(campaignSlug, selectedThread.slug);
        setSelectedThread(null);
      }
      setMode("view");
      await refreshCurrentTab();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete entry");
    }
  }

  const inputStyle = {
    backgroundColor: "var(--bg-elevated)",
    borderColor: "var(--border-subtle)",
    color: "var(--text-primary)",
  };

  const activeDetailMarkdown =
    tab === "sessions"
      ? selectedSession?.markdown
      : tab === "npcs"
        ? selectedNpc?.markdown
        : selectedThread?.markdown;

  const activeDetailHeading =
    tab === "sessions"
      ? selectedSession?.title
      : tab === "npcs"
        ? selectedNpc?.name
        : selectedThread?.title;

  const activeDetailSlug =
    tab === "sessions"
      ? selectedSession?.slug
      : tab === "npcs"
        ? selectedNpc?.slug
        : selectedThread?.slug;

  return (
    <section
      className="rounded-md border"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
      }}
    >
      {/* Tab Navigation Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-1" role="tablist">
          {(["sessions", "npcs", "plot-threads"] as EntityTab[]).map((key) => {
            const isActive = tab === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setTab(key)}
                className="rounded-sm px-3 py-1.5 text-xs font-medium tracking-wide transition-colors"
                style={{
                  backgroundColor: isActive
                    ? "var(--accent-subtle)"
                    : "transparent",
                  color: isActive
                    ? "var(--accent-hover)"
                    : "var(--text-secondary)",
                  borderBottom: isActive
                    ? "2px solid var(--accent-primary)"
                    : "2px solid transparent",
                }}
              >
                {labels[key].plural}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium"
          style={{
            backgroundColor: "var(--accent-primary)",
            color: "#0d0f14",
          }}
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          New {labels[tab].singular}
        </button>
      </div>

      {error && (
        <div
          className="border-b px-4 py-2.5 text-xs"
          style={{
            borderColor: "var(--danger)",
            backgroundColor: "rgba(239, 68, 68, 0.1)",
            color: "var(--text-primary)",
          }}
        >
          {error}
        </div>
      )}

      {/* Split Editorial Workspace: Index List + Active Document */}
      <div className="grid min-h-[360px] md:grid-cols-[240px_1fr]">
        {/* Index Column */}
        <aside
          className="border-b p-3 md:border-r md:border-b-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div
            className="mb-2 px-2 font-mono text-[11px] uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            {campaignSlug}/{tab}/
          </div>
          {loading ? (
            <p className="px-2 py-3 text-xs" style={{ color: "var(--text-muted)" }}>
              Loading...
            </p>
          ) : tab === "sessions" ? (
            sessions.length === 0 ? (
              <p className="px-2 py-3 text-xs" style={{ color: "var(--text-muted)" }}>
                No {labels.sessions.plural.toLowerCase()} yet.
              </p>
            ) : (
              <div className="space-y-1">
                {sessions.map((item) => {
                  const selected =
                    mode === "view" && selectedSession?.slug === item.slug;
                  return (
                    <button
                      key={item.slug}
                      type="button"
                      onClick={() => void handleSelectItem(item.slug)}
                      className="w-full rounded-sm px-2.5 py-2 text-left transition-colors"
                      style={{
                        backgroundColor: selected
                          ? "var(--accent-subtle)"
                          : "transparent",
                        borderLeft: selected
                          ? "2px solid var(--accent-primary)"
                          : "2px solid transparent",
                      }}
                    >
                      <div className="truncate text-sm font-medium">
                        {item.title}
                      </div>
                      <div
                        className="truncate font-mono text-[11px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {item.session_number !== null
                          ? `#${item.session_number} · `
                          : ""}
                        {item.slug}.md
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : tab === "npcs" ? (
            npcs.length === 0 ? (
              <p className="px-2 py-3 text-xs" style={{ color: "var(--text-muted)" }}>
                No {labels.npcs.plural.toLowerCase()} yet.
              </p>
            ) : (
              <div className="space-y-1">
                {npcs.map((item) => {
                  const selected =
                    mode === "view" && selectedNpc?.slug === item.slug;
                  return (
                    <button
                      key={item.slug}
                      type="button"
                      onClick={() => void handleSelectItem(item.slug)}
                      className="w-full rounded-sm px-2.5 py-2 text-left transition-colors"
                      style={{
                        backgroundColor: selected
                          ? "var(--accent-subtle)"
                          : "transparent",
                        borderLeft: selected
                          ? "2px solid var(--accent-primary)"
                          : "2px solid transparent",
                      }}
                    >
                      <div className="truncate text-sm font-medium">
                        {item.name}
                      </div>
                      <div
                        className="truncate text-xs"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {item.role || item.voice.provider}
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : threads.length === 0 ? (
            <p className="px-2 py-3 text-xs" style={{ color: "var(--text-muted)" }}>
              No {labels["plot-threads"].plural.toLowerCase()} yet.
            </p>
          ) : (
            <div className="space-y-1">
              {threads.map((item) => {
                const selected =
                  mode === "view" && selectedThread?.slug === item.slug;
                return (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => void handleSelectItem(item.slug)}
                    className="w-full rounded-sm px-2.5 py-2 text-left transition-colors"
                    style={{
                      backgroundColor: selected
                        ? "var(--accent-subtle)"
                        : "transparent",
                      borderLeft: selected
                        ? "2px solid var(--accent-primary)"
                        : "2px solid transparent",
                    }}
                  >
                    <div className="truncate text-sm font-medium">
                      {item.title}
                    </div>
                    <div
                      className="truncate font-mono text-[11px] uppercase"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {item.status}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Document Canvas */}
        <div className="p-5">
          {mode !== "view" ? (
            tab === "sessions" ? (
              <form
                onSubmit={(e) => void handleSaveSession(e)}
                className="max-w-3xl space-y-4"
              >
                <h3 className="text-base font-semibold">
                  {mode === "create"
                    ? `New ${labels.sessions.singular}`
                    : `Edit ${labels.sessions.singular}`}
                </h3>
                <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
                  <div>
                    <label
                      htmlFor="session-title"
                      className="mb-1 block text-xs font-medium"
                    >
                      Title
                    </label>
                    <input
                      id="session-title"
                      type="text"
                      required
                      value={sessionTitle}
                      onChange={(e) => setSessionTitle(e.target.value)}
                      placeholder="Session 1: The Flooded Gate"
                      className="w-full rounded-sm border px-3 py-1.5 text-sm outline-none"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="session-number"
                      className="mb-1 block text-xs font-medium"
                    >
                      Number
                    </label>
                    <input
                      id="session-number"
                      type="number"
                      min={0}
                      value={sessionNumber}
                      onChange={(e) => setSessionNumber(e.target.value)}
                      className="w-full rounded-sm border px-3 py-1.5 text-sm outline-none"
                      style={inputStyle}
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="session-prep"
                    className="mb-1 block text-xs font-medium"
                  >
                    Pre-Session Prep
                  </label>
                  <textarea
                    id="session-prep"
                    rows={3}
                    value={sessionPrep}
                    onChange={(e) => setSessionPrep(e.target.value)}
                    className="w-full rounded-sm border px-3 py-2 text-sm outline-none"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label
                    htmlFor="session-play-log"
                    className="mb-1 block text-xs font-medium"
                  >
                    Live Play Log / Transcript
                  </label>
                  <textarea
                    id="session-play-log"
                    rows={3}
                    value={sessionPlayLog}
                    onChange={(e) => setSessionPlayLog(e.target.value)}
                    className="w-full rounded-sm border px-3 py-2 text-sm outline-none"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label
                    htmlFor="session-recap"
                    className="mb-1 block text-xs font-medium"
                  >
                    Post-Session Recap
                  </label>
                  <textarea
                    id="session-recap"
                    rows={3}
                    value={sessionRecap}
                    onChange={(e) => setSessionRecap(e.target.value)}
                    className="w-full rounded-sm border px-3 py-2 text-sm outline-none"
                    style={inputStyle}
                  />
                </div>
                <div
                  className="rounded-sm border-l-2 p-3"
                  style={{
                    backgroundColor: "var(--spoiler-dm-bg)",
                    borderLeftColor: "var(--spoiler-dm-border)",
                  }}
                >
                  <label
                    htmlFor="session-dm-only"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-medium"
                  >
                    <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
                    DM-Only Notes (Spoiler Gate protected)
                  </label>
                  <textarea
                    id="session-dm-only"
                    rows={3}
                    value={sessionDmOnly}
                    onChange={(e) => setSessionDmOnly(e.target.value)}
                    placeholder="Hidden secrets, unrevealed twists..."
                    className="w-full rounded-sm border px-3 py-2 text-sm outline-none"
                    style={inputStyle}
                  />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-sm px-4 py-1.5 text-xs font-medium"
                    style={{
                      backgroundColor: "var(--accent-primary)",
                      color: "#0d0f14",
                      opacity: saving ? 0.6 : 1,
                    }}
                  >
                    {saving ? "Saving..." : "Save Markdown"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("view")}
                    className="rounded-sm border px-3 py-1.5 text-xs"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : tab === "npcs" ? (
              <form
                onSubmit={(e) => void handleSaveNpc(e)}
                className="max-w-3xl space-y-4"
              >
                <h3 className="text-base font-semibold">
                  {mode === "create"
                    ? `New ${labels.npcs.singular}`
                    : `Edit ${labels.npcs.singular}`}
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="npc-name"
                      className="mb-1 block text-xs font-medium"
                    >
                      Name
                    </label>
                    <input
                      id="npc-name"
                      type="text"
                      required
                      value={npcName}
                      onChange={(e) => setNpcName(e.target.value)}
                      placeholder="Mira the Ferryman"
                      className="w-full rounded-sm border px-3 py-1.5 text-sm outline-none"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="npc-role"
                      className="mb-1 block text-xs font-medium"
                    >
                      Role / Title
                    </label>
                    <input
                      id="npc-role"
                      type="text"
                      value={npcRole}
                      onChange={(e) => setNpcRole(e.target.value)}
                      placeholder="River Guide"
                      className="w-full rounded-sm border px-3 py-1.5 text-sm outline-none"
                      style={inputStyle}
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="npc-voice-provider"
                      className="mb-1 block text-xs font-medium"
                    >
                      TTS Provider
                    </label>
                    <select
                      id="npc-voice-provider"
                      value={npcVoiceProvider}
                      onChange={(e) => setNpcVoiceProvider(e.target.value)}
                      className="w-full rounded-sm border px-3 py-1.5 text-sm outline-none"
                      style={inputStyle}
                    >
                      {VOICE_PROVIDERS.map((provider) => (
                        <option key={provider} value={provider}>
                          {provider}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="npc-voice-id"
                      className="mb-1 block text-xs font-medium"
                    >
                      Voice Identifier
                    </label>
                    <input
                      id="npc-voice-id"
                      type="text"
                      value={npcVoiceId}
                      onChange={(e) => setNpcVoiceId(e.target.value)}
                      placeholder="e.g. af_heart or elevenlabs voice ID"
                      className="w-full rounded-sm border px-3 py-1.5 font-mono text-sm outline-none"
                      style={inputStyle}
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="npc-relationships"
                    className="mb-1 block text-xs font-medium"
                  >
                    Relationships (one per line)
                  </label>
                  <textarea
                    id="npc-relationships"
                    rows={3}
                    value={npcRelationships}
                    onChange={(e) => setNpcRelationships(e.target.value)}
                    placeholder="Owes a debt to Captain Vane"
                    className="w-full rounded-sm border px-3 py-2 text-sm outline-none"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label
                    htmlFor="npc-public-knowledge"
                    className="mb-1 block text-xs font-medium"
                  >
                    Public Knowledge
                  </label>
                  <textarea
                    id="npc-public-knowledge"
                    rows={3}
                    value={npcPublicKnowledge}
                    onChange={(e) => setNpcPublicKnowledge(e.target.value)}
                    className="w-full rounded-sm border px-3 py-2 text-sm outline-none"
                    style={inputStyle}
                  />
                </div>
                <div
                  className="rounded-sm border-l-2 p-3"
                  style={{
                    backgroundColor: "var(--spoiler-dm-bg)",
                    borderLeftColor: "var(--spoiler-dm-border)",
                  }}
                >
                  <label
                    htmlFor="npc-dm-only"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-medium"
                  >
                    <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
                    DM-Only Notes (Spoiler Gate protected)
                  </label>
                  <textarea
                    id="npc-dm-only"
                    rows={3}
                    value={npcDmOnly}
                    onChange={(e) => setNpcDmOnly(e.target.value)}
                    placeholder="Hidden allegiance, secrets never revealed to players..."
                    className="w-full rounded-sm border px-3 py-2 text-sm outline-none"
                    style={inputStyle}
                  />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-sm px-4 py-1.5 text-xs font-medium"
                    style={{
                      backgroundColor: "var(--accent-primary)",
                      color: "#0d0f14",
                      opacity: saving ? 0.6 : 1,
                    }}
                  >
                    {saving ? "Saving..." : "Save Markdown"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("view")}
                    className="rounded-sm border px-3 py-1.5 text-xs"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <form
                onSubmit={(e) => void handleSaveThread(e)}
                className="max-w-3xl space-y-4"
              >
                <h3 className="text-base font-semibold">
                  {mode === "create"
                    ? `New ${labels["plot-threads"].singular}`
                    : `Edit ${labels["plot-threads"].singular}`}
                </h3>
                <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
                  <div>
                    <label
                      htmlFor="thread-title"
                      className="mb-1 block text-xs font-medium"
                    >
                      Title
                    </label>
                    <input
                      id="thread-title"
                      type="text"
                      required
                      value={threadTitle}
                      onChange={(e) => setThreadTitle(e.target.value)}
                      placeholder="The Sunken Crown"
                      className="w-full rounded-sm border px-3 py-1.5 text-sm outline-none"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="thread-status"
                      className="mb-1 block text-xs font-medium"
                    >
                      Status
                    </label>
                    <select
                      id="thread-status"
                      value={threadStatus}
                      onChange={(e) => setThreadStatus(e.target.value)}
                      className="w-full rounded-sm border px-3 py-1.5 text-sm outline-none"
                      style={inputStyle}
                    >
                      {PLOT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="thread-what-happened"
                    className="mb-1 block text-xs font-medium"
                  >
                    What Happened
                  </label>
                  <textarea
                    id="thread-what-happened"
                    rows={3}
                    value={threadWhatHappened}
                    onChange={(e) => setThreadWhatHappened(e.target.value)}
                    className="w-full rounded-sm border px-3 py-2 text-sm outline-none"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label
                    htmlFor="thread-tensions"
                    className="mb-1 block text-xs font-medium"
                  >
                    Active Tensions
                  </label>
                  <textarea
                    id="thread-tensions"
                    rows={3}
                    value={threadActiveTensions}
                    onChange={(e) => setThreadActiveTensions(e.target.value)}
                    className="w-full rounded-sm border px-3 py-2 text-sm outline-none"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label
                    htmlFor="thread-might-happen"
                    className="mb-1 block text-xs font-medium"
                  >
                    What Might Happen
                  </label>
                  <textarea
                    id="thread-might-happen"
                    rows={3}
                    value={threadWhatMightHappen}
                    onChange={(e) => setThreadWhatMightHappen(e.target.value)}
                    className="w-full rounded-sm border px-3 py-2 text-sm outline-none"
                    style={inputStyle}
                  />
                </div>
                <div
                  className="rounded-sm border-l-2 p-3"
                  style={{
                    backgroundColor: "var(--spoiler-dm-bg)",
                    borderLeftColor: "var(--spoiler-dm-border)",
                  }}
                >
                  <label
                    htmlFor="thread-dm-only"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-medium"
                  >
                    <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
                    DM-Only Notes (Spoiler Gate protected)
                  </label>
                  <textarea
                    id="thread-dm-only"
                    rows={3}
                    value={threadDmOnly}
                    onChange={(e) => setThreadDmOnly(e.target.value)}
                    placeholder="Hidden mastermind, secret clocks..."
                    className="w-full rounded-sm border px-3 py-2 text-sm outline-none"
                    style={inputStyle}
                  />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-sm px-4 py-1.5 text-xs font-medium"
                    style={{
                      backgroundColor: "var(--accent-primary)",
                      color: "#0d0f14",
                      opacity: saving ? 0.6 : 1,
                    }}
                  >
                    {saving ? "Saving..." : "Save Markdown"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("view")}
                    className="rounded-sm border px-3 py-1.5 text-xs"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )
          ) : activeDetailHeading && activeDetailSlug ? (
            <article className="max-w-3xl space-y-5">
              <header
                className="flex flex-wrap items-start justify-between gap-3 border-b pb-3"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div>
                  <h3 className="text-lg font-semibold">
                    {activeDetailHeading}
                  </h3>
                  <p
                    className="mt-0.5 font-mono text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {campaignSlug}/{tab}/{activeDetailSlug}.md
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSource((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded-sm border px-2.5 py-1 text-xs"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: showSource
                        ? "var(--bg-elevated)"
                        : "transparent",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {showSource ? (
                      <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
                    ) : (
                      <Code className="h-3.5 w-3.5" strokeWidth={1.5} />
                    )}
                    {showSource ? "Reader" : "Source"}
                  </button>
                  <button
                    type="button"
                    onClick={openEditForm}
                    className="inline-flex items-center gap-1 rounded-sm border px-2.5 py-1 text-xs"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCurrent()}
                    className="inline-flex items-center gap-1 rounded-sm border px-2.5 py-1 text-xs"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--danger)",
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Delete
                  </button>
                </div>
              </header>

              {showSource ? (
                <pre
                  className="overflow-x-auto whitespace-pre-wrap rounded-sm border p-4 font-mono text-xs leading-relaxed"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-primary)",
                  }}
                >
                  {activeDetailMarkdown}
                </pre>
              ) : tab === "sessions" && selectedSession ? (
                <div className="space-y-5">
                  <EditorialSection
                    heading="Pre-Session Prep"
                    content={selectedSession.prep}
                    emptyLabel="No prep notes recorded."
                  />
                  <EditorialSection
                    heading="Live Play Log"
                    content={selectedSession.play_log}
                    emptyLabel="No play log entries yet."
                  />
                  <EditorialSection
                    heading="Post-Session Recap"
                    content={selectedSession.recap}
                    emptyLabel="No recap written yet."
                  />
                  <DMOnlyBlock content={selectedSession.dm_only_notes} />
                </div>
              ) : tab === "npcs" && selectedNpc ? (
                <div className="space-y-5">
                  <div
                    className="flex flex-wrap gap-x-6 gap-y-2 rounded-sm border px-3.5 py-2.5 text-xs"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <div>
                      <span style={{ color: "var(--text-muted)" }}>Role: </span>
                      <span>{selectedNpc.role || "Unassigned"}</span>
                    </div>
                    <div>
                      <span style={{ color: "var(--text-muted)" }}>
                        TTS Provider:{" "}
                      </span>
                      <span className="font-mono">
                        {selectedNpc.voice.provider}
                      </span>
                    </div>
                    <div>
                      <span style={{ color: "var(--text-muted)" }}>
                        Voice ID:{" "}
                      </span>
                      <span className="font-mono">
                        {selectedNpc.voice.voice_id || "default"}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <h4
                      className="text-xs font-semibold uppercase tracking-wider"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Relationships
                    </h4>
                    {selectedNpc.relationships.length > 0 ? (
                      <ul className="list-disc space-y-1 pl-5 text-sm">
                        {selectedNpc.relationships.map((rel, idx) => (
                          <li key={idx}>{rel}</li>
                        ))}
                      </ul>
                    ) : (
                      <p
                        className="text-sm italic"
                        style={{ color: "var(--text-muted)" }}
                      >
                        No relationships recorded.
                      </p>
                    )}
                  </div>
                  <EditorialSection
                    heading="Public Knowledge"
                    content={selectedNpc.public_knowledge}
                    emptyLabel="No public knowledge recorded."
                  />
                  <DMOnlyBlock content={selectedNpc.dm_only_notes} />
                </div>
              ) : tab === "plot-threads" && selectedThread ? (
                <div className="space-y-5">
                  <div className="text-xs">
                    <span style={{ color: "var(--text-muted)" }}>Status: </span>
                    <span
                      className="rounded-sm border px-2 py-0.5 font-mono uppercase"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      {selectedThread.status}
                    </span>
                  </div>
                  <EditorialSection
                    heading="What Happened"
                    content={selectedThread.what_happened}
                    emptyLabel="Nothing logged yet."
                  />
                  <EditorialSection
                    heading="Active Tensions"
                    content={selectedThread.active_tensions}
                    emptyLabel="No active tensions recorded."
                  />
                  <EditorialSection
                    heading="What Might Happen"
                    content={selectedThread.what_might_happen}
                    emptyLabel="No future developments drafted."
                  />
                  <DMOnlyBlock content={selectedThread.dm_only_notes} />
                </div>
              ) : null}
            </article>
          ) : (
            <div className="py-12 text-center">
              <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                Select a {labels[tab].singular.toLowerCase()} or create a new
                one to persist it as Markdown.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
