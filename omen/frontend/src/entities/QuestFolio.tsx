import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Compass, Pencil, Trash2, Trophy } from "lucide-react";
import {
  createQuest,
  deleteQuest,
  getQuest,
  listQuests,
  updateQuest,
  type QuestDetail,
  type QuestSummary,
} from "../api";
import { Card } from "../components/Card";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { SplitLedgerFolio } from "../components/SplitLedgerFolio";
import { DocumentViewToggle } from "../DocumentViewToggle";
import { useTerms } from "../terminology";
import { useOptionalRightDrawer } from "../workspace/RightDrawerContext";
import { QuestFields, type QuestForm } from "./EntityForms";
import type { EntityContext } from "./types";
import { DMOnlyCard, EditorialSection } from "./ui";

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

export function QuestFolioWorkspace({ ctx }: { ctx: EntityContext }) {
  const terms = useTerms();
  const rightDrawer = useOptionalRightDrawer();
  const [items, setItems] = useState<QuestSummary[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [detail, setDetail] = useState<QuestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<"view" | "create" | "edit">("view");
  const [form, setForm] = useState<QuestForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const createdVersion =
    rightDrawer?.lastCreated?.kind === "quest"
      ? rightDrawer.lastCreated.version
      : 0;

  const refreshList = useCallback(async () => {
    const list = await listQuests(ctx.campaignSlug);
    setItems(list);
    return list;
  }, [ctx.campaignSlug]);

  useEffect(() => {
    let cancelled = false;
    void listQuests(ctx.campaignSlug)
      .then((list) => {
        if (cancelled) return;
        setItems(list);
        setError(null);
        setSelectedSlug((prev) =>
          prev && list.some((q) => q.slug === prev) ? prev : list[0]?.slug ?? null
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : `Failed to load ${terms.quests}.`);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ctx.campaignSlug, createdVersion, terms.quests]);

  useEffect(() => {
    if (!selectedSlug) return;
    let cancelled = false;
    void getQuest(ctx.campaignSlug, selectedSlug)
      .then((d) => {
        if (!cancelled) {
          setDetail(d);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load quest.");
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
        quest_giver: form.questGiver.trim(),
        objective: form.objective,
        stakes_rewards: form.stakesRewards,
        dm_only_notes: form.dmOnly,
      };
      const saved =
        mode === "edit" && detail
          ? await updateQuest(ctx.campaignSlug, detail.slug, payload)
          : await createQuest(ctx.campaignSlug, payload);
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
      await deleteQuest(ctx.campaignSlug, detail.slug);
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
          title={terms.quests}
          countLabel={`${items.length} player-facing ${items.length === 1 ? "objective" : "objectives"}`}
          filterPlaceholder={`Filter ${terms.quests.toLowerCase()}…`}
          items={items}
          selectedId={selectedSlug}
          onSelect={(slug) => {
            setSelectedSlug(slug);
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
              setForm(EMPTY_FORM);
              setMode("create");
            },
          }}
          loading={loading}
          emptyListMessage={`No ${terms.quests.toLowerCase()} yet.`}
          renderFolio={() => {
            if (mode === "create" || mode === "edit") {
              return (
                <form onSubmit={(e) => void handleSave(e)} className="mx-auto max-w-3xl space-y-4">
                  <div className="flex items-center justify-between">
                    <h3
                      className="text-lg font-semibold"
                      style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                    >
                      {mode === "edit" ? `Edit ${detail?.title ?? ""}` : `New ${terms.quest}`}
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
                  <QuestFields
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
                  Select a quest from the ledger or create a new objective.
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
                      <Compass className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>Player-Facing {terms.quest}</span>
                    </div>
                    <h3
                      className="mt-1 text-2xl font-semibold"
                      style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                    >
                      {detail.title}
                    </h3>
                    <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                      Status: <span className="uppercase">{detail.status}</span>
                      {detail.quest_giver && ` · Patron: ${detail.quest_giver}`}
                    </p>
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
                        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--accent-primary)" }}>
                          <Trophy className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          <span>Stakes & Rewards</span>
                        </div>
                        <p className="whitespace-pre-wrap text-sm" style={{ color: "var(--text-primary)" }}>
                          {detail.stakes_rewards || "No rewards specified."}
                        </p>
                      </section>
                    </Card>

                    <DMOnlyCard notes={detail.dm_only_notes} />
                  </>
                )}

                {confirmDelete && (
                  <ConfirmDialog
                    title={`Delete ${detail.title}?`}
                    message="This permanently removes the quest."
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
