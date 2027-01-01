import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Card } from "../components/Card";
import { type PCDetail, type PCWriteInput, updatePC } from "../api";
import { DMOnlyCard, EditorialSection } from "./ui";
import { RollTriggerButton } from "../dice/RollTriggerButton";
import { PC_INPUT_CLASS } from "./PCFields";
import type { DetailProps } from "./types";

export { PCFields, type PCForm } from "./PCFields";

export function toPcWritePayload(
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

export function PCView({ detail, ctx, onDetailUpdated }: DetailProps<PCDetail>) {
  const [newStatus, setNewStatus] = useState("");
  const [saving, setSaving] = useState(false);

  const schema = ctx.statSchema ?? [];
  const schemaKeys = new Set(schema.map((s) => s.key));
  const extraStats = Object.entries(detail.stats).filter(([k]) => !schemaKeys.has(k));

  async function patchPC(overrides: Partial<PCWriteInput>) {
    setSaving(true);
    try {
      const updated = await updatePC(
        ctx.campaignSlug,
        detail.slug,
        toPcWritePayload(detail, overrides),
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

          <div
            className="flex items-center gap-1.5 border px-3 py-1.5"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              borderRadius: "var(--radius-stat)",
            }}
          >
            <span className="mr-1 font-mono text-xs" style={{ color: "var(--text-muted)" }}>
              HP
            </span>
            {([-5, -1, 1, 5] as const).map((delta) => (
              <span key={delta} className="contents">
                {delta === 1 && (
                  <span
                    className="min-w-[64px] text-center font-mono text-sm font-semibold"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {detail.hp_current ?? "—"} / {detail.hp_max ?? "—"}
                  </span>
                )}
                <button
                  type="button"
                  disabled={saving}
                  aria-label={`HP ${delta > 0 ? `+${delta}` : delta}`}
                  onClick={() => adjustHp(delta)}
                  className="cursor-pointer border px-2 py-0.5 font-mono text-xs transition-colors hover:opacity-90 disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-primary)",
                    borderRadius: "var(--radius-stat)",
                  }}
                >
                  {delta > 0 ? `+${delta}` : delta}
                </button>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <Card variant="elevated" bodyClassName="space-y-6">
          {(schema.length > 0 || extraStats.length > 0) && (
            <section className="space-y-2">
              <h3 className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
                Stats
              </h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {schema.map((field) => {
                  const val = detail.stats[field.key];
                  return (
                    <RollTriggerButton
                      key={field.key}
                      value={val}
                      rollLabel={`${detail.name} — ${field.label}`}
                      className="rounded-[var(--radius-sm)] border border-rule bg-surface px-3 py-2 text-left transition-colors hover:border-accent"
                    >
                      <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink-muted">
                        {field.label}
                      </div>
                      <div className="mt-0.5 font-mono text-base font-semibold text-ink">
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
                    className="rounded-[var(--radius-sm)] border border-dashed border-rule bg-paper px-3 py-2 text-left transition-colors hover:border-accent"
                  >
                    <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink-faint">
                      {key}
                    </div>
                    <div className="mt-0.5 font-mono text-base font-semibold text-ink">
                      {val === null || val === undefined ? "—" : String(val)}
                    </div>
                  </RollTriggerButton>
                ))}
              </div>
            </section>
          )}

          {Object.keys(detail.resources).length > 0 && (
            <section className="space-y-2">
              <h3 className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
                Resources
              </h3>
              <div className="flex flex-wrap gap-2">
                {Object.entries(detail.resources).map(([k, v]) => (
                  <span
                    key={k}
                    className="rounded-[var(--radius-sm)] border border-rule bg-surface px-2.5 py-1 font-mono text-xs text-ink"
                  >
                    <span className="text-ink-muted">{k}: </span>
                    <span className="font-semibold">{String(v ?? "—")}</span>
                  </span>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-2">
            <h3 className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
              Statuses &amp; Conditions
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              {detail.statuses.length === 0 && (
                <span className="text-xs italic text-ink-faint">No active conditions.</span>
              )}
              {detail.statuses.map((st) => (
                <span
                  key={st}
                  className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-accent/30 bg-accent-soft px-2 py-0.5 font-mono text-xs text-accent"
                >
                  {st}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleRemoveStatus(st)}
                    aria-label={`Remove status ${st}`}
                    className="hover:opacity-75"
                  >
                    <X className="h-3 w-3" strokeWidth={1.75} />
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
                className={PC_INPUT_CLASS}
              />
              <button
                type="button"
                disabled={saving}
                onClick={handleAddStatus}
                aria-label="Add status"
                className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] border border-rule bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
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
        <DMOnlyCard notes={detail.dm_only_notes} />
      </div>
    </div>
  );
}
