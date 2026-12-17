import { useCallback, useEffect, useState } from "react";
import { clearTtsConfig, getTtsConfig, updateTtsConfig } from "./api";
import type { TTSConfigResponse, TTSSettingSource } from "./api";
import { SettingsActionButtons } from "./SettingsActionButtons";

function sourceLabel(source: TTSSettingSource): string {
  if (source === "gui") return "Saved in GUI";
  if (source === "env") return "From env";
  return "Unset";
}

export function TTSSettingsSection() {
  const [config, setConfig] = useState<TTSConfigResponse | null>(null);
  const [localTtsUrl, setLocalTtsUrl] = useState("");
  const [piperModel, setPiperModel] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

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

  const handleSave = useCallback(async () => {
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      const updated = await updateTtsConfig({
        local_tts_url: localTtsUrl.trim(),
        piper_model: piperModel.trim(),
      });
      applyConfig(updated);
      setSavedMessage("TTS settings saved.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save TTS settings."
      );
    } finally {
      setSaving(false);
    }
  }, [localTtsUrl, piperModel, applyConfig]);

  const handleReset = useCallback(async () => {
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      const updated = await clearTtsConfig();
      applyConfig(updated);
      setSavedMessage("TTS settings reset to fallback.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reset TTS settings."
      );
    } finally {
      setSaving(false);
    }
  }, [applyConfig]);

  return (
    <section aria-labelledby="settings-tts-heading" className="space-y-4">
      <div
        className="border-b pb-2"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <h2
          id="settings-tts-heading"
          className="text-xl font-medium"
          style={{ fontFamily: "var(--font-display)" }}
        >
          TTS
        </h2>
        <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
          Configure text-to-speech provider defaults and local Piper voice
          settings.
        </p>
      </div>

      {loading ? (
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Loading TTS settings…
        </p>
      ) : (
        <div
          className="border p-4 space-y-4"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
            borderRadius: "var(--radius-md)",
          }}
        >
          {error && (
            <div
              role="alert"
              className="border px-3 py-2 text-xs"
              style={{
                borderColor: "var(--danger)",
                backgroundColor: "var(--danger-subtle)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {error}
            </div>
          )}

          {savedMessage && (
            <div
              className="border px-3 py-2 text-xs"
              style={{
                borderColor: "var(--success)",
                backgroundColor: "var(--success-subtle)",
                color: "var(--success)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {savedMessage}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="settings-tts-local-url"
                  className="block text-xs font-medium"
                  style={{ color: "var(--text-primary)" }}
                >
                  Local TTS URL
                </label>
                {config && (
                  <span
                    className="text-[10px] font-mono uppercase tracking-wider"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {sourceLabel(config.local_tts_url_source)}
                  </span>
                )}
              </div>
              <input
                id="settings-tts-local-url"
                type="url"
                value={localTtsUrl}
                onChange={(e) => {
                  setLocalTtsUrl(e.target.value);
                  setSavedMessage(null);
                }}
                placeholder="http://localhost:8880"
                className="w-full border px-2.5 py-1.5 text-xs font-mono outline-none"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              />
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Overrides <code>OMEN_LOCAL_TTS_URL</code>. Leave blank to fall back
                to environment.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="settings-tts-piper-model"
                  className="block text-xs font-medium"
                  style={{ color: "var(--text-primary)" }}
                >
                  Piper Model
                </label>
                {config && (
                  <span
                    className="text-[10px] font-mono uppercase tracking-wider"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {sourceLabel(config.piper_model_source)}
                  </span>
                )}
              </div>
              <input
                id="settings-tts-piper-model"
                type="text"
                value={piperModel}
                onChange={(e) => {
                  setPiperModel(e.target.value);
                  setSavedMessage(null);
                }}
                placeholder="/path/to/voice.onnx"
                className="w-full border px-2.5 py-1.5 text-xs font-mono outline-none"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              />
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Overrides <code>OMEN_PIPER_MODEL</code>. Leave blank to fall back to
                environment.
              </p>
            </div>
          </div>

          <SettingsActionButtons
            saveLabel="Save TTS settings"
            saving={saving}
            onSave={() => void handleSave()}
            onReset={() => void handleReset()}
          />
        </div>
      )}
    </section>
  );
}
