import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy, FilePlus2, Sparkles } from "lucide-react";
import {
  SynthesisAgent,
  SynthesisResponse,
  SynthesisRole,
  synthesizePlotThread,
  synthesizeSession,
} from "./api";
import { MarkdownProse } from "./MarkdownProse";
import {
  SynthesisAgentSelector,
  resolveDefaultAgentId,
} from "./SynthesisAgentSelector";

interface SynthesisBoxProps {
  campaignSlug: string;
  entityType: "session" | "plot-thread";
  entitySlug: string;
  onAppendToDmNotes?: (draft: string) => Promise<void> | void;
  agents?: SynthesisAgent[];
  campaignDefaultAgents?: Partial<Record<SynthesisRole, string>> | null;
  profileDefaultAgents?: Partial<Record<SynthesisRole, string>> | null;
}

export function SynthesisBox({
  campaignSlug,
  entityType,
  entitySlug,
  onAppendToDmNotes,
  agents = [],
  campaignDefaultAgents,
  profileDefaultAgents,
}: SynthesisBoxProps) {
  const [loading, setLoading] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [result, setResult] = useState<SynthesisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [appending, setAppending] = useState(false);
  const [appended, setAppended] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const appendTimerRef = useRef<number | null>(null);
  const instructionsId = useId();

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (appendTimerRef.current !== null) {
        window.clearTimeout(appendTimerRef.current);
      }
    };
  }, []);

  const role: SynthesisRole =
    entityType === "session" ? "session_synthesis" : "quest_thread_builder";

  // The parent remounts this component (via a `key` derived from the entity
  // identity) whenever the entity changes, which resets synthesis state.
  // No effect-driven set state is needed (#48).
  async function runSynthesis(target: "prep" | "recap" | "what_might_happen") {
    if (loading) return;
    setLoading(true);
    setError(null);
    setCopied(false);
    setAppended(false);
    const trimmedInstructions = instructions.trim();
    const effectiveAgentId =
      selectedAgentId ??
      (agents.length > 0
        ? resolveDefaultAgentId(
            role,
            campaignDefaultAgents,
            profileDefaultAgents,
            agents
          )
        : undefined);
    const options = effectiveAgentId ? { agent_id: effectiveAgentId } : undefined;
    try {
      const response =
        entityType === "session"
          ? options
            ? await synthesizeSession(
                campaignSlug,
                entitySlug,
                target === "prep" ? "prep" : "recap",
                trimmedInstructions,
                options
              )
            : await synthesizeSession(
                campaignSlug,
                entitySlug,
                target === "prep" ? "prep" : "recap",
                trimmedInstructions
              )
          : options
            ? await synthesizePlotThread(
                campaignSlug,
                entitySlug,
                target,
                trimmedInstructions,
                options
              )
            : await synthesizePlotThread(
                campaignSlug,
                entitySlug,
                target,
                trimmedInstructions
              );
      setResult(response);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to synthesize notes."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy() {
    if (!result) return;
    setError(null);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard is unavailable in this browser.");
      }
      await navigator.clipboard.writeText(result.content);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to copy synthesis draft."
      );
    }
  }

  async function handleAppend() {
    if (!result || !onAppendToDmNotes || appending) return;
    setAppending(true);
    setError(null);
    try {
      await onAppendToDmNotes(result.content);
      setAppended(true);
      if (appendTimerRef.current !== null) {
        window.clearTimeout(appendTimerRef.current);
      }
      appendTimerRef.current = window.setTimeout(() => {
        setAppended(false);
        appendTimerRef.current = null;
      }, 2500);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to append draft to DM Notes."
      );
    } finally {
      setAppending(false);
    }
  }

  return (
    <div
      className="border-t pt-4"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4
          className="text-sm font-semibold"
          style={{
            fontFamily: "var(--font-display)",
            color: "var(--text-primary)",
          }}
        >
          DM Synthesis
        </h4>
        {agents.length > 0 && (
          <SynthesisAgentSelector
            agents={agents}
            synthesisRole={role}
            campaignDefaults={campaignDefaultAgents}
            profileDefaults={profileDefaultAgents}
            value={selectedAgentId}
            onChange={setSelectedAgentId}
            label="Agent"
            disabled={loading}
          />
        )}
      </div>

      <div className="mb-3 space-y-1.5">
        <label
          htmlFor={instructionsId}
          className="block text-xs font-medium"
          style={{ color: "var(--text-secondary)" }}
        >
          Steering instructions (optional)
        </label>
        <textarea
          id={instructionsId}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          disabled={loading}
          rows={2}
          placeholder={
            entityType === "session"
              ? "e.g., Focus on faction fallout, keep pacing tight..."
              : "e.g., Escalate tension with the rival guild, add a twist..."
          }
          className="w-full resize-y border px-2.5 py-1.5 text-xs disabled:opacity-50"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        />
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        {entityType === "session" ? (
          <>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runSynthesis("prep")}
              className="inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium disabled:opacity-50"
              style={{
                borderColor: "var(--border-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
              {loading ? "Synthesizing..." : "Synthesize Prep"}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runSynthesis("recap")}
              className="inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium disabled:opacity-50"
              style={{
                borderColor: "var(--border-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
              {loading ? "Synthesizing..." : "Synthesize Recap"}
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={loading}
            onClick={() => void runSynthesis("what_might_happen")}
            className="inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium disabled:opacity-50"
            style={{
              borderColor: "var(--border-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
            {loading ? "Synthesizing..." : "Synthesize Next Developments"}
          </button>
        )}
      </div>

      {error && (
        <p className="mb-2 text-xs" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}

      {result && (
        <div
          className="border p-4"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-canvas)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <div
            className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            <span>Draft: {result.target}</span>
            <div className="flex items-center gap-2">
              <span>{result.model}</span>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 border px-2 py-0.5 font-sans text-[11px] font-medium normal-case tracking-normal"
                style={{
                  borderColor: "var(--border-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                {copied ? (
                  <Check className="h-3 w-3" strokeWidth={1.5} />
                ) : (
                  <Copy className="h-3 w-3" strokeWidth={1.5} />
                )}
                {copied ? "Copied" : "Copy"}
              </button>
              {onAppendToDmNotes && (
                <button
                  type="button"
                  disabled={appending}
                  onClick={() => void handleAppend()}
                  className="inline-flex items-center gap-1 border px-2 py-0.5 font-sans text-[11px] font-medium normal-case tracking-normal disabled:opacity-50"
                  style={{
                    borderColor: "var(--border-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--text-primary)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  {appended ? (
                    <Check className="h-3 w-3" strokeWidth={1.5} />
                  ) : (
                    <FilePlus2 className="h-3 w-3" strokeWidth={1.5} />
                  )}
                  {appending
                    ? "Appending..."
                    : appended
                      ? "Appended"
                      : "Append to DM Notes"}
                </button>
              )}
            </div>
          </div>
          {result.off_script_detection?.off_script && (
            <div
              data-testid="off-script-banner"
              role="status"
              className="mb-3 border px-3 py-2 text-xs"
              style={{
                borderColor: "var(--accent-primary)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <p className="font-semibold">Off-script divergence detected</p>
              {result.off_script_detection.reason && (
                <p className="mt-0.5" style={{ color: "var(--text-secondary)" }}>
                  {result.off_script_detection.reason}
                </p>
              )}
              {result.off_script_detection.diverged_beats.length > 0 && (
                <p className="mt-1" style={{ color: "var(--text-muted)" }}>
                  Unvisited beats: {result.off_script_detection.diverged_beats.join(", ")}
                </p>
              )}
            </div>
          )}
          <MarkdownProse content={result.content} />
        </div>
      )}
    </div>
  );
}
