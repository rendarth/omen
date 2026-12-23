import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BookOpen, Pencil, Sparkles, Trash2 } from "lucide-react";
import {
  createPlotThread,
  deletePlotThread,
  getPlotThread,
  listPlotThreads,
  updatePlotThread,
  type PlotThreadDetail,
  type PlotThreadSummary,
} from "../api";
import { Card } from "../components/Card";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { SplitLedgerFolio } from "../components/SplitLedgerFolio";
import { DocumentViewToggle } from "../DocumentViewToggle";
import { SynthesisBox } from "../SynthesisBox";
import { useTerms } from "../terminology";
import { useOptionalRightDrawer } from "../workspace/RightDrawerContext";
import { ThreadFields, type ThreadForm } from "./EntityForms";
import type { EntityContext } from "./types";
import { DMOnlyCard, EditorialSection } from "./ui";

const EMPTY_FORM: ThreadForm = {
  title: "",
  status: "active",
  visibility: "public",
  whatHappened: "",
  activeTensions: "",
  whatMightHappen: "",
  dmOnly: "",
};

function toForm(d: PlotThreadDetail): ThreadForm {
  return {
    title: d.title,
    status: d.status,
    visibility: d.visibility,
    whatHappened: d.what_happened,
    activeTensions: d.active_tensions,
    whatMightHappen: d.what_might_happen,
    dmOnly: d.dm_only_notes,
  };
}

export function PlotThreadFolioWorkspace({ ctx }: { ctx: EntityContext }) {
  const terms = useTerms();
  const rightDrawer = useOptionalRightDrawer();
  const [items, setItems] = useState<PlotThreadSummary[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [detail, setDetail] = useState<PlotThreadDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<"view" | "create" | "edit">("view");
  const [form, setForm] = useState<ThreadForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const createdVersion =
    rightDrawer?.lastCreated?.kind === "plot-thread"
      ? rightDrawer.lastCreated.version
      : 0;

  const refreshList = useCallback(async () => {
    const list = await listPlotThreads(ctx.campaignSlug);
    setItems(list);
    return list;
  }, [ctx.campaignSlug]);

  useEffect(() => {
    let cancelled = false;
    void listPlotThreads(ctx.campaignSlug)
      .then((list) => {
        if (cancelled) return;
        setItems(list);
        setError(null);
        setSelectedSlug((prev) =>
          prev && list.some((t) => t.slug === prev) ? prev : list[0]?.slug ?? null
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : `Failed to load ${terms.plot_threads}.`);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ctx.campaignSlug, createdVersion, terms.plot_threads]);

  useEffect(() => {
    if (!selectedSlug) return;
    let cancelled = false;
    void getPlotThread(ctx.campaignSlug, selectedSlug)
      .then((d) => {
        if (!cancelled) {
          setDetail(d);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load thread.");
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
      const payload = {
        title: form.title.trim(),
        status: form.status.trim() || "active",
        visibility: form.visibility,
        what_happened: form.whatHappened,
        active_tensions: form.activeTensions,
        what_might_happen: form.whatMightHappen,
        dm_only_notes: form.dmOnly,
      };
      const saved =
        mode === "edit" && detail
          ? await updatePlotThread(ctx.campaignSlug, detail.slug, payload)
          : await createPlotThread(ctx.campaignSlug, payload);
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
      await deletePlotThread(ctx.campaignSlug, detail.slug);
      setConfirmDelete(false);
      const remaining = await refreshList();
      setSelectedSlug(remaining[0]?.slug ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete.");
    }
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

      <div className="min-h-0 flex-1">
        <SplitLedgerFolio
          title={terms.plot_threads}
          countLabel={`${items.length} narrative ${items.length === 1 ? "arc" : "arcs"}`}
          filterPlaceholder={`Filter ${terms.plot_threads.toLowerCase()}…`}
          items={items}
          selectedId={selectedSlug}
          onSelect={(slug) => {
            setSelectedSlug(slug);
            setMode("view");
          }}
          getItemKey={(t) => t.slug}
          getItemTitle={(t) => t.title}
          getItemSubline={(t) => t.status.toUpperCase()}
          getItemBadge={(t) => (
            <span
              className="border px-1.5 py-0.5 text-[10px] uppercase tracking-wider"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-muted)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {t.status}
            </span>
          )}
          primaryAction={{
            label: `New ${terms.plot_thread}`,
            onClick: () => {
              setForm(EMPTY_FORM);
              setMode("create");
            },
          }}
          loading={loading}
          emptyListMessage={`No ${terms.plot_threads.toLowerCase()} yet.`}
          renderFolio={() => {
            if (mode === "create" || mode === "edit") {
              return (
                <form onSubmit={(e) => void handleSave(e)} className="mx-auto max-w-3xl space-y-4">
                  <div className="flex items-center justify-between">
                    <h3
                      className="text-lg font-semibold"
                      style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                    >
                      {mode === "edit" ? `Edit ${detail?.title ?? ""}` : `New ${terms.plot_thread}`}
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
                        {saving ? "Saving…" : "Save"}
                      </button>
                    </div>
                  </div>
                  <ThreadFields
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
                  Select a narrative arc from the ledger or create a new one.
                </p>
              );
            }

            return (
              <div className="mx-auto max-w-3xl space-y-5">
                <header
                  className="flex flex-wrap items-start justify-between gap-3 border-b pb-4"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--accent-primary)" }}>
                      <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>Narrative Arc</span>
                    </div>
                    <h3
                      className="mt-1 text-2xl font-semibold"
                      style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                    >
                      {detail.title}
                    </h3>
                    {!showSource && (
                      <span
                        className="mt-1 inline-block border px-2 py-0.5 text-[11px] uppercase tracking-wider"
                        style={{
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-muted)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        {detail.status}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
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
                  <>
                    <Card variant="elevated" bodyClassName="space-y-5">
                      <EditorialSection
                        heading="What Happened"
                        content={detail.what_happened}
                        emptyLabel="No events logged yet."
                      />
                      <EditorialSection
                        heading="Active Tensions"
                        content={detail.active_tensions}
                        emptyLabel="No active tensions recorded."
                      />
                      <EditorialSection
                        heading="What Might Happen"
                        content={detail.what_might_happen}
                        emptyLabel="No future developments drafted."
                      />
                    </Card>

                    <DMOnlyCard notes={detail.dm_only_notes}>
                      {rightDrawer ? (
                        <button
                          type="button"
                          onClick={() =>
                            rightDrawer.openSynthesis({
                              campaignSlug: ctx.campaignSlug,
                              entityType: "plot-thread",
                              entitySlug: detail.slug,
                              entityTitle: detail.title,
                              agents: ctx.synthesisAgents,
                              campaignDefaultAgents: ctx.campaignDefaultAgents,
                              profileDefaultAgents: ctx.profileDefaultAgents,
                            })
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 border px-3 py-1.5 text-xs font-medium"
                          style={{
                            borderColor: "var(--border-strong)",
                            backgroundColor: "var(--bg-elevated)",
                            color: "var(--text-primary)",
                            borderRadius: "var(--radius-sm)",
                          }}
                        >
                          <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} style={{ color: "var(--accent-primary)" }} />
                          <span>Open {terms.dm} Synthesis</span>
                        </button>
                      ) : (
                        <SynthesisBox
                          key={`thread-${ctx.campaignSlug}-${detail.slug}`}
                          campaignSlug={ctx.campaignSlug}
                          entityType="plot-thread"
                          entitySlug={detail.slug}
                          agents={ctx.synthesisAgents}
                          campaignDefaultAgents={ctx.campaignDefaultAgents}
                          profileDefaultAgents={ctx.profileDefaultAgents}
                        />
                      )}
                    </DMOnlyCard>
                  </>
                )}

                {confirmDelete && (
                  <ConfirmDialog
                    title={`Delete ${detail.title}?`}
                    message="This permanently removes the narrative arc."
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
