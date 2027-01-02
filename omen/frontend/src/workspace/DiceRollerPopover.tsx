import type { CSSProperties, FormEvent } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Dices,
  ScrollText,
  Trash2,
  X,
} from "lucide-react";
import type { DieRoll } from "../api";
import { useDiceRoller } from "../dice/DiceRollerContext";
import { useTerms } from "../terminology";

const QUICK_DICE = ["1d4", "1d6", "1d8", "1d10", "1d12", "1d20", "1d100"] as const;

function dieBadgeStyle(die: DieRoll): CSSProperties {
  if (die.dropped) {
    return {
      borderColor: "var(--border-subtle)",
      backgroundColor: "transparent",
      color: "var(--text-muted)",
      textDecoration: "line-through",
      opacity: 0.6,
    };
  }
  if (die.is_crit) {
    return {
      borderColor: "var(--accent-primary)",
      backgroundColor: "var(--accent-subtle)",
      color: "var(--accent-primary)",
      fontWeight: 700,
    };
  }
  if (die.is_fumble) {
    return {
      borderColor: "var(--danger)",
      backgroundColor: "var(--danger-subtle)",
      color: "var(--danger)",
      fontWeight: 700,
    };
  }
  return {
    borderColor: "var(--border-subtle)",
    backgroundColor: "var(--bg-canvas)",
    color: "var(--text-primary)",
  };
}

interface DiceRollerPopoverProps {
  expression: string;
  onExpressionChange: (next: string) => void;
  onSubmit: (e: FormEvent) => void;
  historyExpanded: boolean;
  historyFading: boolean;
  onToggleHistory: () => void;
  onClose: () => void;
}

export function DiceRollerPopover({
  expression,
  onExpressionChange,
  onSubmit,
  historyExpanded,
  historyFading,
  onToggleHistory,
  onClose,
}: DiceRollerPopoverProps) {
  const terms = useTerms();
  const {
    history,
    autoAppend,
    setAutoAppend,
    activeSession,
    rolling,
    error,
    roll,
    appendEntryToSession,
    clearHistory,
  } = useDiceRoller();

  return (
    <aside
      aria-label="Dice Roller"
      className="fixed bottom-20 right-5 z-40 flex max-h-[75vh] w-96 max-w-[calc(100vw-2.5rem)] flex-col border"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        color: "var(--text-primary)",
        borderRadius: "var(--radius-md)",
        boxShadow: "var(--shadow-elevated)",
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between border-b px-4 py-3"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-2">
          <Dices
            className="h-4 w-4"
            strokeWidth={1.5}
            style={{ color: "var(--accent-primary)" }}
            aria-hidden="true"
          />
          <h2
            className="text-sm font-semibold tracking-wide"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Dice Roller
          </h2>
          <span
            className="rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[10px] uppercase tracking-wider"
            style={{
              backgroundColor: "var(--bg-canvas)",
              color: "var(--text-muted)",
            }}
          >
            {terms.dm} Scratchpad
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Dice Roller drawer"
          className="p-1 opacity-70 hover:opacity-100"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>

      {/* Custom notation form */}
      <form
        onSubmit={onSubmit}
        className="flex gap-2 border-b px-4 py-3"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <input
          type="text"
          value={expression}
          onChange={(e) => onExpressionChange(e.target.value)}
          placeholder="e.g. 2d20kh1+5, 4d6dl1, 2d6!"
          aria-label="Dice expression"
          className="min-w-0 flex-1 border px-2.5 py-1.5 text-sm"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
            fontFamily: "var(--font-mono)",
            borderRadius: "var(--radius-sm)",
          }}
        />
        <button
          type="submit"
          disabled={rolling}
          className="border px-3 py-1.5 text-sm font-medium disabled:opacity-50"
          style={{
            backgroundColor: "var(--accent-primary)",
            borderColor: "var(--accent-primary)",
            color: "var(--bg-canvas)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {rolling ? "…" : "Roll"}
        </button>
      </form>

      {/* Quick-roll buttons */}
      <div
        className="flex flex-wrap gap-1.5 border-b px-4 py-2.5"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        {QUICK_DICE.map((die) => (
          <button
            key={die}
            type="button"
            disabled={rolling}
            onClick={() => void roll(die)}
            className="border px-2 py-1 text-xs font-medium transition-colors hover:opacity-90 disabled:opacity-50"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
              fontFamily: "var(--font-mono)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            {die.slice(1)}
          </button>
        ))}
      </div>

      {/* Session auto-log toggle */}
      <div
        className="flex items-center justify-between border-b px-4 py-2 text-xs"
        style={{
          borderColor: "var(--border-subtle)",
          color: "var(--text-secondary)",
        }}
      >
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={autoAppend}
            disabled={!activeSession}
            onChange={(e) => setAutoAppend(e.target.checked)}
          />
          <span>
            {activeSession
              ? `Auto-log to ${activeSession.sessionTitle ?? activeSession.sessionSlug}`
              : `Open a ${terms.session} to enable auto-log`}
          </span>
        </label>
        {history.length > 0 && (
          <button
            type="button"
            onClick={clearHistory}
            aria-label="Clear roll history"
            className="flex items-center gap-1 opacity-70 hover:opacity-100"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className="mx-4 mt-2 border px-2.5 py-1.5 text-xs"
          style={{
            borderColor: "var(--danger)",
            backgroundColor: "var(--danger-subtle)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {error}
        </div>
      )}

      {/* Roll history header toggle */}
      {history.length > 0 && (
        <button
          type="button"
          onClick={onToggleHistory}
          aria-expanded={historyExpanded}
          className="flex w-full items-center justify-between border-b px-4 py-2 text-xs font-medium transition-colors hover:opacity-90"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
        >
          <span className="flex items-center gap-1.5">
            {historyExpanded ? (
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>Roll History ({history.length})</span>
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            {historyExpanded ? "Hide" : "Show"}
          </span>
        </button>
      )}

      {/* Roll history */}
      {(history.length === 0 || historyExpanded) && (
        <div
          data-testid="roll-history-list"
          data-fading={historyFading ? "true" : undefined}
          className={`flex-1 space-y-2 overflow-y-auto px-4 py-3 transition-opacity duration-500 ${
            historyFading ? "opacity-0" : "opacity-100"
          }`}
        >
          {history.length === 0 ? (
            <p className="text-center text-xs" style={{ color: "var(--text-muted)" }}>
              {`Rolls stay private in your ${terms.dm} scratchpad unless logged to a ${terms.session}.`}
            </p>
          ) : (
            history.map((entry) => {
              const { result } = entry;
              return (
                <div
                  key={entry.id}
                  className="border p-2.5"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-subtle)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      {result.label && (
                        <div className="truncate text-xs font-semibold">
                          {result.label}
                        </div>
                      )}
                      <div
                        className="text-xs"
                        style={{
                          color: "var(--text-secondary)",
                          fontFamily: "var(--font-mono)",
                        }}
                      >
                        {result.expression}
                      </div>
                    </div>
                    <div
                      className="text-lg font-bold"
                      style={{
                        color: "var(--accent-primary)",
                        fontFamily: "var(--font-mono)",
                      }}
                      data-testid="roll-total"
                    >
                      {result.total}
                    </div>
                  </div>

                  {result.rolls.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {result.rolls.map((die, idx) => (
                        <span
                          key={idx}
                          data-testid="die-badge"
                          data-crit={die.is_crit ? "true" : undefined}
                          data-fumble={die.is_fumble ? "true" : undefined}
                          data-dropped={die.dropped ? "true" : undefined}
                          title={`d${die.sides}${die.exploded ? " (exploded)" : ""}${die.dropped ? " (dropped)" : ""}`}
                          className="inline-flex items-center border px-1.5 py-0.5 text-xs"
                          style={{
                            fontFamily: "var(--font-mono)",
                            borderRadius: "var(--radius-sm)",
                            ...dieBadgeStyle(die),
                          }}
                        >
                          {die.value}
                          {die.exploded ? "!" : ""}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-2 flex items-center justify-end">
                    {result.appended_to_session ? (
                      <span
                        className="inline-flex items-center gap-1 text-[11px]"
                        style={{ color: "var(--accent-primary)" }}
                      >
                        <Check className="h-3 w-3" strokeWidth={1.5} />
                        {`Logged to ${terms.session}`}
                      </span>
                    ) : activeSession ? (
                      <button
                        type="button"
                        onClick={() => void appendEntryToSession(entry.id)}
                        className="inline-flex items-center gap-1 text-[11px] opacity-80 hover:opacity-100"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <ScrollText className="h-3 w-3" strokeWidth={1.5} />
                        {`Log to ${terms.session}`}
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </aside>
  );
}
