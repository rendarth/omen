import { useId, useState } from "react";
import { Sparkles } from "lucide-react";
import {
  SynthesisResponse,
  synthesizePlotThread,
  synthesizeSession,
} from "./api";
import { MarkdownProse } from "./MarkdownProse";

interface SynthesisBoxProps {
  campaignSlug: string;
  entityType: "session" | "plot-thread";
  entitySlug: string;
}

export function SynthesisBox({
  campaignSlug,
  entityType,
  entitySlug,
}: SynthesisBoxProps) {
  const [loading, setLoading] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [result, setResult] = useState<SynthesisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const instructionsId = useId();

  // The parent remounts this component (via a `key` derived from the entity
  // identity) whenever the entity changes, which resets synthesis state.
  // No effect-driven set state is needed (#48).
  async function runSynthesis(target: "prep" | "recap" | "what_might_happen") {
    if (loading) return;
    setLoading(true);
    setError(null);
    const trimmedInstructions = instructions.trim();
    try {
      const response =
        entityType === "session"
          ? await synthesizeSession(
              campaignSlug,
              entitySlug,
              target === "prep" ? "prep" : "recap",
              trimmedInstructions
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
            className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            <span>Draft: {result.target}</span>
            <span>{result.model}</span>
          </div>
          <MarkdownProse content={result.content} />
        </div>
      )}
    </div>
  );
}
