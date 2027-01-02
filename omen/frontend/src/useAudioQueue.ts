import { useCallback, useEffect, useRef, useState } from "react";
import type { DialogueAudioChunk } from "./api";

function base64ToBlobUrl(base64: string, mediaType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mediaType }));
}

/**
 * Plays sequenced audio chunks in order, one at a time. Chunks may arrive out
 * of order; each plays only once every earlier `seq` has played. A chunk that
 * fails to decode or play is reported via `onError` and skipped.
 */
export function useAudioQueue(onError: (message: string) => void) {
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const pendingRef = useRef<Map<number, DialogueAudioChunk>>(new Map());
  const nextSeqRef = useRef(0);
  const busyRef = useRef(false);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const releaseCurrent = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.src = "";
      audioRef.current = null;
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }, []);

  // Held in a ref so the end-of-chunk callbacks can call the latest advance.
  const advanceRef = useRef<() => void>(() => undefined);

  const advance = () => {
    if (busyRef.current) return;
    const chunk = pendingRef.current.get(nextSeqRef.current);
    if (!chunk) {
      setIsPlaying(false);
      return;
    }
    pendingRef.current.delete(nextSeqRef.current);
    nextSeqRef.current += 1;

    const finish = () => {
      releaseCurrent();
      busyRef.current = false;
      advanceRef.current();
    };

    try {
      const url = base64ToBlobUrl(chunk.data_base64, chunk.media_type);
      urlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;
      busyRef.current = true;
      setIsPlaying(true);
      audio.onended = finish;
      audio.onerror = () => {
        onErrorRef.current("Audio playback failed for a synthesized sentence.");
        finish();
      };
      void audio.play().catch((err: unknown) => {
        onErrorRef.current(
          err instanceof Error
            ? `Audio playback blocked: ${err.message}`
            : "Audio playback was blocked by the browser."
        );
        finish();
      });
    } catch (err) {
      onErrorRef.current(
        err instanceof Error ? err.message : "Failed to decode audio chunk."
      );
      busyRef.current = false;
      advanceRef.current();
    }
  };

  useEffect(() => {
    advanceRef.current = advance;
  });

  const enqueue = useCallback((chunk: DialogueAudioChunk) => {
    pendingRef.current.set(chunk.seq, chunk);
    advanceRef.current();
  }, []);

  const stop = useCallback(() => {
    releaseCurrent();
    pendingRef.current.clear();
    nextSeqRef.current = 0;
    busyRef.current = false;
    setIsPlaying(false);
  }, [releaseCurrent]);

  return { enqueue, stop, isPlaying };
}
