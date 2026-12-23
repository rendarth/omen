import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, LayoutDashboard, Pencil, Sparkles, Trash2 } from "lucide-react";
import {
  createSession,
  deleteSession,
  getSession,
  listSessions,
  updateSession,
  type SessionDetail,
  type SessionSummary,
} from "../api";
import { Card } from "../components/Card";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { SplitLedgerFolio } from "../components/SplitLedgerFolio";
import { DocumentViewToggle } from "../DocumentViewToggle";
import { SynthesisBox } from "../SynthesisBox";
import { useTerms } from "../terminology";
import { AdventureRailRibbon } from "../workspace/AdventureRailRibbon";
import { InlineProseSection } from "../workspace/InlineProseSection";
import { LiveReferenceDesk } from "../workspace/LiveReferenceDesk";
import {
  useOptionalRightDrawer,
  type SynthesisTarget,
} from "../workspace/RightDrawerContext";
import { SessionFields, type SessionForm } from "./EntityForms";
import { GenerateNextSessionPanel } from "./GenerateNextSessionPanel";
import { SessionZeroPanel } from "./SessionZeroPanel";
import type { DetailProps, EntityContext } from "./types";
import { DMOnlyCard } from "./ui";

function appendDmNotes(existing: string, draft: string): string {
  const trimmedDraft = draft.trim();
  if (!trimmedDraft) return existing;
  const trimmedExisting = existing.trimEnd();
  return trimmedExisting ? `${trimmedExisting}\n\n${trimmedDraft}` : trimmedDraft;
}

export function SessionView({
  detail,
  ctx,
  onDetailUpdated,
}: DetailProps<SessionDetail>) {
  const terms = useTerms();
  const label = terms.session;
  const rightDrawer = useOptionalRightDrawer();
  const latestRef = useRef({ detail, onDetailUpdated });
  useEffect(() => {
    latestRef.current = { detail, onDetailUpdated };
  }, [detail, onDetailUpdated]);

  const synthesisTarget = useMemo<SynthesisTarget>(
    () => ({
      campaignSlug: ctx.campaignSlug,
      entityType: "session",
      entitySlug: detail.slug,
      entityTitle: detail.title,
      agents: ctx.synthesisAgents,
      campaignDefaultAgents: ctx.campaignDefaultAgents,
      profileDefaultAgents: ctx.profileDefaultAgents,
      onAppendToDmNotes: async (draft) => {
        const current = latestRef.current;
        const updated = await updateSession(ctx.campaignSlug, current.detail.slug, {
          title: current.detail.title,
          session_number: current.detail.session_number,
          visibility: current.detail.visibility,
          prep: current.detail.prep,
          play_log: current.detail.play_log,
          recap: current.detail.recap,
          dm_only_notes: appendDmNotes(current.detail.dm_only_notes, draft),
        });
        current.onDetailUpdated?.(updated);
      },
    }),
    [
      ctx.campaignSlug,
      ctx.synthesisAgents,
      ctx.campaignDefaultAgents,
      ctx.profileDefaultAgents,
      detail.slug,
      detail.title,
    ]
  );

  const synthesisTargetRef = useRef(synthesisTarget);
  useEffect(() => {
    synthesisTargetRef.current = synthesisTarget;
  }, [synthesisTarget]);

  const registerSynthesisTarget = rightDrawer?.registerSynthesisTarget;
  useEffect(() => {
    if (!registerSynthesisTarget) return;
    registerSynthesisTarget(synthesisTargetRef.current);
    return () => registerSynthesisTarget(null);
  }, [registerSynthesisTarget, ctx.campaignSlug, detail.slug, detail.title]);

  return (
    <div className="space-y-6">
      {detail.session_number === 0 && (
        <SessionZeroPanel
          detail={detail}
          ctx={ctx}
          onDetailUpdated={onDetailUpdated}
        />
      )}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <Card variant="elevated" bodyClassName="space-y-5">
          <InlineProseSection
            heading={`Pre-${label} Prep`}
            content={detail.prep}
            emptyLabel="No prep notes recorded."
            onSave={async (nextPrep) => {
              const updated = await updateSession(ctx.campaignSlug, detail.slug, {
                title: detail.title,
                session_number: detail.session_number,
                visibility: detail.visibility,
                prep: nextPrep,
                play_log: detail.play_log,
                recap: detail.recap,
                dm_only_notes: detail.dm_only_notes,
              });
              onDetailUpdated?.(updated);
            }}
          />
          <InlineProseSection
            heading="Live Play Log"
            content={detail.play_log}
            emptyLabel="No play log entries yet."
            onSave={async (nextPlayLog) => {
              const updated = await updateSession(ctx.campaignSlug, detail.slug, {
                title: detail.title,
                session_number: detail.session_number,
                visibility: detail.visibility,
                prep: detail.prep,
                play_log: nextPlayLog,
                recap: detail.recap,
                dm_only_notes: detail.dm_only_notes,
              });
              onDetailUpdated?.(updated);
            }}
          />
          <InlineProseSection
            heading={`Post-${label} Recap`}
            content={detail.recap}
            emptyLabel="No recap written yet."
            onSave={async (nextRecap) => {
              const updated = await updateSession(ctx.campaignSlug, detail.slug, {
                title: detail.title,
                session_number: detail.session_number,
                visibility: detail.visibility,
                prep: detail.prep,
                play_log: detail.play_log,
                recap: nextRecap,
                dm_only_notes: detail.dm_only_notes,
              });
              onDetailUpdated?.(updated);
            }}
          />
        </Card>

        <div className="space-y-4">
          <LiveReferenceDesk campaignSlug={ctx.campaignSlug} />
          <DMOnlyCard notes={detail.dm_only_notes}>
            {rightDrawer ? (
              <button
                type="button"
                onClick={() => rightDrawer.openSynthesis(synthesisTarget)}
                className="inline-flex cursor-pointer items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-90"
                style={{
                  borderColor: "var(--border-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <Sparkles
                  className="h-3.5 w-3.5"
                  strokeWidth={1.5}
                  style={{ color: "var(--accent-primary)" }}
                  aria-hidden="true"
                />
                <span>Open {terms.dm} Synthesis</span>
              </button>
            ) : (
              <SynthesisBox
                key={`session-${ctx.campaignSlug}-${detail.slug}`}
                campaignSlug={ctx.campaignSlug}
                entityType="session"
                entitySlug={detail.slug}
                agents={ctx.synthesisAgents}
                campaignDefaultAgents={ctx.campaignDefaultAgents}
                profileDefaultAgents={ctx.profileDefaultAgents}
                onAppendToDmNotes={synthesisTarget.onAppendToDmNotes}
              />
            )}
          </DMOnlyCard>
        </div>
      </div>
    </div>
  );
}

const EMPTY_FORM: SessionForm = {
  title: "",
  number: "",
  visibility: "public",
  prep: "",
  playLog: "",
  recap: "",
  dmOnly: "",
  toneOverride: null,
};

function toForm(d: SessionDetail): SessionForm {
  return {
    title: d.title,
    number: d.session_number !== null ? String(d.session_number) : "",
    visibility: d.visibility,
    prep: d.prep,
    playLog: d.play_log,
    recap: d.recap,
    dmOnly: d.dm_only_notes,
    toneOverride: d.tone_override ?? null,
  };
}

interface SessionFolioWorkspaceProps {
  ctx: EntityContext;
  initialSelectedSlug?: string | null;
  liveMode?: boolean;
}

export function SessionFolioWorkspace({
  ctx,
  initialSelectedSlug,
  liveMode = false,
}: SessionFolioWorkspaceProps) {
  const terms = useTerms();
  const rightDrawer = useOptionalRightDrawer();
  const [items, setItems] = useState<SessionSummary[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(initialSelectedSlug ?? null);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<"view" | "create" | "edit">("view");
  const [form, setForm] = useState<SessionForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [tableDeskFocused, setTableDeskFocused] = useState(false);
  const isTableDesk = liveMode || tableDeskFocused;

  const createdVersion =
    rightDrawer?.lastCreated?.kind === "session"
      ? rightDrawer.lastCreated.version
      : 0;

  const refreshList = useCallback(async () => {
    const list = await listSessions(ctx.campaignSlug);
    setItems(list);
    return list;
  }, [ctx.campaignSlug]);

  useEffect(() => {
    let cancelled = false;
    void listSessions(ctx.campaignSlug)
      .then((list) => {
        if (cancelled) return;
        setItems(list);
        setError(null);
        setSelectedSlug((prev) => {
          if (prev && list.some((s) => s.slug === prev)) return prev;
          if (initialSelectedSlug && list.some((s) => s.slug === initialSelectedSlug)) {
            return initialSelectedSlug;
          }
          return list[0]?.slug ?? null;
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : `Failed to load ${terms.sessions}.`);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ctx.campaignSlug, createdVersion, initialSelectedSlug, terms.sessions]);

  useEffect(() => {
    if (!selectedSlug) return;
    let cancelled = false;
    void getSession(ctx.campaignSlug, selectedSlug)
      .then((d) => {
        if (!cancelled) {
          setDetail(d);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load session.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [ctx.campaignSlug, selectedSlug]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const parsedNum = form.number.trim() === "" ? null : Number(form.number);
      const payload = {
        title: form.title.trim(),
        session_number: parsedNum !== null && !Number.isNaN(parsedNum) ? parsedNum : null,
        visibility: form.visibility,
        prep: form.prep,
        play_log: form.playLog,
        recap: form.recap,
        dm_only_notes: form.dmOnly,
        tone_override: form.toneOverride,
      };
      const saved =
        mode === "edit" && detail
          ? await updateSession(ctx.campaignSlug, detail.slug, payload)
          : await createSession(ctx.campaignSlug, payload);
      await refreshList();
      setSelectedSlug(saved.slug);
      setDetail(saved);
      setMode("view");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!detail) return;
    try {
      await deleteSession(ctx.campaignSlug, detail.slug);
      setConfirmDelete(false);
      const remaining = await refreshList();
      setSelectedSlug(remaining[0]?.slug ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete.");
    }
  }

  // Focused Tri-Pane Table Desk mode
  if (isTableDesk && detail && mode === "view") {
    return (
      <div
        data-live-focus="true"
        className="flex h-full min-h-0 flex-col overflow-y-auto p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTableDeskFocused(false)}
              className="inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-1.5 text-xs font-medium"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Back to {terms.sessions}</span>
            </button>
            <h2
              className="text-xl font-semibold"
              style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
            >
              {detail.title}
            </h2>
          </div>
          <DocumentViewToggle showSource={showSource} onChange={setShowSource} />
        </div>

        <AdventureRailRibbon campaignSlug={ctx.campaignSlug} />

        {showSource ? (
          <pre
            className="overflow-x-auto border p-4 font-mono text-xs"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
              borderRadius: "var(--radius-md)",
            }}
          >
            {detail.markdown}
          </pre>
        ) : (
          <SessionView detail={detail} ctx={ctx} onDetailUpdated={setDetail} />
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {error && (
        <div
          role="alert"
          className="border-b px-5 py-2 text-xs"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
            color: "var(--accent-primary)",
          }}
        >
          {error}
        </div>
      )}

      {generateOpen && detail && (
        <div className="border-b p-4" style={{ borderColor: "var(--border-subtle)" }}>
          <GenerateNextSessionPanel
            campaignSlug={ctx.campaignSlug}
            previousSessionSlug={detail.slug}
            onClose={() => setGenerateOpen(false)}
            onGenerated={(generated) => {
              setGenerateOpen(false);
              void refreshList();
              setSelectedSlug(generated.slug);
              setDetail(generated);
            }}
          />
        </div>
      )}

      <div className="min-h-0 flex-1">
        <SplitLedgerFolio
          title={terms.sessions}
          countLabel={`${items.length} ${items.length === 1 ? terms.session.toLowerCase() : terms.sessions.toLowerCase()}`}
          filterPlaceholder={`Filter ${terms.sessions.toLowerCase()}…`}
          items={items}
          selectedId={selectedSlug}
          onSelect={(slug) => {
            setSelectedSlug(slug);
            setMode("view");
          }}
          getItemKey={(s) => s.slug}
          getItemTitle={(s) => s.title}
          getItemSubline={(s) =>
            `${s.session_number !== null ? `#${s.session_number} · ` : ""}${s.slug}.md`
          }
          getItemBadge={(s) =>
            s.session_number !== null ? (
              <span
                className="border px-1.5 py-0.5 font-mono text-[10px]"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-muted)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                #{s.session_number}
              </span>
            ) : null
          }
          primaryAction={{
            label: `New ${terms.session}`,
            onClick: () => {
              setForm(EMPTY_FORM);
              setMode("create");
            },
          }}
          overflowActions={[
            {
              label: `Generate Next ${terms.session}`,
              onClick: () => setGenerateOpen((prev) => !prev),
            },
          ]}
          loading={loading}
          emptyListMessage={`No ${terms.sessions.toLowerCase()} yet.`}
          renderFolio={() => {
            if (mode === "create" || mode === "edit") {
              return (
                <form onSubmit={(e) => void handleSave(e)} className="mx-auto max-w-3xl space-y-4">
                  <div className="flex items-center justify-between">
                    <h3
                      className="text-lg font-semibold"
                      style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                    >
                      {mode === "edit" ? `Edit ${detail?.title ?? ""}` : `New ${terms.session}`}
                    </h3>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setMode("view")}
                        className="cursor-pointer border px-3 py-1.5 text-xs"
                        style={{
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-secondary)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="cursor-pointer border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                        style={{
                          backgroundColor: "var(--accent-primary)",
                          borderColor: "var(--accent-hover)",
                          color: "#ffffff", // color-ok: white text on solid accent fill
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        {saving ? "Saving…" : "Save Markdown"}
                      </button>
                    </div>
                  </div>
                  <SessionFields
                    form={form}
                    setField={(k, v) => setForm((prev) => ({ ...prev, [k]: v }))}
                    ctx={ctx}
                  />
                </form>
              );
            }

            if (!detail) {
              return (
                <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                  Select a session from the ledger or create a new one.
                </p>
              );
            }

            return (
              <div className="space-y-5">
                <header
                  className="flex flex-wrap items-start justify-between gap-3 border-b pb-4"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div>
                    <h3
                      className="text-2xl font-semibold"
                      style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                    >
                      {detail.title}
                    </h3>
                    <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                      {detail.session_number !== null ? `${terms.session} #${detail.session_number}` : terms.session}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTableDeskFocused(true)}
                      className="inline-flex cursor-pointer items-center gap-1.5 border px-3 py-1.5 text-xs font-medium"
                      style={{
                        backgroundColor: "var(--accent-primary)",
                        borderColor: "var(--accent-hover)",
                        color: "#ffffff", // color-ok: white text on solid accent fill
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <LayoutDashboard className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>Open Table Desk</span>
                    </button>
                    <DocumentViewToggle showSource={showSource} onChange={setShowSource} />
                    <button
                      type="button"
                      onClick={() => {
                        setForm(toForm(detail));
                        setMode("edit");
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-1.5 text-xs font-medium"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      aria-label={`Delete ${detail.title}`}
                      className="inline-flex cursor-pointer items-center gap-1 border px-2.5 py-1.5 text-xs font-medium"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--accent-primary)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                </header>

                {showSource ? (
                  <pre
                    className="overflow-x-auto border p-4 font-mono text-xs"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                      borderRadius: "var(--radius-md)",
                    }}
                  >
                    {detail.markdown}
                  </pre>
                ) : (
                  <SessionView detail={detail} ctx={ctx} onDetailUpdated={setDetail} />
                )}

                {confirmDelete && (
                  <ConfirmDialog
                    title={`Delete ${detail.title}?`}
                    message="This permanently removes the session."
                    confirmLabel="Delete"
                    destructive
                    onCancel={() => setConfirmDelete(false)}
                    onConfirm={() => void handleDelete()}
                  />
                )}
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}
