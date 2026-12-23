import { Square, Volume2, VolumeX, X } from "lucide-react";
import { useAudioDock } from "../audio/AudioDockContext";

export function AudioDockPopover({ onClose }: { onClose: () => void }) {
  const audio = useAudioDock();

  return (
    <aside
      aria-label="Audio Controls"
      className="fixed bottom-20 right-5 z-40 flex w-72 max-w-[calc(100vw-2.5rem)] flex-col border p-4"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        color: "var(--text-primary)",
        borderRadius: "var(--radius-md)",
        boxShadow: "var(--shadow-elevated)",
      }}
    >
      <div
        className="mb-3 flex items-center justify-between border-b pb-2"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-2">
          <Volume2
            className="h-4 w-4"
            strokeWidth={1.5}
            style={{ color: "var(--accent-primary)" }}
            aria-hidden="true"
          />
          <h2
            className="text-sm font-semibold"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Audio &amp; TTS
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Audio Controls"
          className="p-1 opacity-70 hover:opacity-100"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>

      <div className="space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <span style={{ color: "var(--text-muted)" }}>Status</span>
          <span style={{ fontFamily: "var(--font-mono)" }}>
            {audio.isPlaying ? "Playing" : "Idle"}
          </span>
        </div>

        {audio.activeSpeaker && (
          <div className="flex items-center justify-between">
            <span style={{ color: "var(--text-muted)" }}>Speaker</span>
            <span className="font-medium">{audio.activeSpeaker}</span>
          </div>
        )}

        {audio.error && (
          <div
            role="alert"
            className="border px-2.5 py-1.5 text-xs"
            style={{
              borderColor: "var(--danger)",
              backgroundColor: "var(--danger-subtle)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            {audio.error}
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={audio.toggleMute}
            aria-label={audio.muted ? "Unmute Audio" : "Mute Audio"}
            className="flex flex-1 items-center justify-center gap-1.5 border px-2.5 py-1.5 font-medium"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            {audio.muted ? (
              <>
                <VolumeX className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Unmute</span>
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Mute</span>
              </>
            )}
          </button>

          {audio.isPlaying && (
            <button
              type="button"
              onClick={audio.stop}
              className="flex items-center justify-center gap-1.5 border px-2.5 py-1.5 font-medium"
              style={{
                borderColor: "var(--danger)",
                backgroundColor: "var(--danger-subtle)",
                color: "var(--danger)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <Square className="h-3 w-3" strokeWidth={1.5} />
              <span>Stop</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
