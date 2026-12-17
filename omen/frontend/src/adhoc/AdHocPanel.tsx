import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Dices,
  Minus,
  Plus,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";

import {
  promoteAdHocCharacter,
  rollAdHocCharacter,
  rollAdHocTable,
} from "../api";
import type {
  AdHocCharacterResponse,
  AdHocKind,
  AdHocPromoteResponse,
  AdHocTableRollResponse,
  RollTableDefinition,
} from "../api/types";
import { RollTriggerButton } from "../dice/RollTriggerButton";
import { useTerms } from "../terminology";
import type { WorkspaceSection } from "../workspace/useCampaignWorkspace";

interface ScratchCard extends AdHocCharacterResponse {
  notes: string;
  promoted?: AdHocPromoteResponse;
  promoting?: boolean;
}

interface AdHocPanelProps {
  campaignSlug: string;
  rollTables: RollTableDefinition[];
  onNavigateToSection: (section: WorkspaceSection) => void;
  onPromoted?: (promoted: AdHocPromoteResponse) => void;
}

export function AdHocPanel({
  campaignSlug,
  rollTables,
  onNavigateToSection,
  onPromoted,
}: AdHocPanelProps) {
  const terms = useTerms();
  const [cards, setCards] = useState<ScratchCard[]>([]);
  const [tableHistory, setTableHistory] = useState<AdHocTableRollResponse[]>(
    []
  );
  const [rollingKind, setRollingKind] = useState<AdHocKind | null>(null);
  const [rollingTableId, setRollingTableId] = useState<string | null>(null);
  const [statusInputs, setStatusInputs] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  async function handleRollCharacter(kind: AdHocKind) {
    setError(null);
    setRollingKind(kind);
    try {
      const rolled = await rollAdHocCharacter(campaignSlug, { kind });
      setCards((prev) => [{ ...rolled, notes: "" }, ...prev]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to roll ad-hoc character."
      );
    } finally {
      setRollingKind(null);
    }
  }

  async function handleRollTable(tableKey: string) {
    setError(null);
    setRollingTableId(tableKey);
    try {
      const rolled = await rollAdHocTable(campaignSlug, tableKey);
      setTableHistory((prev) => [rolled, ...prev].slice(0, 12));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to roll table."
      );
    } finally {
      setRollingTableId(null);
    }
  }

  function updateCard(
    scratchId: string,
    updater: (card: ScratchCard) => ScratchCard
  ) {
    setCards((prev) =>
      prev.map((c) => (c.scratch_id === scratchId ? updater(c) : c))
    );
  }

  function adjustHp(scratchId: string, delta: number) {
    updateCard(scratchId, (c) => {
      const current = c.hp_current ?? c.hp_max ?? 0;
      const next = Math.max(0, current + delta);
      return { ...c, hp_current: next };
    });
  }

  function addStatus(scratchId: string) {
    const raw = (statusInputs[scratchId] ?? "").trim();
    if (!raw) return;
    updateCard(scratchId, (c) => ({
      ...c,
      statuses: c.statuses.includes(raw) ? c.statuses : [...c.statuses, raw],
    }));
    setStatusInputs((prev) => ({ ...prev, [scratchId]: "" }));
  }

  function removeStatus(scratchId: string, statusToRemove: string) {
    updateCard(scratchId, (c) => ({
      ...c,
      statuses: c.statuses.filter((s) => s !== statusToRemove),
    }));
  }

  function dismissCard(scratchId: string) {
    setCards((prev) => prev.filter((c) => c.scratch_id !== scratchId));
  }

  async function handlePromote(card: ScratchCard) {
    if (!card.name.trim()) {
      setError(`Name cannot be blank when promoting to ${terms.campaign}.`);
      return;
    }
    setError(null);
    updateCard(card.scratch_id, (c) => ({ ...c, promoting: true }));
    try {
      const promoted = await promoteAdHocCharacter(campaignSlug, {
        kind: card.kind,
        name: card.name.trim(),
        hp_current: card.hp_current,
        hp_max: card.hp_max,
        stats: card.stats,
        traits: card.traits,
        statuses: card.statuses,
        notes: card.notes,
      });
      updateCard(card.scratch_id, (c) => ({
        ...c,
        promoting: false,
        promoted,
      }));
      onPromoted?.(promoted);
    } catch (err) {
      updateCard(card.scratch_id, (c) => ({ ...c, promoting: false }));
      setError(
        err instanceof Error ? err.message : "Failed to promote scratch card."
      );
    }
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-5" style={{ borderColor: "var(--border-subtle)" }}>
        <div>
          <p
            className="text-xs font-medium uppercase tracking-widest"
            style={{ color: "var(--accent-primary)" }}
          >
            Improvisation Scratchpad
          </p>
          <h1
            className="mt-1 text-2xl font-semibold"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Ad-Hoc Rolling
          </h1>
          <p
            className="mt-1 text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            Roll ephemeral {terms.pc} or {terms.npc} scratch cards and quick tables from
            the active System Profile. Promote keepers to your {terms.campaign}{" "}
            in one click.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={rollingKind !== null}
            onClick={() => void handleRollCharacter("npc")}
            className="inline-flex items-center gap-2 border px-3.5 py-2 text-sm font-medium transition-colors"
            style={{
              backgroundColor: "var(--accent-primary)",
              borderColor: "var(--accent-primary)",
              color: "var(--bg-canvas)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <Sparkles className="h-4 w-4" strokeWidth={1.75} />
            {rollingKind === "npc" ? "Rolling..." : `Roll ${terms.npc}`}
          </button>
          <button
            type="button"
            disabled={rollingKind !== null}
            onClick={() => void handleRollCharacter("pc")}
            className="inline-flex items-center gap-2 border px-3.5 py-2 text-sm font-medium transition-colors"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-strong)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <UserPlus className="h-4 w-4" strokeWidth={1.75} />
            {rollingKind === "pc" ? "Rolling..." : `Roll ${terms.pc}`}
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="border px-4 py-3 text-sm"
          style={{
            borderColor: "var(--danger)",
            backgroundColor: "var(--danger-subtle)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {error}
        </div>
      )}

      {/* Mid-session Roll Tables */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            Quick Roll Tables
          </h2>
        </div>

        {rollTables.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            No roll tables declared on the active System Profile.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {rollTables.map((table) => (
              <button
                key={table.id}
                type="button"
                disabled={rollingTableId !== null}
                onClick={() => void handleRollTable(table.id)}
                className="inline-flex items-center gap-2 border px-3 py-1.5 text-sm transition-colors"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <Dices className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: "var(--accent-primary)" }} />
                <span>{table.name}</span>
                <span
                  className="font-mono text-xs"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {table.dice}
                </span>
              </button>
            ))}
          </div>
        )}

        {tableHistory.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {tableHistory.map((item, idx) => (
              <div
                key={`${item.table_id}-${idx}`}
                className="border p-3 text-sm"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
                    {item.table_name}
                  </span>
                  <span
                    className="font-mono text-xs font-semibold"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    {item.dice} = {item.total}
                  </span>
                </div>
                <p className="mt-1 font-medium">{item.result}</p>
                {item.effect && (
                  <p
                    className="mt-0.5 text-xs"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {item.effect}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Ephemeral Scratch Cards */}
      <section className="space-y-3">
        <h2
          className="text-sm font-semibold uppercase tracking-wider"
          style={{ color: "var(--text-secondary)" }}
        >
          Ephemeral Scratch Cards ({cards.length})
        </h2>

        {cards.length === 0 ? (
          <div
            className="border border-dashed p-8 text-center text-sm"
            style={{
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            No scratch cards yet. Click <strong>Roll {terms.npc}</strong> or{" "}
            <strong>Roll {terms.pc}</strong> above to generate an ephemeral character
            without cluttering your {terms.campaign} files.
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {cards.map((card) => (
              <article
                key={card.scratch_id}
                className="flex flex-col gap-4 border p-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <span
                      className="inline-block text-[11px] font-semibold uppercase tracking-wider"
                      style={{ color: "var(--accent-primary)" }}
                    >
                      {card.kind === "pc" ? `Ephemeral ${terms.pc}` : `Ephemeral ${terms.npc}`}
                    </span>
                    <input
                      aria-label="Scratch card name"
                      type="text"
                      value={card.name}
                      onChange={(e) =>
                        updateCard(card.scratch_id, (c) => ({
                          ...c,
                          name: e.target.value,
                        }))
                      }
                      className="mt-1 w-full border-b bg-transparent pb-0.5 text-lg font-semibold focus:outline-none"
                      style={{
                        borderColor: "var(--border-subtle)",
                        fontFamily: "var(--font-display)",
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss scratch card"
                    onClick={() => dismissCard(card.scratch_id)}
                    className="p-1 opacity-70 hover:opacity-100"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>

                {/* HP Tracker */}
                {(card.hp_max !== null || card.hp_current !== null) && (
                  <div
                    className="flex items-center justify-between border px-3 py-2"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
                      HP
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Decrease HP"
                        onClick={() => adjustHp(card.scratch_id, -1)}
                        className="border p-1"
                        style={{
                          borderColor: "var(--border-subtle)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        <Minus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                      <span className="min-w-[4rem] text-center font-mono text-sm font-semibold">
                        {card.hp_current ?? 0} / {card.hp_max ?? 0}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase HP"
                        onClick={() => adjustHp(card.scratch_id, 1)}
                        className="border p-1"
                        style={{
                          borderColor: "var(--border-subtle)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                )}

                {/* Rolled Stats */}
                {Object.keys(card.stats).length > 0 && (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {Object.entries(card.stats).map(([key, value]) => (
                      <RollTriggerButton
                        key={key}
                        value={value}
                        rollLabel={`${card.name} — ${key}`}
                        className="border px-2.5 py-1.5 text-center transition-colors hover:opacity-90"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          borderColor: "var(--border-subtle)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        <div
                          className="text-[10px] uppercase tracking-wider"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {key.replace(/_/g, " ")}
                        </div>
                        <div className="font-mono text-sm font-semibold">
                          {String(value ?? "—")}
                        </div>
                      </RollTriggerButton>
                    ))}
                  </div>
                )}

                {/* Rolled Traits */}
                {card.traits.length > 0 && (
                  <div className="space-y-1">
                    <div
                      className="text-xs font-medium uppercase tracking-wider"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Traits
                    </div>
                    <ul className="space-y-1 text-sm">
                      {card.traits.map((trait, idx) => (
                        <li key={idx}>{trait}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Statuses */}
                <div className="space-y-2">
                  <div
                    className="text-xs font-medium uppercase tracking-wider"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Statuses
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {card.statuses.map((st) => (
                      <span
                        key={st}
                        className="inline-flex items-center gap-1 border px-2 py-0.5 text-xs"
                        style={{
                          borderColor: "var(--border-subtle)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        {st}
                        <button
                          type="button"
                          aria-label={`Remove status ${st}`}
                          onClick={() => removeStatus(card.scratch_id, st)}
                        >
                          <X className="h-3 w-3" strokeWidth={1.75} />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Add status (e.g. Poisoned, Shaken)..."
                      value={statusInputs[card.scratch_id] ?? ""}
                      onChange={(e) =>
                        setStatusInputs((prev) => ({
                          ...prev,
                          [card.scratch_id]: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addStatus(card.scratch_id);
                        }
                      }}
                      className="flex-1 border bg-transparent px-2.5 py-1 text-xs"
                      style={{
                        borderColor: "var(--border-subtle)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => addStatus(card.scratch_id)}
                      className="border px-2.5 py-1 text-xs"
                      style={{
                        borderColor: "var(--border-subtle)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Promotion Footer */}
                <div
                  className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {card.promoted ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: "var(--accent-primary)" }}>
                        <Check className="h-4 w-4" strokeWidth={1.75} />
                        Promoted to {terms.campaign} ({card.promoted.slug})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateToSection(
                            card.promoted?.kind === "pc" ? "pcs" : "npcs"
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium underline"
                      >
                        View in {card.promoted.kind === "pc" ? terms.pcs : terms.npcs}
                        <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={card.promoting}
                      onClick={() => void handlePromote(card)}
                      className="inline-flex items-center gap-2 border px-3 py-1.5 text-xs font-medium transition-colors"
                      style={{
                        backgroundColor: "var(--accent-primary)",
                        borderColor: "var(--accent-primary)",
                        color: "var(--bg-canvas)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {card.promoting ? "Promoting..." : `Promote to ${terms.campaign}`}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
