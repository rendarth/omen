import { useState } from "react";
import { X } from "lucide-react";
import { type StatFieldSchema, type StatValue } from "../api";
import { DMOnlyField, TextAreaField } from "./ui";
import type { FormProps } from "./types";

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

export const PC_INPUT_CLASS =
  "w-full rounded-[var(--radius-sm)] border border-rule bg-surface px-2.5 py-1.5 text-sm text-ink focus:border-accent focus:outline-none";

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
              className={PC_INPUT_CLASS}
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
            className={PC_INPUT_CLASS}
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
            className={PC_INPUT_CLASS}
          />
        </Field>
        <Field label="Max HP">
          <input
            type="number"
            min={0}
            value={form.hpMax}
            onChange={(e) => setField("hpMax", e.target.value)}
            placeholder="20"
            className={PC_INPUT_CLASS}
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
                    className={PC_INPUT_CLASS}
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
                  className={PC_INPUT_CLASS}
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
            className={PC_INPUT_CLASS}
          />
          <input
            type="text"
            value={newResVal}
            onChange={(e) => setNewResVal(e.target.value)}
            placeholder="Value"
            className={PC_INPUT_CLASS}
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
            className={PC_INPUT_CLASS}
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
