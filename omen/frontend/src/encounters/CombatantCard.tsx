import { Copy, Dices, Trash2 } from "lucide-react";
import type { EncounterCombatant } from "../api";
import { RollTriggerButton } from "../dice/RollTriggerButton";

export interface CombatantCardProps {
  combatant: EncounterCombatant;
  statusDraft: string;
  onStatusDraftChange: (value: string) => void;
  onSetInitiative: (value: string) => void;
  onAdjustHp: (delta: number) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onAddStatus: () => void;
  onRemoveStatus: (tag: string) => void;
}

export function CombatantCard({
  combatant: c,
  statusDraft,
  onStatusDraftChange,
  onSetInitiative,
  onAdjustHp,
  onDuplicate,
  onRemove,
  onAddStatus,
  onRemoveStatus,
}: CombatantCardProps) {
  const statEntries = Object.entries(c.stats ?? {});

  return (
    <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-medium">{c.label}</span>
          {c.role && (
            <span className="ml-2 text-xs text-[var(--text-secondary)]">
              {c.role}
            </span>
          )}
          {c.defense !== null && (
            <span className="ml-2 text-xs text-[var(--text-secondary)]">
              Def: {c.defense}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1 text-xs">
            <span>Init</span>
            <input
              aria-label={`Initiative for ${c.label}`}
              type="number"
              value={c.initiative ?? ""}
              onChange={(e) => onSetInitiative(e.target.value)}
              className="w-14 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-xs"
            />
          </label>

          <RollTriggerButton
            expression="1d20"
            rollLabel={`${c.label} — Initiative`}
            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-2 py-0.5 text-xs hover:border-[var(--accent-primary)] hover:bg-[var(--bg-surface)]"
          >
            <Dices className="w-3.5 h-3.5" strokeWidth={1.75} />
            Roll Init
          </RollTriggerButton>

          <span className="font-mono text-sm font-semibold px-2">
            {c.hp_current} / {c.hp_max} HP
          </span>

          {([-5, -1, 1, 5] as const).map((delta) => (
            <button
              key={delta}
              type="button"
              onClick={() => onAdjustHp(delta)}
              className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-2 py-0.5 text-xs font-mono hover:bg-[var(--bg-surface)]"
            >
              {delta > 0 ? `+${delta}` : `${delta}`}
            </button>
          ))}

          <button
            type="button"
            aria-label={`Duplicate ${c.label}`}
            onClick={onDuplicate}
            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] p-1 text-xs hover:bg-[var(--bg-surface)]"
          >
            <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            aria-label={`Remove ${c.label}`}
            onClick={onRemove}
            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] p-1 text-xs text-red-400 hover:bg-[var(--bg-surface)]"
          >
            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Click-to-roll attacks & stats */}
      {(c.attacks.length > 0 || statEntries.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {c.attacks.map((atk, idx) => (
            <RollTriggerButton
              key={`atk-${idx}`}
              value={atk}
              rollLabel={`${c.label} — ${atk}`}
              className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-mono hover:border-[var(--accent-primary)]"
            >
              {atk}
            </RollTriggerButton>
          ))}
          {statEntries.map(([key, val]) => (
            <RollTriggerButton
              key={`stat-${key}`}
              value={val as string | number | boolean | null}
              rollLabel={`${c.label} — ${key}`}
              className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-mono hover:border-[var(--accent-primary)]"
            >
              {key}: {String(val)}
            </RollTriggerButton>
          ))}
        </div>
      )}

      {/* Statuses */}
      <div className="flex flex-wrap items-center gap-2">
        {c.statuses.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 py-0.5 text-xs"
          >
            {tag}
            <button
              type="button"
              aria-label={`Remove status ${tag}`}
              onClick={() => onRemoveStatus(tag)}
              className="text-[var(--text-secondary)] hover:text-red-400"
            >
              ×
            </button>
          </span>
        ))}
        <input
          type="text"
          placeholder="Add status..."
          value={statusDraft}
          onChange={(e) => onStatusDraftChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onAddStatus();
            }
          }}
          className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs w-32"
        />
      </div>
    </div>
  );
}
