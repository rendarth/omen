import { FormEvent, useEffect, useRef, useState } from "react";
import { Dices, Volume2, VolumeX } from "lucide-react";
import { useAudioDock } from "../audio/AudioDockContext";
import { useDiceRoller } from "../dice/DiceRollerContext";
import { useViewportTier } from "../hooks/useViewportTier";
import { AudioDockPopover } from "./AudioDockPopover";
import { DiceRollerPopover } from "./DiceRollerPopover";

export const HISTORY_FADE_MS = 4000;
export const HISTORY_COLLAPSE_MS = 4500;

export function FloatingDock() {
  const tier = useViewportTier();
  const isCompact = tier === "tablet-2";
  const {
    isOpen: diceOpen,
    toggle: toggleDice,
    close: closeDice,
    history,
    roll,
  } = useDiceRoller();

  const audio = useAudioDock();
  const [audioOpen, setAudioOpen] = useState(false);

  const [expression, setExpression] = useState("1d20");
  const [fadingRollId, setFadingRollId] = useState<string | null>(null);
  const [collapsedRollId, setCollapsedRollId] = useState<string | null>(null);
  const [manualToggle, setManualToggle] = useState<{
    rollId: string | null;
    expanded: boolean;
  } | null>(null);
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const collapseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const latestRoll = history[0] ?? null;
  const latestRollId = latestRoll?.id ?? null;
  const isManualForCurrentRoll =
    manualToggle !== null && manualToggle.rollId === latestRollId;
  const historyExpanded = isManualForCurrentRoll
    ? manualToggle.expanded
    : latestRollId === null || collapsedRollId !== latestRollId;
  const historyFading =
    !isManualForCurrentRoll &&
    latestRollId !== null &&
    fadingRollId === latestRollId &&
    collapsedRollId !== latestRollId;

  function clearAutoCollapseTimers() {
    if (fadeTimerRef.current !== null) {
      clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (collapseTimerRef.current !== null) {
      clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  }

  useEffect(() => {
    clearAutoCollapseTimers();
    if (!latestRollId) return;

    fadeTimerRef.current = setTimeout(() => {
      setFadingRollId(latestRollId);
    }, HISTORY_FADE_MS);

    collapseTimerRef.current = setTimeout(() => {
      setCollapsedRollId(latestRollId);
    }, HISTORY_COLLAPSE_MS);

    return () => {
      clearAutoCollapseTimers();
    };
  }, [latestRollId]);

  function handleToggleHistory() {
    clearAutoCollapseTimers();
    setManualToggle({ rollId: latestRollId, expanded: !historyExpanded });
  }

  function handleToggleDice() {
    if (!diceOpen) setAudioOpen(false);
    toggleDice();
  }

  function handleToggleAudio() {
    if (!audioOpen && diceOpen) closeDice();
    setAudioOpen((v) => !v);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    await roll(expression);
  }

  const diceLabel = latestRoll
    ? `${latestRoll.result.expression} → ${latestRoll.result.total}`
    : "Dice";

  const audioLabel = audio.muted
    ? "Muted"
    : audio.isPlaying
      ? "TTS Active"
      : "Audio Idle";

  return (
    <>
      <div
        role="region"
        aria-label="Tabletop Dock"
        data-dock-mode={isCompact ? "compact" : "full"}
        className={
          isCompact
            ? "fixed bottom-4 right-4 z-40 flex items-center gap-1 border px-2 py-1.5"
            : "fixed bottom-5 right-5 z-40 flex items-center gap-2 border px-3 py-2"
        }
        style={{
          backgroundColor: "var(--chrome-bg)",
          borderColor: "var(--chrome-border)",
          borderRadius: isCompact ? "var(--radius-pill)" : "var(--chrome-radius)",
          boxShadow: "var(--chrome-shadow)",
          color: "var(--text-primary)",
        }}
      >
        <button
          type="button"
          onClick={handleToggleDice}
          aria-label={diceOpen ? "Close Dice Roller" : "Open Dice Roller"}
          aria-expanded={diceOpen}
          className={
            isCompact
              ? "inline-flex items-center gap-1 px-2 py-1 text-xs transition-colors hover:opacity-90"
              : "inline-flex items-center gap-1.5 px-2.5 py-1 text-xs transition-colors hover:opacity-90"
          }
          style={{
            fontFamily: "var(--font-mono)",
            borderRadius: isCompact ? "var(--radius-pill)" : "var(--radius-sm)",
            backgroundColor: diceOpen ? "var(--accent-subtle)" : "transparent",
            color: diceOpen ? "var(--text-primary)" : "var(--text-secondary)",
          }}
        >
          <Dices
            className="h-4 w-4"
            strokeWidth={1.5}
            style={{ color: "var(--accent-primary)" }}
            aria-hidden="true"
          />
          {isCompact ? (
            latestRoll && <span>{latestRoll.result.total}</span>
          ) : (
            <span>{diceLabel}</span>
          )}
        </button>

        <span
          aria-hidden="true"
          className="h-4 w-px"
          style={{ backgroundColor: "var(--border-subtle)" }}
        />

        <button
          type="button"
          onClick={handleToggleAudio}
          aria-label="Audio Controls"
          aria-expanded={audioOpen}
          className={
            isCompact
              ? "inline-flex items-center gap-1 px-2 py-1 text-xs transition-colors hover:opacity-90"
              : "inline-flex items-center gap-1.5 px-2.5 py-1 text-xs transition-colors hover:opacity-90"
          }
          style={{
            fontFamily: "var(--font-mono)",
            borderRadius: isCompact ? "var(--radius-pill)" : "var(--radius-sm)",
            backgroundColor: audioOpen ? "var(--accent-subtle)" : "transparent",
            color: audio.isPlaying
              ? "var(--accent-hover)"
              : "var(--text-secondary)",
          }}
        >
          {audio.muted ? (
            <VolumeX className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <Volume2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          )}
          {!isCompact && <span>{audioLabel}</span>}
        </button>
      </div>

      {audioOpen && <AudioDockPopover onClose={() => setAudioOpen(false)} />}

      {diceOpen && (
        <DiceRollerPopover
          expression={expression}
          onExpressionChange={setExpression}
          onSubmit={(e) => void handleSubmit(e)}
          historyExpanded={historyExpanded}
          historyFading={historyFading}
          onToggleHistory={handleToggleHistory}
          onClose={closeDice}
        />
      )}
    </>
  );
}
