import { useCallback, useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { clearTtsConfig, getTtsConfig, updateTtsConfig } from "../api";
import type { TTSConfigResponse, TTSSettingSource } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { SaveIndicator } from "./SaveIndicator";
import { SettingsSectionShell } from "./SettingsSectionShell";

function sourceLabel(source: TTSSettingSource): string {
  if (source === "gui") return "Saved in GUI";
  if (source === "env") return "From env";
  return "Default";
}

export function VoiceTTSSection() {
  const [config, setConfig] = useState<TTSConfigResponse | null>(null);
  const [localTtsUrl, setLocalTtsUrl] = useState("");
  const [piperModel, setPiperModel] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedLabel, setSavedLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  const applyConfig = useCallback((data: TTSConfigResponse) => {
    setConfig(data);
    setLocalTtsUrl(data.local_tts_url ?? "");
    setPiperModel(data.piper_model ?? "");
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getTtsConfig()
      .then((data) => {
        if (!cancelled) {
          applyConfig(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load TTS settings."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyConfig]);

  const handleCommit = useCallback(async () => {
    const trimmedUrl = localTtsUrl.trim();
    const trimmedModel = piperModel.trim();
    if (
      trimmedUrl === (config?.local_tts_url ?? "") &&
      trimmedModel === (config?.piper_model ?? "")
    ) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await updateTtsConfig({
        local_tts_url: trimmedUrl,
        piper_model: trimmedModel,
      });
      applyConfig(updated);
      setSavedLabel("Saved");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save TTS settings."
      );
    } finally {
      setSaving(false);
    }
  }, [localTtsUrl, piperModel, config, applyConfig]);

  const handleConfirmReset = useCallback(async () => {
    setResetting(true);
    setError(null);
    try {
      const updated = await clearTtsConfig();
      applyConfig(updated);
      setSavedLabel("Reset");
      setConfirmReset(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reset TTS settings."
      );
    } finally {
      setResetting(false);
    }
  }, [applyConfig]);

  return (
    <SettingsSectionShell
      headingId="settings-tts-heading"
      title="Voice & TTS"
      description="Configure local text-to-speech endpoints and Piper voice models. Changes auto-save on blur or Enter."
      error={error}
      loading={loading}
      loadingLabel="Loading Voice & TTS settings…"
    >
        <div
          className="border p-4 space-y-4"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
            borderRadius: "var(--radius-md)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className="text-sm font-medium"
              style={{ color: "var(--text-primary)" }}
            >
              Local Speech Engine
            </span>
            <div className="flex items-center gap-3">
              <SaveIndicator saving={saving} savedLabel={savedLabel} />
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                aria-label="Reset Voice & TTS settings"
                className="inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-1 text-xs font-medium transition-colors"
                style={{
                  backgroundColor: "transparent",
                  borderColor: "var(--border-subtle)",
                  color: "var(--danger)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <RotateCcw
                  className="h-3.5 w-3.5"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                Reset
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="settings-local-tts-url"
                className="text-xs font-medium"
                style={{ color: "var(--text-primary)" }}
              >
                Local TTS URL
              </label>
              {config && (
                <span
                  className="text-[11px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {sourceLabel(config.local_tts_url_source)}
                </span>
              )}
            </div>
            <input
              id="settings-local-tts-url"
              type="url"
              value={localTtsUrl}
              onChange={(e) => setLocalTtsUrl(e.target.value)}
              onBlur={() => void handleCommit()}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleCommit();
                }
              }}
              placeholder="http://localhost:8000"
              className="w-full border px-3 py-1.5 text-xs font-mono"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="settings-piper-model"
                className="text-xs font-medium"
                style={{ color: "var(--text-primary)" }}
              >
                Piper Model
              </label>
              {config && (
                <span
                  className="text-[11px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {sourceLabel(config.piper_model_source)}
                </span>
              )}
            </div>
            <input
              id="settings-piper-model"
              type="text"
              value={piperModel}
              onChange={(e) => setPiperModel(e.target.value)}
              onBlur={() => void handleCommit()}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleCommit();
                }
              }}
              placeholder="en_US-lessac-medium"
              className="w-full border px-3 py-1.5 text-xs font-mono"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            />
          </div>
        </div>

      {confirmReset && (
        <ConfirmDialog
          title="Reset Voice & TTS settings?"
          message="This clears your custom local TTS URL and Piper model, reverting to environment/default values."
          confirmLabel="Reset"
          destructive
          busy={resetting}
          onConfirm={() => void handleConfirmReset()}
          onCancel={() => setConfirmReset(false)}
        />
      )}
    </SettingsSectionShell>
  );
}
