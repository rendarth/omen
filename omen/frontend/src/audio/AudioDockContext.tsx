import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { DialogueAudioChunk } from "../api";
import { useAudioQueue } from "../useAudioQueue";

export interface AudioDockContextValue {
  isPlaying: boolean;
  muted: boolean;
  activeSpeaker: string | null;
  error: string | null;
  enqueue: (chunk: DialogueAudioChunk, speaker?: string) => void;
  stop: () => void;
  toggleMute: () => void;
  setActiveSpeaker: (speaker: string | null) => void;
  clearError: () => void;
}

const AudioDockContext = createContext<AudioDockContextValue | null>(null);

export function AudioDockProvider({ children }: { children: ReactNode }) {
  const [muted, setMuted] = useState(false);
  const [activeSpeaker, setActiveSpeaker] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const {
    isPlaying: audioIsPlaying,
    enqueue: audioEnqueue,
    stop: audioStop,
  } = useAudioQueue(setError);

  const enqueue = useCallback(
    (chunk: DialogueAudioChunk, speaker?: string) => {
      if (muted) return;
      setError(null);
      if (speaker) {
        setActiveSpeaker(speaker);
      }
      audioEnqueue(chunk);
    },
    [audioEnqueue, muted]
  );

  const stop = useCallback(() => {
    audioStop();
    setActiveSpeaker(null);
  }, [audioStop]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (next) {
        audioStop();
      }
      return next;
    });
  }, [audioStop]);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<AudioDockContextValue>(
    () => ({
      isPlaying: audioIsPlaying,
      muted,
      activeSpeaker,
      error,
      enqueue,
      stop,
      toggleMute,
      setActiveSpeaker,
      clearError,
    }),
    [
      audioIsPlaying,
      muted,
      activeSpeaker,
      error,
      enqueue,
      stop,
      toggleMute,
      clearError,
    ]
  );

  return (
    <AudioDockContext.Provider value={value}>
      {children}
    </AudioDockContext.Provider>
  );
}

export function useAudioDock(): AudioDockContextValue {
  const ctx = useContext(AudioDockContext);
  if (!ctx) {
    throw new Error("useAudioDock must be used inside AudioDockProvider");
  }
  return ctx;
}

export function useOptionalAudioDock(): AudioDockContextValue | null {
  return useContext(AudioDockContext);
}
