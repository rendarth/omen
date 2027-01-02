import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Eye, Send, Square, Volume2, VolumeX } from "lucide-react";
import {
  DialogueAudioChunk,
  DialogueTurn,
  streamNPCDialogue,
} from "./api";
import { useOptionalAudioDock } from "./audio/AudioDockContext";
import { MarkdownProse } from "./MarkdownProse";
import { useTerms } from "./terminology";
import { useAudioQueue } from "./useAudioQueue";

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
  const terms = useTerms();
  const npcLabel = terms.npc;
  const [prompt, setPrompt] = useState("");
  const [turns, setTurns] = useState<DialogueTurn[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const audioDock = useOptionalAudioDock();
  const {
    stop: localStopAudio,
    enqueue: localEnqueueAudio,
    isPlaying: localIsPlayingAudio,
  } = useAudioQueue(setAudioError);
  const dockStop = audioDock?.stop;
  const dockEnqueue = audioDock?.enqueue;
  const stopAudio = useCallback(() => {
    if (dockStop) {
      dockStop();
    } else {
      localStopAudio();
    }
  }, [dockStop, localStopAudio]);
  const enqueueAudioChunk = useCallback(
    (chunk: DialogueAudioChunk) => {
      if (dockEnqueue) {
        dockEnqueue(chunk, npcName);
      } else {
        localEnqueueAudio(chunk);
      }
    },
    [dockEnqueue, localEnqueueAudio, npcName]
  );
  const isPlayingAudio = audioDock ? audioDock.isPlaying : localIsPlayingAudio;

  const stopPlayback = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    stopAudio();
    setStreaming(false);
  }, [stopAudio]);

  useEffect(() => {
    return () => {
      stopPlayback();
    };
  }, [stopPlayback]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || streaming) return;

    stopPlayback();
    setError(null);
    setAudioError(null);
    setPrompt("");
    const historySnapshot = [...turns];
    setTurns((prev) => [
      ...prev,
      { role: "user", content: trimmed },
      { role: "assistant", content: "" },
    ]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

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
        },
        {
          streamAudio: voiceEnabled,
          signal: controller.signal,
          onAudioChunk: enqueueAudioChunk,
          onAudioError: (msg) => setAudioError(msg),
        }
      );
      if (model) setModelUsed(model);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        // DM interrupted playback; no error banner needed.
      } else {
        setError(
          err instanceof Error ? err.message : `Failed to stream ${npcLabel} dialogue.`
        );
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setVoiceEnabled((prev) => !prev)}
            className="inline-flex items-center gap-1.5 border px-2 py-1 text-xs font-medium"
            style={{
              borderColor: voiceEnabled
                ? "var(--accent-primary)"
                : "var(--border-subtle)",
              backgroundColor: voiceEnabled
                ? "var(--accent-subtle)"
                : "var(--bg-surface)",
              color: voiceEnabled
                ? "var(--text-primary)"
                : "var(--text-muted)",
              borderRadius: "var(--radius-sm)",
            }}
            aria-pressed={voiceEnabled}
            title={
              voiceEnabled
                ? `Disable live ${npcLabel} voice audio`
                : `Enable live ${npcLabel} voice audio`
            }
          >
            {voiceEnabled ? (
              <Volume2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            ) : (
              <VolumeX className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            {voiceEnabled ? "Voice On" : "Voice Off"}
          </button>
          {(streaming || isPlayingAudio) && (
            <button
              type="button"
              onClick={stopPlayback}
              className="inline-flex items-center gap-1.5 border px-2 py-1 text-xs font-medium"
              style={{
                borderColor: "var(--danger)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--danger)",
                borderRadius: "var(--radius-sm)",
              }}
              title="Stop streaming and interrupt audio playback"
            >
              <Square className="h-3 w-3" strokeWidth={1.5} />
              Stop
            </button>
          )}
          {modelUsed && (
            <span
              className="font-mono text-[11px]"
              style={{ color: "var(--text-muted)" }}
            >
              {modelUsed}
            </span>
          )}
        </div>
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
      {audioError && (
        <p className="mb-2 text-xs" style={{ color: "var(--text-muted)" }}>
          TTS: {audioError}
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
