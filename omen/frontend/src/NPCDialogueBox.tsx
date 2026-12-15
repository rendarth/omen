import { FormEvent, useEffect, useState } from "react";
import { Eye, Send } from "lucide-react";
import { DialogueTurn, streamNPCDialogue } from "./api";
import { MarkdownProse } from "./MarkdownProse";

interface NPCDialogueBoxProps {
  campaignSlug: string;
  npcSlug: string;
  npcName: string;
}

export function NPCDialogueBox({
  campaignSlug,
  npcSlug,
  npcName,
}: NPCDialogueBoxProps) {
  const [prompt, setPrompt] = useState("");
  const [turns, setTurns] = useState<DialogueTurn[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTurns([]);
    setPrompt("");
    setModelUsed(null);
    setError(null);
  }, [campaignSlug, npcSlug]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || streaming) return;

    setError(null);
    setPrompt("");
    const historySnapshot = [...turns];
    setTurns((prev) => [
      ...prev,
      { role: "user", content: trimmed },
      { role: "assistant", content: "" },
    ]);
    setStreaming(true);

    try {
      const model = await streamNPCDialogue(
        campaignSlug,
        npcSlug,
        trimmed,
        historySnapshot,
        (token) => {
          setTurns((prev) => {
            if (prev.length === 0) return prev;
            const next = [...prev];
            const last = next[next.length - 1];
            next[next.length - 1] = {
              ...last,
              content: last.content + token,
            };
            return next;
          });
        }
      );
      if (model) setModelUsed(model);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to stream NPC dialogue.");
    } finally {
      setStreaming(false);
    }
  }

  return (
    <div
      className="mt-6 border-t pt-5"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h4
            className="text-sm font-semibold"
            style={{
              fontFamily: "var(--font-display)",
              color: "var(--text-primary)",
            }}
          >
            Live Dialogue — {npcName}
          </h4>
          <span
            className="inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wider"
            style={{
              borderColor: "var(--spoiler-npc-border)",
              backgroundColor: "var(--spoiler-npc-bg)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <Eye className="h-3 w-3" strokeWidth={1.5} />
            npc:{npcSlug}
          </span>
        </div>
        {modelUsed && (
          <span
            className="font-mono text-[11px]"
            style={{ color: "var(--text-muted)" }}
          >
            {modelUsed}
          </span>
        )}
      </div>

      {turns.length > 0 && (
        <div
          className="mb-3 space-y-3 border p-3"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-canvas)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {turns.map((turn, idx) => (
            <div key={idx} className="text-sm">
              <div
                className="mb-1 font-mono text-[11px] uppercase tracking-wider"
                style={{ color: "var(--text-muted)" }}
              >
                {turn.role === "user" ? "DM / Table" : npcName}
              </div>
              {turn.role === "assistant" ? (
                <MarkdownProse content={turn.content || (streaming ? "..." : "")} />
              ) : (
                <p style={{ color: "var(--text-secondary)" }}>{turn.content}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {error && (
        <p className="mb-2 text-xs" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={`Prompt ${npcName} in character...`}
          disabled={streaming}
          className="flex-1 border px-3 py-1.5 text-sm focus:outline-none"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        />
        <button
          type="submit"
          disabled={streaming || !prompt.trim()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium disabled:opacity-50"
          style={{
            backgroundColor: "var(--accent-primary)",
            color: "var(--bg-canvas)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
          {streaming ? "Speaking..." : "Speak"}
        </button>
      </form>
    </div>
  );
}
