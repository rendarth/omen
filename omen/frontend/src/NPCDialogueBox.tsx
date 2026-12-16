import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Eye, Send, Square, Volume2, VolumeX } from "lucide-react";
import {
  DialogueAudioChunk,
  DialogueTurn,
  streamNPCDialogue,
} from "./api";
import { MarkdownProse } from "./MarkdownProse";

interface NPCDialogueBoxProps {
  campaignSlug: string;
  npcSlug: string;
  npcName: string;
  npcLabel: string;
}

function base64ToBlobUrl(base64: string, mediaType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mediaType });
  return URL.createObjectURL(blob);
}

export function NPCDialogueBox({
  campaignSlug,
  npcSlug,
  npcName,
  npcLabel,
}: NPCDialogueBoxProps) {
  const [prompt, setPrompt] = useState("");
  const [turns, setTurns] = useState<DialogueTurn[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  const pendingChunksRef = useRef<Map<number, DialogueAudioChunk>>(new Map());
  const nextSeqRef = useRef<number>(0);
  const playingRef = useRef<boolean>(false);

  const cleanupCurrentAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
  }, []);

  const stopPlayback = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    cleanupCurrentAudio();
    pendingChunksRef.current.clear();
    nextSeqRef.current = 0;
    playingRef.current = false;
    setIsPlayingAudio(false);
    setStreaming(false);
  }, [cleanupCurrentAudio]);

  const playNextChunk = useCallback(() => {
    if (playingRef.current) return;
    const nextChunk = pendingChunksRef.current.get(nextSeqRef.current);
    if (!nextChunk) {
      setIsPlayingAudio(false);
      return;
    }
    pendingChunksRef.current.delete(nextSeqRef.current);
    nextSeqRef.current += 1;

    try {
      const url = base64ToBlobUrl(nextChunk.data_base64, nextChunk.media_type);
      activeUrlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;
      playingRef.current = true;
      setIsPlayingAudio(true);

      const finishAndAdvance = () => {
        cleanupCurrentAudio();
        playingRef.current = false;
        // eslint-disable-next-line react-hooks/immutability -- self-referencing useCallback predates the lint
        playNextChunk();
      };

      audio.onended = finishAndAdvance;
      audio.onerror = () => {
        setAudioError("Audio playback failed for a synthesized sentence.");
        finishAndAdvance();
      };
      void audio.play().catch((err: unknown) => {
        setAudioError(
          err instanceof Error
            ? `Audio playback blocked: ${err.message}`
            : "Audio playback was blocked by the browser."
        );
        finishAndAdvance();
      });
    } catch (err) {
      setAudioError(
        err instanceof Error ? err.message : "Failed to decode audio chunk."
      );
      playingRef.current = false;
      playNextChunk();
    }
  }, [cleanupCurrentAudio]);

  const enqueueAudioChunk = useCallback(
    (chunk: DialogueAudioChunk) => {
      pendingChunksRef.current.set(chunk.seq, chunk);
      playNextChunk();
    },
    [playNextChunk]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset-on-key; migrate to key prop
    stopPlayback();
    setTurns([]);
    setPrompt("");
    setModelUsed(null);
    setError(null);
    setAudioError(null);
  }, [campaignSlug, npcSlug, stopPlayback]);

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
