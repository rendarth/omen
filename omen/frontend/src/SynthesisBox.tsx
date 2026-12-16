import { useEffect, useState } from "react";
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
  const [result, setResult] = useState<SynthesisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset-on-key; migrate to key prop
    setResult(null);
    setError(null);
  }, [campaignSlug, entityType, entitySlug]);

  async function runSynthesis(target: "prep" | "recap" | "what_might_happen") {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const response =
        entityType === "session"
          ? await synthesizeSession(
              campaignSlug,
              entitySlug,
              target === "prep" ? "prep" : "recap"
            )
          : await synthesizePlotThread(campaignSlug, entitySlug, target);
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
      className="mt-6 border-t pt-5"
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
        <div className="flex flex-wrap gap-2">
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
