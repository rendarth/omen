import { CSSProperties, FormEvent, useEffect, useState } from "react";
import { BookOpen, Code2, Lock, Pencil, Plus, Trash2 } from "lucide-react";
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
import { MarkdownProse } from "./MarkdownProse";
import { NPCDialogueBox } from "./NPCDialogueBox";
import { SynthesisBox } from "./SynthesisBox";
import { resolveTerm } from "./terminology";

type EntityTab = "sessions" | "npcs" | "plot-threads";

interface CampaignEntitiesPanelProps {
  campaignSlug: string;
  terminology?: Record<string, string>;
  controlledTab?: EntityTab;
}

const VOICE_PROVIDERS = ["local", "kokoro", "piper", "elevenlabs", "openai"];
const PLOT_STATUSES = ["active", "dormant", "resolved"];
const VISIBILITY_OPTIONS = ["public", "dm-only"];

function optionsWithCurrent(defaults: string[], current: string): string[] {
  const cleaned = current.trim();
  if (!cleaned || defaults.includes(cleaned)) return defaults;
  return [cleaned, ...defaults];
}

function nextSessionNumber(sessions: SessionSummary[]): number {
  return (
    sessions.reduce((max, s) => Math.max(max, s.session_number ?? 0), 0) + 1
  );
}

const INPUT_STYLE: CSSProperties = {
  backgroundColor: "var(--bg-elevated)",
  borderColor: "var(--border-subtle)",
  color: "var(--text-primary)",
  borderRadius: "var(--radius-sm)",
};

const PRIMARY_BTN_STYLE: CSSProperties = {
  backgroundColor: "var(--accent-primary)",
  color: "var(--bg-canvas)",
  borderRadius: "var(--radius-sm)",
};

function DMOnlyPill({ label = "DM Only" }: { label?: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider"
      style={{
        borderColor: "var(--spoiler-dm-border)",
        backgroundColor: "var(--spoiler-dm-bg)",
        color: "var(--text-primary)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <Lock className="h-3 w-3" strokeWidth={1.5} />
      {label}
    </span>
  );
}

function DMOnlyBlock({ content }: { content: string }) {
  return (
    <div
      className="border-l-2 px-4 py-3"
      style={{
        backgroundColor: "var(--spoiler-dm-bg)",
        borderLeftColor: "var(--spoiler-dm-border)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <div className="mb-2 flex items-center gap-2">
        <DMOnlyPill />
        <span className="text-xs" style={{ color: "var(--text-muted)" }}>
          Hidden from AI NPCs by Spoiler Gate
        </span>
      </div>
      {content.trim() ? (
        <MarkdownProse content={content} />
      ) : (
        <p className="text-sm italic" style={{ color: "var(--text-muted)" }}>
          No restricted DM-only notes.
        </p>
      )}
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
        <MarkdownProse content={content} />
      ) : (
        <p className="text-sm italic" style={{ color: "var(--text-muted)" }}>
          {emptyLabel}
        </p>
      )}
    </div>
  );
}

function EntityListItem({
  title,
  subtitle,
  isDmOnly,
  selected,
  onSelect,
}: {
  title: string;
  subtitle: string;
  isDmOnly: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="w-full px-2.5 py-2 text-left transition-colors"
      style={{
        backgroundColor: selected ? "var(--accent-subtle)" : "transparent",
        borderLeft: selected
          ? "2px solid var(--accent-primary)"
          : "2px solid transparent",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="truncate text-sm font-medium">{title}</span>
        {isDmOnly && (
          <Lock
            className="h-3 w-3 shrink-0"
            strokeWidth={1.5}
            style={{ color: "var(--spoiler-dm-border)" }}
          />
        )}
      </div>
      <div
        className="truncate font-mono text-[11px]"
        style={{ color: "var(--text-muted)" }}
      >
        {subtitle}
      </div>
    </button>
  );
}

function DMOnlyField({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div
      className="border-l-2 p-3"
      style={{
        backgroundColor: "var(--spoiler-dm-bg)",
        borderLeftColor: "var(--spoiler-dm-border)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <label
        htmlFor={id}
        className="mb-1.5 flex items-center gap-1.5 text-xs font-medium"
      >
        <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
        DM-Only Notes (Spoiler Gate protected)
      </label>
      <textarea
        id={id}
        rows={3}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full border px-3 py-2 text-sm outline-none"
        style={INPUT_STYLE}
      />
    </div>
  );
}

function VisibilityField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium">
        Visibility
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full border px-3 py-1.5 text-sm outline-none"
        style={INPUT_STYLE}
      >
        {optionsWithCurrent(VISIBILITY_OPTIONS, value).map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
}

function FormActions({
  saving,
  onCancel,
}: {
  saving: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="flex items-center gap-2 pt-1">
      <button
        type="submit"
        disabled={saving}
        className="px-4 py-1.5 text-xs font-medium"
        style={{
          ...PRIMARY_BTN_STYLE,
          opacity: saving ? 0.6 : 1,
        }}
      >
        {saving ? "Saving..." : "Save Markdown"}
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="border px-3 py-1.5 text-xs"
        style={{
          borderColor: "var(--border-subtle)",
          color: "var(--text-secondary)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        Cancel
      </button>
    </div>
  );
}

export function CampaignEntitiesPanel({
  campaignSlug,
  terminology,
  controlledTab,
}: CampaignEntitiesPanelProps) {
  const labels: Record<EntityTab, { singular: string; plural: string }> = {
    sessions: {
      singular: resolveTerm(terminology, "session"),
      plural: resolveTerm(terminology, "sessions"),
    },
    npcs: {
      singular: resolveTerm(terminology, "npc"),
      plural: resolveTerm(terminology, "npcs"),
    },
    "plot-threads": {
      singular: resolveTerm(terminology, "plot_thread"),
      plural: resolveTerm(terminology, "plot_threads"),
    },
  };

  const [internalTab, setInternalTab] = useState<EntityTab>(
    controlledTab ?? "sessions"
  );
  const tab = controlledTab ?? internalTab;
  const setTab = setInternalTab;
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
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Session form state
  const [sessionTitle, setSessionTitle] = useState("");
  const [sessionNumber, setSessionNumber] = useState("");
  const [sessionVisibility, setSessionVisibility] = useState("public");
  const [sessionPrep, setSessionPrep] = useState("");
  const [sessionPlayLog, setSessionPlayLog] = useState("");
  const [sessionRecap, setSessionRecap] = useState("");
  const [sessionDmOnly, setSessionDmOnly] = useState("");

  // NPC form state
  const [npcName, setNpcName] = useState("");
  const [npcRole, setNpcRole] = useState("");
  const [npcVisibility, setNpcVisibility] = useState("public");
  const [npcVoiceProvider, setNpcVoiceProvider] = useState("local");
  const [npcVoiceId, setNpcVoiceId] = useState("");
  const [npcRelationships, setNpcRelationships] = useState("");
  const [npcPublicKnowledge, setNpcPublicKnowledge] = useState("");
  const [npcDmOnly, setNpcDmOnly] = useState("");

  // Plot Thread form state
  const [threadTitle, setThreadTitle] = useState("");
  const [threadStatus, setThreadStatus] = useState("active");
  const [threadVisibility, setThreadVisibility] = useState("public");
  const [threadWhatHappened, setThreadWhatHappened] = useState("");
  const [threadActiveTensions, setThreadActiveTensions] = useState("");
  const [threadWhatMightHappen, setThreadWhatMightHappen] = useState("");
  const [threadDmOnly, setThreadDmOnly] = useState("");

  async function refreshCurrentTab(options?: {
    selectSlug?: string;
    autoSelectFirst?: boolean;
  }) {
    setLoading(true);
    setError(null);
    const selectSlug = options?.selectSlug;
    const autoSelectFirst = options?.autoSelectFirst ?? false;
    try {
      if (tab === "sessions") {
        const items = await listSessions(campaignSlug);
        setSessions(items);
        if (selectSlug) {
          setSelectedSession(await getSession(campaignSlug, selectSlug));
        } else if (items.length === 0) {
          setSelectedSession(null);
        } else if (autoSelectFirst) {
          setSelectedSession(await getSession(campaignSlug, items[0].slug));
        }
      } else if (tab === "npcs") {
        const items = await listNPCs(campaignSlug);
        setNpcs(items);
        if (selectSlug) {
          setSelectedNpc(await getNPC(campaignSlug, selectSlug));
        } else if (items.length === 0) {
          setSelectedNpc(null);
        } else if (autoSelectFirst) {
          setSelectedNpc(await getNPC(campaignSlug, items[0].slug));
        }
      } else {
        const items = await listPlotThreads(campaignSlug);
        setThreads(items);
        if (selectSlug) {
          setSelectedThread(await getPlotThread(campaignSlug, selectSlug));
        } else if (items.length === 0) {
          setSelectedThread(null);
        } else if (autoSelectFirst) {
          setSelectedThread(await getPlotThread(campaignSlug, items[0].slug));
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
    setConfirmingDelete(false);
    void refreshCurrentTab({ autoSelectFirst: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignSlug, tab]);

  function openCreateForm() {
    setError(null);
    setShowSource(false);
    setConfirmingDelete(false);
    if (tab === "sessions") {
      setSessionTitle("");
      setSessionNumber(String(nextSessionNumber(sessions)));
      setSessionVisibility("public");
      setSessionPrep("");
      setSessionPlayLog("");
      setSessionRecap("");
      setSessionDmOnly("");
    } else if (tab === "npcs") {
      setNpcName("");
      setNpcRole("");
      setNpcVisibility("public");
      setNpcVoiceProvider("local");
      setNpcVoiceId("");
      setNpcRelationships("");
      setNpcPublicKnowledge("");
      setNpcDmOnly("");
    } else {
      setThreadTitle("");
      setThreadStatus("active");
      setThreadVisibility("public");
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
    setConfirmingDelete(false);
    if (tab === "sessions" && selectedSession) {
      setSessionTitle(selectedSession.title);
      setSessionNumber(
        selectedSession.session_number !== null
          ? String(selectedSession.session_number)
          : ""
      );
      setSessionVisibility(selectedSession.visibility);
      setSessionPrep(selectedSession.prep);
      setSessionPlayLog(selectedSession.play_log);
      setSessionRecap(selectedSession.recap);
      setSessionDmOnly(selectedSession.dm_only_notes);
      setMode("edit");
    } else if (tab === "npcs" && selectedNpc) {
      setNpcName(selectedNpc.name);
      setNpcRole(selectedNpc.role);
      setNpcVisibility(selectedNpc.visibility);
      setNpcVoiceProvider(selectedNpc.voice.provider);
      setNpcVoiceId(selectedNpc.voice.voice_id);
      setNpcRelationships(selectedNpc.relationships.join("\n"));
      setNpcPublicKnowledge(selectedNpc.public_knowledge);
      setNpcDmOnly(selectedNpc.dm_only_notes);
      setMode("edit");
    } else if (tab === "plot-threads" && selectedThread) {
      setThreadTitle(selectedThread.title);
      setThreadStatus(selectedThread.status);
      setThreadVisibility(selectedThread.visibility);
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
    setConfirmingDelete(false);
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

  async function runSave(
    action: () => Promise<string>,
    fallbackMessage: string
  ) {
    setError(null);
    setSaving(true);
    try {
      const savedSlug = await action();
      setMode("view");
      await refreshCurrentTab({ selectSlug: savedSlug });
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackMessage);
    } finally {
      setSaving(false);
    }
  }

  function handleSaveSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedNum = sessionNumber.trim()
      ? Number.parseInt(sessionNumber.trim(), 10)
      : null;
    const payload = {
      title: sessionTitle.trim(),
      session_number: Number.isNaN(parsedNum) ? null : parsedNum,
      visibility: sessionVisibility,
      prep: sessionPrep,
      play_log: sessionPlayLog,
      recap: sessionRecap,
      dm_only_notes: sessionDmOnly,
    };
    const editing = mode === "edit" ? selectedSession : null;
    if (mode === "edit" && !editing) {
      setError("Select an entry before saving.");
      return;
    }
    void runSave(async () => {
      const saved =
        mode === "create" || !editing
          ? await createSession(campaignSlug, payload)
          : await updateSession(campaignSlug, editing.slug, payload);
      setSelectedSession(saved);
      return saved.slug;
    }, "Failed to save session");
  }

  function handleSaveNpc(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = {
      name: npcName.trim(),
      role: npcRole.trim(),
      visibility: npcVisibility,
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
    const editing = mode === "edit" ? selectedNpc : null;
    if (mode === "edit" && !editing) {
      setError("Select an entry before saving.");
      return;
    }
    void runSave(async () => {
      const saved =
        mode === "create" || !editing
          ? await createNPC(campaignSlug, payload)
          : await updateNPC(campaignSlug, editing.slug, payload);
      setSelectedNpc(saved);
      return saved.slug;
    }, "Failed to save NPC");
  }

  function handleSaveThread(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = {
      title: threadTitle.trim(),
      status: threadStatus.trim() || "active",
      visibility: threadVisibility,
      what_happened: threadWhatHappened,
      active_tensions: threadActiveTensions,
      what_might_happen: threadWhatMightHappen,
      dm_only_notes: threadDmOnly,
    };
    const editing = mode === "edit" ? selectedThread : null;
    if (mode === "edit" && !editing) {
      setError("Select an entry before saving.");
      return;
    }
    void runSave(async () => {
      const saved =
        mode === "create" || !editing
          ? await createPlotThread(campaignSlug, payload)
          : await updatePlotThread(campaignSlug, editing.slug, payload);
      setSelectedThread(saved);
      return saved.slug;
    }, "Failed to save plot thread");
  }

  async function handleConfirmDelete() {
    setError(null);
    setConfirmingDelete(false);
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
      await refreshCurrentTab({ autoSelectFirst: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete entry");
    }
  }

  const activeDetail =
    tab === "sessions" && selectedSession
      ? {
          heading: selectedSession.title,
          slug: selectedSession.slug,
          visibility: selectedSession.visibility,
          markdown: selectedSession.markdown,
        }
      : tab === "npcs" && selectedNpc
        ? {
            heading: selectedNpc.name,
            slug: selectedNpc.slug,
            visibility: selectedNpc.visibility,
            markdown: selectedNpc.markdown,
          }
        : tab === "plot-threads" && selectedThread
          ? {
              heading: selectedThread.title,
              slug: selectedThread.slug,
              visibility: selectedThread.visibility,
              markdown: selectedThread.markdown,
            }
          : null;

  const listItems =
    tab === "sessions"
      ? sessions.map((s) => ({
          slug: s.slug,
          title: s.title,
          subtitle: `${s.session_number !== null ? `#${s.session_number} · ` : ""}${s.slug}.md`,
          isDmOnly: s.visibility === "dm-only",
        }))
      : tab === "npcs"
        ? npcs.map((n) => ({
            slug: n.slug,
            title: n.name,
            subtitle: n.role || n.voice.provider,
            isDmOnly: n.visibility === "dm-only",
          }))
        : threads.map((t) => ({
            slug: t.slug,
            title: t.title,
            subtitle: t.status.toUpperCase(),
            isDmOnly: t.visibility === "dm-only",
          }));

  return (
    <section
      className="border"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        borderRadius: "var(--radius-md)",
      }}
    >
      {/* Tab Navigation Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-1">
          {(["sessions", "npcs", "plot-threads"] as EntityTab[]).map((key) => {
            const isActive = tab === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={isActive}
                onClick={() => setTab(key)}
                className="px-3 py-1.5 text-xs font-medium tracking-wide transition-colors"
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
                  borderRadius: "var(--radius-sm)",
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
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
          style={PRIMARY_BTN_STYLE}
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
            backgroundColor: "var(--danger-subtle)",
            color: "var(--text-primary)",
          }}
        >
          {error}
        </div>
      )}

      {/* Split Editorial Workspace: Index List + Active Document */}
      <div className="grid min-h-[360px] md:grid-cols-[240px_1fr]">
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
          ) : listItems.length === 0 ? (
            <p className="px-2 py-3 text-xs" style={{ color: "var(--text-muted)" }}>
              No {labels[tab].plural.toLowerCase()} yet.
            </p>
          ) : (
            <div className="space-y-1">
              {listItems.map((item) => (
                <EntityListItem
                  key={item.slug}
                  title={item.title}
                  subtitle={item.subtitle}
                  isDmOnly={item.isDmOnly}
                  selected={mode === "view" && activeDetail?.slug === item.slug}
                  onSelect={() => void handleSelectItem(item.slug)}
                />
              ))}
            </div>
          )}
        </aside>

        {/* Document Canvas */}
        <div className="p-5">
          {mode !== "view" ? (
            tab === "sessions" ? (
              <form onSubmit={handleSaveSession} className="max-w-3xl space-y-4">
                <h3 className="text-base font-semibold">
                  {mode === "create"
                    ? `New ${labels.sessions.singular}`
                    : `Edit ${labels.sessions.singular}`}
                </h3>
                <div className="grid gap-3 sm:grid-cols-[1fr_100px_130px]">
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
                      className="w-full border px-3 py-1.5 text-sm outline-none"
                      style={INPUT_STYLE}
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
                      className="w-full border px-3 py-1.5 text-sm outline-none"
                      style={INPUT_STYLE}
                    />
                  </div>
                  <VisibilityField
                    id="session-visibility"
                    value={sessionVisibility}
                    onChange={setSessionVisibility}
                  />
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
                    className="w-full border px-3 py-2 text-sm outline-none"
                    style={INPUT_STYLE}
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
                    className="w-full border px-3 py-2 text-sm outline-none"
                    style={INPUT_STYLE}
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
                    className="w-full border px-3 py-2 text-sm outline-none"
                    style={INPUT_STYLE}
                  />
                </div>
                <DMOnlyField
                  id="session-dm-only"
                  value={sessionDmOnly}
                  onChange={setSessionDmOnly}
                  placeholder="Hidden secrets, unrevealed twists..."
                />
                <FormActions saving={saving} onCancel={() => setMode("view")} />
              </form>
            ) : tab === "npcs" ? (
              <form onSubmit={handleSaveNpc} className="max-w-3xl space-y-4">
                <h3 className="text-base font-semibold">
                  {mode === "create"
                    ? `New ${labels.npcs.singular}`
                    : `Edit ${labels.npcs.singular}`}
                </h3>
                <div className="grid gap-3 sm:grid-cols-[1fr_1fr_130px]">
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
                      className="w-full border px-3 py-1.5 text-sm outline-none"
                      style={INPUT_STYLE}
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
                      className="w-full border px-3 py-1.5 text-sm outline-none"
                      style={INPUT_STYLE}
                    />
                  </div>
                  <VisibilityField
                    id="npc-visibility"
                    value={npcVisibility}
                    onChange={setNpcVisibility}
                  />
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
                      className="w-full border px-3 py-1.5 text-sm outline-none"
                      style={INPUT_STYLE}
                    >
                      {optionsWithCurrent(VOICE_PROVIDERS, npcVoiceProvider).map(
                        (provider) => (
                          <option key={provider} value={provider}>
                            {provider}
                          </option>
                        )
                      )}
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
                      className="w-full border px-3 py-1.5 font-mono text-sm outline-none"
                      style={INPUT_STYLE}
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
                    className="w-full border px-3 py-2 text-sm outline-none"
                    style={INPUT_STYLE}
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
                    className="w-full border px-3 py-2 text-sm outline-none"
                    style={INPUT_STYLE}
                  />
                </div>
                <DMOnlyField
                  id="npc-dm-only"
                  value={npcDmOnly}
                  onChange={setNpcDmOnly}
                  placeholder="Hidden allegiance, secrets never revealed to players..."
                />
                <FormActions saving={saving} onCancel={() => setMode("view")} />
              </form>
            ) : (
              <form onSubmit={handleSaveThread} className="max-w-3xl space-y-4">
                <h3 className="text-base font-semibold">
                  {mode === "create"
                    ? `New ${labels["plot-threads"].singular}`
                    : `Edit ${labels["plot-threads"].singular}`}
                </h3>
                <div className="grid gap-3 sm:grid-cols-[1fr_140px_130px]">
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
                      className="w-full border px-3 py-1.5 text-sm outline-none"
                      style={INPUT_STYLE}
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
                      className="w-full border px-3 py-1.5 text-sm outline-none"
                      style={INPUT_STYLE}
                    >
                      {optionsWithCurrent(PLOT_STATUSES, threadStatus).map(
                        (st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <VisibilityField
                    id="thread-visibility"
                    value={threadVisibility}
                    onChange={setThreadVisibility}
                  />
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
                    className="w-full border px-3 py-2 text-sm outline-none"
                    style={INPUT_STYLE}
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
                    className="w-full border px-3 py-2 text-sm outline-none"
                    style={INPUT_STYLE}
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
                    className="w-full border px-3 py-2 text-sm outline-none"
                    style={INPUT_STYLE}
                  />
                </div>
                <DMOnlyField
                  id="thread-dm-only"
                  value={threadDmOnly}
                  onChange={setThreadDmOnly}
                  placeholder="Hidden mastermind, secret clocks..."
                />
                <FormActions saving={saving} onCancel={() => setMode("view")} />
              </form>
            )
          ) : activeDetail ? (
            <article className="max-w-3xl space-y-5">
              <header
                className="flex flex-wrap items-start justify-between gap-3 border-b pb-3"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-semibold">
                      {activeDetail.heading}
                    </h3>
                    {activeDetail.visibility === "dm-only" && (
                      <DMOnlyPill label="DM Only File" />
                    )}
                  </div>
                  <p
                    className="mt-0.5 font-mono text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {campaignSlug}/{tab}/{activeDetail.slug}.md
                  </p>
                </div>
                <div className="flex items-center gap-2">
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
                      <BookOpen
                        className="h-3.5 w-3.5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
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
                      <Code2
                        className="h-3.5 w-3.5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      Source
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={openEditForm}
                    className="inline-flex items-center gap-1 border px-2.5 py-1 text-xs"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Edit
                  </button>
                  {confirmingDelete ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleConfirmDelete()}
                        className="border px-2.5 py-1 text-xs font-medium"
                        style={{
                          borderColor: "var(--danger)",
                          backgroundColor: "var(--danger-subtle)",
                          color: "var(--danger)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(false)}
                        className="border px-2.5 py-1 text-xs"
                        style={{
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-secondary)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(true)}
                      className="inline-flex items-center gap-1 border px-2.5 py-1 text-xs"
                      style={{
                        borderColor: "var(--border-subtle)",
                        color: "var(--danger)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Delete
                    </button>
                  )}
                </div>
              </header>

              {showSource ? (
                <pre
                  className="overflow-x-auto whitespace-pre-wrap border p-4 text-xs leading-relaxed"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-primary)",
                    borderRadius: "var(--radius-sm)",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  {activeDetail.markdown}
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
                  <SynthesisBox
                    campaignSlug={campaignSlug}
                    entityType="session"
                    entitySlug={selectedSession.slug}
                  />
                </div>
              ) : tab === "npcs" && selectedNpc ? (
                <div className="space-y-5">
                  <div
                    className="flex flex-wrap gap-x-6 gap-y-2 border px-3.5 py-2.5 text-xs"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-subtle)",
                      borderRadius: "var(--radius-sm)",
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
                  <NPCDialogueBox
                    campaignSlug={campaignSlug}
                    npcSlug={selectedNpc.slug}
                    npcName={selectedNpc.name}
                  />
                </div>
              ) : tab === "plot-threads" && selectedThread ? (
                <div className="space-y-5">
                  <div className="text-xs">
                    <span style={{ color: "var(--text-muted)" }}>Status: </span>
                    <span
                      className="border px-2 py-0.5 font-mono uppercase"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                        borderRadius: "var(--radius-sm)",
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
                  <SynthesisBox
                    campaignSlug={campaignSlug}
                    entityType="plot-thread"
                    entitySlug={selectedThread.slug}
                  />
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
