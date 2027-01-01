import { useState, type FormEvent } from "react";
import { BookOpen, Sparkles } from "lucide-react";
import {
  createPlotThread,
  deletePlotThread,
  getPlotThread,
  listPlotThreads,
  updatePlotThread,
  type PlotThreadDetail,
} from "../api";
import { Card } from "../components/Card";
import {
  FolioDeleteDialog,
  FolioDetailShell,
  FolioEditHeader,
  FolioEmptyState,
  FolioErrorBanner,
} from "../components/FolioPrimitives";
import { SplitLedgerFolio } from "../components/SplitLedgerFolio";
import { SynthesisBox } from "../SynthesisBox";
import { useTerms } from "../terminology";
import { useOptionalRightDrawer } from "../workspace/RightDrawerContext";
import { ThreadFields, type ThreadForm } from "./EntityForms";
import type { EntityContext } from "./types";
import { DMOnlyCard, EditorialSection } from "./ui";
import { titledWriteBase, useEntityFolio } from "./useEntityFolio";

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

export function PlotThreadFolioWorkspace({
  ctx,
  initialSelectedSlug,
}: {
  ctx: EntityContext;
  initialSelectedSlug?: string | null;
}) {
  const terms = useTerms();
  const rightDrawer = useOptionalRightDrawer();
  const createdVersion =
    rightDrawer?.lastCreated?.kind === "plot-thread"
      ? rightDrawer.lastCreated.version
      : 0;

  const folio = useEntityFolio({
    campaignSlug: ctx.campaignSlug,
    createdVersion,
    initialSelectedSlug,
    listFn: listPlotThreads,
    getFn: getPlotThread,
    deleteFn: deletePlotThread,
    listErrorMessage: `Failed to load ${terms.plot_threads}.`,
    detailErrorMessage: `Failed to load ${terms.plot_thread.toLowerCase()}.`,
    deleteErrorMessage: `Failed to delete ${terms.plot_thread.toLowerCase()}.`,
  });

  const [mode, setMode] = useState<"view" | "create" | "edit">("view");
  const [form, setForm] = useState<ThreadForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    const payload = {
      ...titledWriteBase(form),
      what_happened: form.whatHappened,
      active_tensions: form.activeTensions,
      what_might_happen: form.whatMightHappen,
      dm_only_notes: form.dmOnly,
    };
    const run =
      mode === "edit" && folio.detail
        ? () => updatePlotThread(ctx.campaignSlug, folio.detail!.slug, payload)
        : () => createPlotThread(ctx.campaignSlug, payload);
    await folio.saveEntity(run, "Failed to save.", () => setMode("view"));
    setSaving(false);
  }

  const overflowActions = folio.detail
    ? [
        {
          label: `Delete ${terms.plot_thread}`,
          destructive: true,
          onClick: folio.openConfirmDelete,
        },
      ]
    : [];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <FolioErrorBanner error={folio.error} />

      <div className="min-h-0 flex-1">
        <SplitLedgerFolio
          title={terms.plot_threads}
          countLabel={`${folio.items.length} narrative ${folio.items.length === 1 ? "arc" : "arcs"}`}
          filterPlaceholder={`Filter ${terms.plot_threads.toLowerCase()}…`}
          items={folio.items}
          selectedId={folio.selectedSlug}
          onSelect={(slug) => {
            folio.setSelectedSlug(slug);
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
              if (rightDrawer) {
                rightDrawer.openCreate("plot-thread");
              } else {
                setForm(EMPTY_FORM);
                setMode("create");
              }
            },
          }}
          overflowActions={overflowActions}
          loading={folio.loading}
          emptyListMessage={`No ${terms.plot_threads.toLowerCase()} yet.`}
          renderFolio={() => {
            if (mode === "create" || mode === "edit") {
              return (
                <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
                  <FolioEditHeader
                    title={
                      mode === "edit"
                        ? `Edit ${folio.detail?.title ?? ""}`
                        : `New ${terms.plot_thread}`
                    }
                    saving={saving}
                    onCancel={() => setMode("view")}
                  />
                  <ThreadFields
                    form={form}
                    setField={(k, v) => setForm((prev) => ({ ...prev, [k]: v }))}
                    ctx={ctx}
                  />
                </form>
              );
            }

            if (!folio.detail) {
              return (
                <FolioEmptyState
                  message={`Select a ${terms.plot_thread.toLowerCase()} from the ledger or create a new one.`}
                />
              );
            }

            const detail = folio.detail;
            return (
              <FolioDetailShell
                eyebrow={
                  <div
                    className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Narrative Arc</span>
                  </div>
                }
                title={detail.title}
                meta={
                  !folio.showSource && (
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
                  )
                }
                markdown={detail.markdown}
                showSource={folio.showSource}
                onShowSourceChange={folio.setShowSource}
                onEdit={() => {
                  setForm(toForm(detail));
                  setMode("edit");
                }}
              >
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
                      <Sparkles
                        className="h-3.5 w-3.5"
                        strokeWidth={1.5}
                        style={{ color: "var(--accent-primary)" }}
                      />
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
              </FolioDetailShell>
            );
          }}
        />
      </div>
      {folio.detail && (
        <FolioDeleteDialog
          {...folio.deleteDialogProps(
            folio.detail.title,
            terms.plot_thread.toLowerCase()
          )}
        />
      )}
    </div>
  );
}
