import { useEffect, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import {
  deletePC,
  getPC,
  listPCs,
  updatePC,
  type PCDetail,
  type PCSummary,
  type PCWriteInput,
} from "../api";
import { Card } from "../components/Card";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { SplitLedgerFolio } from "../components/SplitLedgerFolio";
import { RollTriggerButton } from "../dice/RollTriggerButton";
import { useTerms } from "../terminology";
import { useOptionalRightDrawer } from "../workspace/RightDrawerContext";
import { PCFields, type PCForm } from "./PCCharacterSheet";
import type { EntityContext } from "./types";
import { DMOnlyCard, EditorialSection } from "./ui";

function pcToForm(d: PCDetail): PCForm {
  return {
    name: d.name,
    active: d.active,
    level: d.level === null ? "" : String(d.level),
    hpCurrent: d.hp_current === null ? "" : String(d.hp_current),
    hpMax: d.hp_max === null ? "" : String(d.hp_max),
    stats: { ...d.stats },
    resources: { ...d.resources },
    statuses: [...d.statuses],
    inventory: d.inventory,
    notes: d.notes,
    dmOnly: d.dm_only_notes,
  };
}

function parseOptionalInt(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isNaN(n) ? null : Math.trunc(n);
}

function formToPcPayload(f: PCForm): PCWriteInput {
  return {
    name: f.name.trim(),
    active: f.active,
    level: parseOptionalInt(f.level),
    hp_current: parseOptionalInt(f.hpCurrent),
    hp_max: parseOptionalInt(f.hpMax),
    stats: f.stats,
    resources: f.resources,
    statuses: f.statuses,
    inventory: f.inventory,
    notes: f.notes,
    dm_only_notes: f.dmOnly,
  };
}

function toWritePayload(
  detail: PCDetail,
  overrides: Partial<PCWriteInput> = {}
): PCWriteInput {
  return {
    name: detail.name,
    active: detail.active,
    level: detail.level,
    hp_current: detail.hp_current,
    hp_max: detail.hp_max,
    stats: detail.stats,
    resources: detail.resources,
    statuses: detail.statuses,
    inventory: detail.inventory,
    notes: detail.notes,
    dm_only_notes: detail.dm_only_notes,
    ...overrides,
  };
}

export function PcCharacterSheetView({
  detail,
  ctx,
  onDetailUpdated,
}: {
  detail: PCDetail;
  ctx: EntityContext;
  onDetailUpdated?: (updated: PCDetail) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [newStatus, setNewStatus] = useState("");
  const schema = ctx.statSchema ?? [];
  const schemaKeys = new Set(schema.map((s) => s.key));
  const extraStats = Object.entries(detail.stats).filter(
    ([k]) => !schemaKeys.has(k)
  );

  async function patchPC(overrides: Partial<PCWriteInput>) {
    setSaving(true);
    try {
      const updated = await updatePC(
        ctx.campaignSlug,
        detail.slug,
        toWritePayload(detail, overrides)
      );
      onDetailUpdated?.(updated);
    } finally {
      setSaving(false);
    }
  }

  function adjustHp(delta: number) {
    const base = detail.hp_current ?? detail.hp_max ?? 0;
    const next = Math.max(0, base + delta);
    const clamped =
      detail.hp_max !== null ? Math.min(detail.hp_max, next) : next;
    void patchPC({ hp_current: clamped });
  }

  function handleAddStatus() {
    const trimmed = newStatus.trim();
    if (!trimmed || detail.statuses.includes(trimmed)) return;
    setNewStatus("");
    void patchPC({ statuses: [...detail.statuses, trimmed] });
  }

  function handleRemoveStatus(status: string) {
    void patchPC({ statuses: detail.statuses.filter((s) => s !== status) });
  }

  function handleToggleActive() {
    void patchPC({ active: !detail.active });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      {/* Folio Header */}
      <div
        className="border-b pb-3"
        style={{ borderColor: "var(--stat-rule)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3
              className="text-2xl font-semibold"
              style={{
                fontFamily: "var(--font-display)",
                color: "var(--text-primary)",
                lineHeight: "var(--leading-sheet-heading)",
              }}
            >
              {detail.name}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                disabled={saving}
                onClick={handleToggleActive}
                className="cursor-pointer border px-2 py-0.5 font-mono text-xs transition-colors"
                style={{
                  borderColor: detail.active
                    ? "var(--accent-primary)"
                    : "var(--border-subtle)",
                  backgroundColor: detail.active
                    ? "var(--accent-subtle)"
                    : "var(--bg-surface)",
                  color: detail.active
                    ? "var(--accent-primary)"
                    : "var(--text-muted)",
                  borderRadius: "var(--radius-stat)",
                }}
              >
                {detail.active ? "Active in Party" : "Inactive"}
              </button>
              {detail.level !== null && (
                <span
                  className="border px-2 py-0.5 font-mono text-xs"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--text-primary)",
                    borderRadius: "var(--radius-stat)",
                  }}
                >
                  Level {detail.level}
                </span>
              )}
            </div>
          </div>

          {/* Mutable HP Controls */}
          <div
            className="flex items-center gap-1.5 border px-3 py-1.5"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              borderRadius: "var(--radius-stat)",
            }}
          >
            <span
              className="mr-1 font-mono text-xs"
              style={{ color: "var(--text-muted)" }}
            >
              HP
            </span>
            {([-5, -1] as const).map((delta) => (
              <button
                key={delta}
                type="button"
                disabled={saving}
                aria-label={`HP ${delta}`}
                onClick={() => adjustHp(delta)}
                className="cursor-pointer border px-2 py-0.5 font-mono text-xs transition-colors hover:opacity-90 disabled:opacity-50"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-stat)",
                }}
              >
                {delta}
              </button>
            ))}
            <span
              className="min-w-[64px] text-center font-mono text-sm font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              {detail.hp_current ?? "—"} / {detail.hp_max ?? "—"}
            </span>
            {([1, 5] as const).map((delta) => (
              <button
                key={delta}
                type="button"
                disabled={saving}
                aria-label={`HP +${delta}`}
                onClick={() => adjustHp(delta)}
                className="cursor-pointer border px-2 py-0.5 font-mono text-xs transition-colors hover:opacity-90 disabled:opacity-50"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-stat)",
                }}
              >
                +{delta}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <Card variant="elevated" bodyClassName="space-y-5">
          {/* Schema-driven Stats + Extra Stats with Click-to-Roll */}
          {(schema.length > 0 || extraStats.length > 0) && (
            <section className="space-y-2">
              <h4
                className="font-mono text-[11px] uppercase tracking-[0.08em]"
                style={{ color: "var(--text-muted)" }}
              >
                Stats
              </h4>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {schema.map((field) => {
                  const val = detail.stats[field.key];
                  return (
                    <RollTriggerButton
                      key={field.key}
                      value={val}
                      rollLabel={`${detail.name} — ${field.label}`}
                      className="border px-3 py-2 text-left transition-colors"
                    >
                      <div
                        className="font-mono text-[11px] uppercase tracking-[0.06em]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {field.label}
                      </div>
                      <div
                        className="mt-0.5 font-mono text-base font-semibold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {val === null || val === undefined ? "—" : String(val)}
                      </div>
                    </RollTriggerButton>
                  );
                })}
                {extraStats.map(([key, val]) => (
                  <RollTriggerButton
                    key={key}
                    value={val}
                    rollLabel={`${detail.name} — ${key}`}
                    className="border border-dashed px-3 py-2 text-left transition-colors"
                  >
                    <div
                      className="font-mono text-[11px] uppercase tracking-[0.06em]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {key}
                    </div>
                    <div
                      className="mt-0.5 font-mono text-base font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {val === null || val === undefined ? "—" : String(val)}
                    </div>
                  </RollTriggerButton>
                ))}
              </div>
            </section>
          )}

          {/* Resources */}
          {Object.keys(detail.resources).length > 0 && (
            <section className="space-y-2">
              <h4
                className="font-mono text-[11px] uppercase tracking-[0.08em]"
                style={{ color: "var(--text-muted)" }}
              >
                Resources
              </h4>
              <div className="flex flex-wrap gap-2">
                {Object.entries(detail.resources).map(([k, v]) => (
                  <span
                    key={k}
                    className="border px-2.5 py-1 font-mono text-xs"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-stat)",
                    }}
                  >
                    <span style={{ color: "var(--text-muted)" }}>{k}: </span>
                    <span className="font-semibold">{String(v ?? "—")}</span>
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Active Statuses / Conditions */}
          <section className="space-y-2">
            <h4
              className="font-mono text-[11px] uppercase tracking-[0.08em]"
              style={{ color: "var(--text-muted)" }}
            >
              Statuses &amp; Conditions
            </h4>
            <div className="flex flex-wrap items-center gap-1.5">
              {detail.statuses.length === 0 && (
                <span
                  className="text-xs italic"
                  style={{ color: "var(--text-muted)" }}
                >
                  No active conditions.
                </span>
              )}
              {detail.statuses.map((st) => (
                <span
                  key={st}
                  className="inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-xs"
                  style={{
                    borderColor: "var(--accent-primary)",
                    backgroundColor: "var(--accent-subtle)",
                    color: "var(--accent-primary)",
                    borderRadius: "var(--radius-stat)",
                  }}
                >
                  {st}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleRemoveStatus(st)}
                    aria-label={`Remove status ${st}`}
                    className="cursor-pointer hover:opacity-75"
                  >
                    <X className="h-3 w-3" strokeWidth={1.5} />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex max-w-sm gap-2">
              <input
                type="text"
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddStatus();
                  }
                }}
                placeholder="Add status..."
                className="w-full min-w-0 border px-2.5 py-1.5 text-sm outline-none"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              />
              <button
                type="button"
                disabled={saving}
                onClick={handleAddStatus}
                aria-label="Add status"
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 border px-2.5 py-1.5 text-xs font-medium"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                Add
              </button>
            </div>
          </section>

          <EditorialSection
            heading="Inventory"
            content={detail.inventory}
            emptyLabel="No inventory recorded."
          />
          <EditorialSection
            heading="Notes"
            content={detail.notes}
            emptyLabel="No notes recorded."
          />
        </Card>

        <div className="min-w-0">
          <DMOnlyCard notes={detail.dm_only_notes} />
        </div>
      </div>
    </div>
  );
}

export function PcFolioWorkspace({ ctx }: { ctx: EntityContext }) {
  const terms = useTerms();
  const rightDrawer = useOptionalRightDrawer();
  const [items, setItems] = useState<PCSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [detail, setDetail] = useState<PCDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState<PCForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const createdVersion =
    rightDrawer?.lastCreated?.kind === "pc"
      ? rightDrawer.lastCreated.version
      : 0;

  useEffect(() => {
    let cancelled = false;
    void listPCs(ctx.campaignSlug)
      .then((list) => {
        if (cancelled) return;
        setItems(list);
        setError(null);
        setSelectedSlug((prev) => {
          if (prev && list.some((p) => p.slug === prev)) return prev;
          return list[0]?.slug ?? null;
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : `Failed to load ${terms.pcs}.`
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ctx.campaignSlug, createdVersion, terms.pcs]);

  useEffect(() => {
    if (!selectedSlug) return;
    let cancelled = false;
    void getPC(ctx.campaignSlug, selectedSlug)
      .then((d) => {
        if (!cancelled) {
          setDetail(d);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : `Failed to load ${terms.pc}.`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [ctx.campaignSlug, selectedSlug, terms.pc]);

  const activeDetail =
    selectedSlug && detail?.slug === selectedSlug ? detail : null;
  const detailLoading = Boolean(selectedSlug) && !activeDetail && !error;

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!detail || !editForm) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await updatePC(
        ctx.campaignSlug,
        detail.slug,
        formToPcPayload(editForm)
      );
      setDetail(updated);
      setItems((prev) =>
        prev.map((item) => (item.slug === updated.slug ? updated : item))
      );
      setEditing(false);
      setEditForm(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to save ${terms.pc}.`);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!detail) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deletePC(ctx.campaignSlug, detail.slug);
      setConfirmDelete(false);
      const remaining = items.filter((i) => i.slug !== detail.slug);
      setItems(remaining);
      setSelectedSlug(remaining[0]?.slug ?? null);
      if (remaining.length === 0) setDetail(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : `Failed to delete ${terms.pc}.`
      );
    } finally {
      setDeleting(false);
    }
  }

  const overflowActions = detail
    ? [
        {
          label: editing ? "Cancel Edit" : `Edit ${terms.pc}`,
          onClick: () => {
            if (editing) {
              setEditing(false);
              setEditForm(null);
            } else {
              setEditForm(pcToForm(detail));
              setEditing(true);
            }
          },
        },
        {
          label: `Delete ${terms.pc}`,
          destructive: true,
          onClick: () => {
            setDeleteError(null);
            setConfirmDelete(true);
          },
        },
      ]
    : [];

  return (
    <>
      <SplitLedgerFolio
        title={terms.pcs}
        countLabel={`${items.length} ${items.length === 1 ? "entry" : "entries"}`}
        filterPlaceholder={`Filter ${terms.pcs.toLowerCase()}...`}
        items={items}
        selectedId={selectedSlug}
        onSelect={(slug) => {
          setSelectedSlug(slug);
          setEditing(false);
          setEditForm(null);
        }}
        getItemKey={(p) => p.slug}
        getItemTitle={(p) => p.name}
        getItemSubline={(p) =>
          [
            p.level !== null ? `Lv ${p.level}` : null,
            p.hp_current !== null || p.hp_max !== null
              ? `HP ${p.hp_current ?? "—"}/${p.hp_max ?? "—"}`
              : null,
            p.active ? "Active" : "Inactive",
          ]
            .filter(Boolean)
            .join(" · ")
        }
        primaryAction={{
          label: `New ${terms.pc}`,
          onClick: () => rightDrawer?.openCreate("pc"),
        }}
        overflowActions={overflowActions}
        loading={loading}
        emptyListMessage={`No ${terms.pcs.toLowerCase()} yet.`}
        renderFolio={() => {
          if (error) {
            return (
              <div
                role="alert"
                className="mb-3 border px-3 py-2 text-xs"
                style={{
                  borderColor: "var(--danger)",
                  backgroundColor: "var(--danger-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                {error}
              </div>
            );
          }
          if (detailLoading) {
            return (
              <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                Loading {terms.pc.toLowerCase()}…
              </p>
            );
          }
          if (!detail) {
            return (
              <div className="py-12 text-center">
                <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                  Select a {terms.pc.toLowerCase()} from the ledger or create a new one.
                </p>
              </div>
            );
          }
          if (editing && editForm) {
            return (
              <Card variant="elevated" bodyClassName="space-y-4">
                <form onSubmit={handleSaveEdit} className="space-y-4">
                  <PCFields
                    form={editForm}
                    setField={(k, v) =>
                      setEditForm((prev) => (prev ? { ...prev, [k]: v } : prev))
                    }
                    ctx={ctx}
                    editingSlug={detail.slug}
                  />
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(false);
                        setEditForm(null);
                      }}
                      className="cursor-pointer border px-3 py-1.5 text-xs font-medium"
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
                      className="cursor-pointer px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                      style={{
                        backgroundColor: "var(--accent-primary)",
                        color: "#ffffff", // color-ok: white text on solid accent fill
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      {saving ? "Saving…" : `Save ${terms.pc}`}
                    </button>
                  </div>
                </form>
              </Card>
            );
          }

          return (
            <PcCharacterSheetView
              detail={detail}
              ctx={ctx}
              onDetailUpdated={(updated) => {
                setDetail(updated);
                setItems((prev) =>
                  prev.map((item) => (item.slug === updated.slug ? updated : item))
                );
              }}
            />
          );
        }}
      />

      {confirmDelete && detail && (
        <ConfirmDialog
          title={`Delete ${detail.name}?`}
          message={`Permanently delete this ${terms.pc.toLowerCase()}? This action cannot be undone.`}
          confirmLabel="Delete"
          destructive
          busy={deleting}
          error={deleteError}
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </>
  );
}
