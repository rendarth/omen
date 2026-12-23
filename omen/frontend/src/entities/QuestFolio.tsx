import { useState, type FormEvent } from "react";
import { Compass, Trophy } from "lucide-react";
import {
  createQuest,
  deleteQuest,
  getQuest,
  listQuests,
  updateQuest,
  type QuestDetail,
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
import { useTerms } from "../terminology";
import { useOptionalRightDrawer } from "../workspace/RightDrawerContext";
import { QuestFields, type QuestForm } from "./EntityForms";
import type { EntityContext } from "./types";
import { DMOnlyCard, EditorialSection } from "./ui";
import { titledWriteBase, useEntityFolio } from "./useEntityFolio";

const EMPTY_FORM: QuestForm = {
  title: "",
  status: "active",
  visibility: "public",
  questGiver: "",
  objective: "",
  stakesRewards: "",
  dmOnly: "",
};

function toForm(d: QuestDetail): QuestForm {
  return {
    title: d.title,
    status: d.status,
    visibility: d.visibility,
    questGiver: d.quest_giver,
    objective: d.objective,
    stakesRewards: d.stakes_rewards,
    dmOnly: d.dm_only_notes,
  };
}

export function QuestFolioWorkspace({
  ctx,
  initialSelectedSlug,
}: {
  ctx: EntityContext;
  initialSelectedSlug?: string | null;
}) {
  const terms = useTerms();
  const rightDrawer = useOptionalRightDrawer();
  const createdVersion =
    rightDrawer?.lastCreated?.kind === "quest"
      ? rightDrawer.lastCreated.version
      : 0;

  const folio = useEntityFolio({
    campaignSlug: ctx.campaignSlug,
    createdVersion,
    initialSelectedSlug,
    listFn: listQuests,
    getFn: getQuest,
    deleteFn: deleteQuest,
    listErrorMessage: `Failed to load ${terms.quests}.`,
    detailErrorMessage: `Failed to load ${terms.quest.toLowerCase()}.`,
    deleteErrorMessage: `Failed to delete ${terms.quest.toLowerCase()}.`,
  });

  const [mode, setMode] = useState<"view" | "create" | "edit">("view");
  const [form, setForm] = useState<QuestForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    const payload = {
      ...titledWriteBase(form),
      quest_giver: form.questGiver.trim(),
      objective: form.objective,
      stakes_rewards: form.stakesRewards,
      dm_only_notes: form.dmOnly,
    };
    const run =
      mode === "edit" && folio.detail
        ? () => updateQuest(ctx.campaignSlug, folio.detail!.slug, payload)
        : () => createQuest(ctx.campaignSlug, payload);
    await folio.saveEntity(run, "Failed to save.", () => setMode("view"));
    setSaving(false);
  }

  const overflowActions = folio.detail
    ? [
        {
          label: `Delete ${terms.quest}`,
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
          title={terms.quests}
          countLabel={`${folio.items.length} player-facing ${folio.items.length === 1 ? "objective" : "objectives"}`}
          filterPlaceholder={`Filter ${terms.quests.toLowerCase()}…`}
          items={folio.items}
          selectedId={folio.selectedSlug}
          onSelect={(slug) => {
            folio.setSelectedSlug(slug);
            setMode("view");
          }}
          getItemKey={(q) => q.slug}
          getItemTitle={(q) => q.title}
          getItemSubline={(q) =>
            [q.quest_giver ? `From ${q.quest_giver}` : "", q.status.toUpperCase()]
              .filter(Boolean)
              .join(" · ")
          }
          getItemBadge={(q) => (
            <span
              className="border px-1.5 py-0.5 text-[10px] uppercase tracking-wider"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-muted)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {q.status}
            </span>
          )}
          primaryAction={{
            label: `New ${terms.quest}`,
            onClick: () => {
              if (rightDrawer) {
                rightDrawer.openCreate("quest");
              } else {
                setForm(EMPTY_FORM);
                setMode("create");
              }
            },
          }}
          overflowActions={overflowActions}
          loading={folio.loading}
          emptyListMessage={`No ${terms.quests.toLowerCase()} yet.`}
          renderFolio={() => {
            if (mode === "create" || mode === "edit") {
              return (
                <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
                  <FolioEditHeader
                    title={
                      mode === "edit"
                        ? `Edit ${folio.detail?.title ?? ""}`
                        : `New ${terms.quest}`
                    }
                    saving={saving}
                    onCancel={() => setMode("view")}
                  />
                  <QuestFields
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
                  message={`Select a ${terms.quest.toLowerCase()} from the ledger or create a new objective.`}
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
                    <Compass className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Player-Facing {terms.quest}</span>
                  </div>
                }
                title={detail.title}
                meta={
                  <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                    Status: <span className="uppercase">{detail.status}</span>
                    {detail.quest_giver && ` · Patron: ${detail.quest_giver}`}
                  </p>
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
                    heading="Objective"
                    content={detail.objective}
                    emptyLabel="No concrete objective recorded."
                  />
                  <section
                    className="border p-3.5"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    <div
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider"
                      style={{ color: "var(--accent-primary)" }}
                    >
                      <Trophy className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>Stakes & Rewards</span>
                    </div>
                    <p
                      className="whitespace-pre-wrap text-sm"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {detail.stakes_rewards || "No rewards specified."}
                    </p>
                  </section>
                </Card>

                <DMOnlyCard notes={detail.dm_only_notes} />
              </FolioDetailShell>
            );
          }}
        />
      </div>
      {folio.detail && (
        <FolioDeleteDialog
          {...folio.deleteDialogProps(
            folio.detail.title,
            terms.quest.toLowerCase()
          )}
        />
      )}
    </div>
  );
}
