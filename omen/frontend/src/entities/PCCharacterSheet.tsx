import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Card } from "../components/Card";
import { type PCDetail, type PCWriteInput, type StatFieldSchema, type StatValue, updatePC } from "../api";
import { DMOnlyCard, DMOnlyField, EditorialSection, TextAreaField } from "./ui";
import { RollTriggerButton } from "../dice/RollTriggerButton";
import type { DetailProps, FormProps } from "./types";

export interface PCForm {
  name: string;
  active: boolean;
  level: string;
  hpCurrent: string;
  hpMax: string;
  stats: Record<string, StatValue>;
  resources: Record<string, StatValue>;
  statuses: string[];
  inventory: string;
  notes: string;
  dmOnly: string;
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="block font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
        {label}
        {required ? " *" : ""}
      </span>
      {children}
    </label>
  );
}

const inputClass =
  "w-full rounded-[var(--radius-sm)] border border-rule bg-surface px-2.5 py-1.5 text-sm text-ink focus:border-accent focus:outline-none";

function toWritePayload(detail: PCDetail, overrides: Partial<PCWriteInput> = {}): PCWriteInput {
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

function parseStatInput(raw: string, fieldType?: StatFieldSchema["field_type"]): StatValue {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  if (fieldType === "integer" || fieldType === "modifier") {
    const num = Number(trimmed);
    return Number.isNaN(num) ? trimmed : num;
  }
  return trimmed;
}

export function PCFields({ form, setField, ctx }: FormProps<PCForm>) {
  const [newStatus, setNewStatus] = useState("");
  const [newResKey, setNewResKey] = useState("");
  const [newResVal, setNewResVal] = useState("");
  const schema = ctx.statSchema ?? [];
  const schemaKeys = new Set(schema.map((s) => s.key));
  const extraStatKeys = Object.keys(form.stats).filter((k) => !schemaKeys.has(k));

  function updateStat(key: string, value: StatValue) {
    setField("stats", { ...form.stats, [key]: value });
  }

  function addStatus() {
    const trimmed = newStatus.trim();
    if (!trimmed || form.statuses.includes(trimmed)) return;
    setField("statuses", [...form.statuses, trimmed]);
    setNewStatus("");
  }

  function removeStatus(status: string) {
    setField(
      "statuses",
      form.statuses.filter((s) => s !== status),
    );
  }

  function addResource() {
    const key = newResKey.trim();
    if (!key) return;
    const rawVal = newResVal.trim();
    const num = Number(rawVal);
    const val: StatValue = rawVal === "" ? "" : Number.isNaN(num) ? rawVal : num;
    setField("resources", { ...form.resources, [key]: val });
    setNewResKey("");
    setNewResVal("");
  }

  function removeResource(key: string) {
    const next = { ...form.resources };
    delete next[key];
    setField("resources", next);
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="sm:col-span-2">
          <Field label="Character Name" required>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setField("name", e.target.value)}
              placeholder="e.g., Seren Vale"
              className={inputClass}
              required
            />
          </Field>
        </div>
        <Field label="Level / Tier">
          <input
            type="number"
            min={0}
            value={form.level}
            onChange={(e) => setField("level", e.target.value)}
            placeholder="1"
            className={inputClass}
          />
        </Field>
        <Field label="Party Status">
          <label className="flex h-[38px] cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border border-rule bg-surface px-3 text-sm text-ink">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setField("active", e.target.checked)}
              className="accent-accent"
            />
            <span>Active in party</span>
          </label>
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:max-w-xs">
        <Field label="Current HP">
          <input
            type="number"
            value={form.hpCurrent}
            onChange={(e) => setField("hpCurrent", e.target.value)}
            placeholder="20"
            className={inputClass}
          />
        </Field>
        <Field label="Max HP">
          <input
            type="number"
            min={0}
            value={form.hpMax}
            onChange={(e) => setField("hpMax", e.target.value)}
            placeholder="20"
            className={inputClass}
          />
        </Field>
      </div>

      {(schema.length > 0 || extraStatKeys.length > 0) && (
        <div className="space-y-2">
          <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
            Stats
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {schema.map((field) => {
              const val = form.stats[field.key];
              if (field.field_type === "boolean") {
                return (
                  <label
                    key={field.key}
                    className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-rule bg-surface px-2.5 py-2 text-xs text-ink"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(val)}
                      onChange={(e) => updateStat(field.key, e.target.checked)}
                      className="accent-accent"
                    />
                    <span>{field.label}</span>
                  </label>
                );
              }
              return (
                <Field key={field.key} label={field.label}>
                  <input
                    type={
                      field.field_type === "integer" || field.field_type === "modifier"
                        ? "number"
                        : "text"
                    }
                    value={val === null || val === undefined ? "" : String(val)}
                    onChange={(e) =>
                      updateStat(field.key, parseStatInput(e.target.value, field.field_type))
                    }
                    className={inputClass}
                  />
                </Field>
              );
            })}
            {extraStatKeys.map((key) => (
              <Field key={key} label={`${key} (extra)`}>
                <input
                  type="text"
                  value={form.stats[key] === null || form.stats[key] === undefined ? "" : String(form.stats[key])}
                  onChange={(e) => updateStat(key, parseStatInput(e.target.value))}
                  className={inputClass}
                />
              </Field>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
          Resources
        </div>
        <div className="flex flex-wrap gap-2">
          {Object.entries(form.resources).map(([k, v]) => (
            <span
              key={k}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-rule bg-surface px-2 py-1 font-mono text-xs text-ink"
            >
              <span className="text-ink-muted">{k}:</span>
              <span>{String(v ?? "")}</span>
              <button
                type="button"
                onClick={() => removeResource(k)}
                aria-label={`Remove resource ${k}`}
                className="text-ink-faint hover:text-ink"
              >
                <X className="h-3 w-3" strokeWidth={1.75} />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={newResKey}
            onChange={(e) => setNewResKey(e.target.value)}
            placeholder="Resource name (e.g., gold)"
            className={inputClass}
          />
          <input
            type="text"
            value={newResVal}
            onChange={(e) => setNewResVal(e.target.value)}
            placeholder="Value"
            className={inputClass}
          />
          <button
            type="button"
            onClick={addResource}
            className="shrink-0 rounded-[var(--radius-sm)] border border-rule bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover"
          >
            Add
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
          Active Statuses &amp; Conditions
        </div>
        <div className="flex flex-wrap gap-1.5">
          {form.statuses.map((st) => (
            <span
              key={st}
              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-accent/30 bg-accent-soft px-2 py-0.5 font-mono text-xs text-accent"
            >
              {st}
              <button
                type="button"
                onClick={() => removeStatus(st)}
                aria-label={`Remove status ${st}`}
                className="hover:opacity-75"
              >
                <X className="h-3 w-3" strokeWidth={1.75} />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={newStatus}
            onChange={(e) => setNewStatus(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addStatus();
              }
            }}
            placeholder="Add status (e.g., Poisoned, Blessed)"
            className={inputClass}
          />
          <button
            type="button"
            onClick={addStatus}
            className="shrink-0 rounded-[var(--radius-sm)] border border-rule bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover"
          >
            Add Status
          </button>
        </div>
      </div>

      <TextAreaField
        id="pc-inventory"
        label="Inventory"
        value={form.inventory}
        onChange={(v) => setField("inventory", v)}
        placeholder="Gear, weapons, consumables..."
      />
      <TextAreaField
        id="pc-notes"
        label="Notes"
        value={form.notes}
        onChange={(v) => setField("notes", v)}
        placeholder="Background, traits, party role..."
      />
      <DMOnlyField
        id="pc-dm-only"
        value={form.dmOnly}
        onChange={(v) => setField("dmOnly", v)}
        placeholder="Private DM hooks and secrets..."
      />
    </div>
  );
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
        toWritePayload(detail, overrides),
      );
      onDetailUpdated?.(updated);
    } finally {
      setSaving(false);
    }
  }

  function adjustHp(delta: number) {
    const current = detail.hp_current ?? 0;
    const next = current + delta;
    void patchPC({ hp_current: next });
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
    <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <Card variant="elevated" bodyClassName="space-y-6">
        {/* Top vitals bar: Active toggle, Level, Mutable HP */}
        <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-sm)] border border-rule bg-surface p-3.5">
        <button
          type="button"
          disabled={saving}
          onClick={handleToggleActive}
          className={`rounded-[var(--radius-sm)] border px-2.5 py-1 font-mono text-xs transition-colors ${
            detail.active
              ? "border-accent/40 bg-accent-soft text-accent"
              : "border-rule bg-paper text-ink-muted"
          }`}
        >
          {detail.active ? "Active in Party" : "Inactive"}
        </button>

        {detail.level !== null && (
          <span className="rounded-[var(--radius-sm)] border border-rule bg-paper px-2.5 py-1 font-mono text-xs text-ink">
            Level {detail.level}
          </span>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          <span className="mr-1 font-mono text-xs text-ink-muted">HP</span>
          <button
            type="button"
            disabled={saving}
            aria-label="HP -5"
            onClick={() => adjustHp(-5)}
            className="rounded-[var(--radius-sm)] border border-rule bg-paper px-2 py-0.5 font-mono text-xs text-ink hover:bg-surface-hover"
          >
            -5
          </button>
          <button
            type="button"
            disabled={saving}
            aria-label="HP -1"
            onClick={() => adjustHp(-1)}
            className="rounded-[var(--radius-sm)] border border-rule bg-paper px-2 py-0.5 font-mono text-xs text-ink hover:bg-surface-hover"
          >
            -1
          </button>
          <span className="min-w-[64px] text-center font-mono text-sm font-semibold text-ink">
            {detail.hp_current ?? "—"} / {detail.hp_max ?? "—"}
          </span>
          <button
            type="button"
            disabled={saving}
            aria-label="HP +1"
            onClick={() => adjustHp(1)}
            className="rounded-[var(--radius-sm)] border border-rule bg-paper px-2 py-0.5 font-mono text-xs text-ink hover:bg-surface-hover"
          >
            +1
          </button>
          <button
            type="button"
            disabled={saving}
            aria-label="HP +5"
            onClick={() => adjustHp(5)}
            className="rounded-[var(--radius-sm)] border border-rule bg-paper px-2 py-0.5 font-mono text-xs text-ink hover:bg-surface-hover"
          >
            +5
          </button>
        </div>
      </div>

      {/* Schema-driven Stats + Graceful Extra Stats */}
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

      {/* Resources */}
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

      {/* Active Statuses / Conditions */}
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
            className={inputClass}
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
  );
}
