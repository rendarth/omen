import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Circle, GitBranch, Sparkles } from "lucide-react";
import {
  generateNextSession,
  getAdventureRail,
  updateAdventureRail,
  type AdventureRailDetail,
  type AdventureRailWrite,
  type SessionDetail,
} from "../api";
import { useTerms } from "../terminology";

interface AdventureRailRibbonProps {
  campaignSlug: string;
  previousSessionSlug?: string | null;
  onOpenGenerateNextSession?: () => void;
  onSessionGenerated?: (session: SessionDetail) => void;
}

const RAIL_STATE_LABELS: Record<string, string> = {
  "on-rail": "On Rail",
  tangent: "Tangent",
  "re-converging": "Re-converging",
};

export function AdventureRailRibbon({
  campaignSlug,
  previousSessionSlug,
  onOpenGenerateNextSession,
  onSessionGenerated,
}: AdventureRailRibbonProps) {
  const terms = useTerms();
  const [rail, setRail] = useState<AdventureRailDetail | null>(null);
  const [activeBeatIndex, setActiveBeatIndex] = useState(0);
  const [savingBeatIndex, setSavingBeatIndex] = useState<number | null>(null);
  const [generatingHooks, setGeneratingHooks] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (typeof getAdventureRail !== "function") return;
    void getAdventureRail(campaignSlug)
      .then((detail) => {
        if (!cancelled) {
          setRail(detail);
          setActiveBeatIndex(0);
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRail(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [campaignSlug]);

  const handleToggleBeat = useCallback(
    async (index: number) => {
      if (!rail || savingBeatIndex !== null) return;
      const target = rail.beats[index];
      if (!target) return;
      const nextStatus = target.status === "completed" ? "pending" : "completed";
      const nextBeats = rail.beats.map((b, i) =>
        i === index ? { ...b, status: nextStatus } : b
      );
      const payload: AdventureRailWrite = {
        title: rail.title,
        rail_state:
          rail.rail_state === "tangent" || rail.rail_state === "re-converging"
            ? rail.rail_state
            : "on-rail",
        beats: nextBeats,
        section_references: rail.section_references,
      };
      setSavingBeatIndex(index);
      setError(null);
      try {
        const updated = await updateAdventureRail(campaignSlug, payload);
        setRail(updated);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : `Failed to update ${terms.adventure_rail} progress.`
        );
      } finally {
        setSavingBeatIndex(null);
      }
    },
    [campaignSlug, rail, savingBeatIndex, terms.adventure_rail]
  );

  const handleGenerateTieBackHooks = useCallback(async () => {
    if (!previousSessionSlug || generatingHooks) return;
    setGeneratingHooks(true);
    setError(null);
    try {
      const created = await generateNextSession(campaignSlug, {
        previous_session_slug: previousSessionSlug,
        instructions:
          "Generate optional, non-railroading Tie-Back Hooks connecting back to the Adventure Rail.",
        tangent_mode: "confirm_tangent",
      });
      onSessionGenerated?.(created);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to generate Tie-Back Hooks."
      );
    } finally {
      setGeneratingHooks(false);
    }
  }, [campaignSlug, generatingHooks, onSessionGenerated, previousSessionSlug]);

  if (!rail) {
    return null;
  }

  const totalBeats = rail.beats.length;
  const completedCount = rail.beats.filter((b) => b.status === "completed").length;
  const progressPct = Math.round((completedCount / Math.max(1, totalBeats)) * 100);
  const stateLabel = RAIL_STATE_LABELS[rail.rail_state] ?? rail.rail_state;

  return (
    <section
      aria-label={`${terms.adventure_rail} Ribbon`}
      className="border-b px-4 py-2.5"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <span
            className="font-mono text-[11px] uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            {terms.adventure_rail}
          </span>
          <span className="truncate font-semibold" style={{ color: "var(--text-primary)" }}>
            {rail.title}
          </span>
          <span
            className="border px-1.5 py-0.5 font-mono text-[10px] uppercase"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--text-secondary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            {stateLabel}
          </span>
          <span className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
            {progressPct}% ({completedCount}/{totalBeats})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!previousSessionSlug || generatingHooks}
            onClick={() => void handleGenerateTieBackHooks()}
            className="inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium disabled:opacity-50"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <GitBranch
              className="h-3.5 w-3.5"
              strokeWidth={1.5}
              style={{ color: "var(--accent-primary)" }}
              aria-hidden="true"
            />
            <span>{generatingHooks ? "Generating…" : "Tie-Back Hooks"}</span>
          </button>

          {onOpenGenerateNextSession && (
            <button
              type="button"
              disabled={!previousSessionSlug}
              onClick={onOpenGenerateNextSession}
              className="inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium disabled:opacity-50"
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
                aria-hidden="true"
              />
              <span>Generate Next {terms.session}</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-2 border px-2.5 py-1.5 text-xs"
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

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {rail.beats.map((beat, index) => {
          const active = index === activeBeatIndex;
          const done = beat.status === "completed";
          const busy = savingBeatIndex === index;
          return (
            <div
              key={`${beat.title}-${index}`}
              className="flex shrink-0 items-center gap-2 border px-2.5 py-1.5 text-xs transition-colors"
              style={{
                borderRadius: "var(--radius-sm)",
                borderColor: active
                  ? "var(--accent-primary)"
                  : "var(--border-subtle)",
                backgroundColor: active
                  ? "var(--accent-subtle)"
                  : "var(--bg-canvas)",
              }}
            >
              <button
                type="button"
                disabled={busy}
                aria-label={
                  done
                    ? `Mark "${beat.title}" pending`
                    : `Mark "${beat.title}" complete`
                }
                onClick={() => void handleToggleBeat(index)}
                className="shrink-0 disabled:opacity-50"
                style={{
                  color: done ? "var(--success)" : "var(--text-muted)",
                }}
              >
                {done ? (
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                ) : (
                  <Circle className="h-3.5 w-3.5" strokeWidth={1.5} />
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveBeatIndex(index)}
                className={done ? "line-through opacity-60" : "font-medium"}
                style={{ color: "var(--text-primary)" }}
              >
                {index + 1}. {beat.title}
              </button>
              {beat.section_reference && (
                <span
                  className="font-mono text-[10px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {beat.section_reference}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
