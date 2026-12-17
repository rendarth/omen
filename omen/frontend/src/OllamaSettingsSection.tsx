import { useCallback, useState } from "react";
import { updateLlmConfig } from "./api";
import type { LLMConfigResponse } from "./api";
import { SettingsActionButtons } from "./SettingsActionButtons";

interface OllamaSettingsSectionProps {
  config: LLMConfigResponse | null;
  loading: boolean;
  loadError: string | null;
  onConfigUpdated: (config: LLMConfigResponse) => void;
}

export function OllamaSettingsSection({
  config,
  loading,
  loadError,
  onConfigUpdated,
}: OllamaSettingsSectionProps) {
  const [syncedConfig, setSyncedConfig] = useState<LLMConfigResponse | null>(
    config
  );
  const [baseUrl, setBaseUrl] = useState(config?.ollama_base_url ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  if (config !== syncedConfig) {
    setSyncedConfig(config);
    if (config) {
      setBaseUrl(config.ollama_base_url ?? "");
    }
  }

  const handleSave = useCallback(async () => {
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      const updated = await updateLlmConfig({
        ollama_base_url: baseUrl.trim(),
      });
      onConfigUpdated(updated);
      setBaseUrl(updated.ollama_base_url ?? "");
      setSavedMessage("Ollama settings saved.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save Ollama settings."
      );
    } finally {
      setSaving(false);
    }
  }, [baseUrl, onConfigUpdated]);

  const handleReset = useCallback(async () => {
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      const updated = await updateLlmConfig({
        ollama_base_url: null,
      });
      onConfigUpdated(updated);
      setBaseUrl(updated.ollama_base_url ?? "");
      setSavedMessage("Ollama settings reset to fallback.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reset Ollama settings."
      );
    } finally {
      setSaving(false);
    }
  }, [onConfigUpdated]);

  const displayError = error ?? loadError;

  return (
    <section
      aria-labelledby="settings-ollama-local-heading"
      className="space-y-4"
    >
      <div
        className="border-b pb-2"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <h2
          id="settings-ollama-local-heading"
          className="text-xl font-medium"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Ollama &amp; Local
        </h2>
        <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
          Configure your local Ollama endpoint. Manage installed local models
          from the Local Models sidebar view.
        </p>
      </div>

      {loading ? (
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Loading Ollama settings…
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
          {displayError && (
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
              {displayError}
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

          <div className="space-y-1.5">
            <label
              htmlFor="settings-ollama-base-url"
              className="block text-xs font-medium"
              style={{ color: "var(--text-primary)" }}
            >
              Ollama Base URL
            </label>
            <input
              id="settings-ollama-base-url"
              type="url"
              value={baseUrl}
              onChange={(e) => {
                setBaseUrl(e.target.value);
                setSavedMessage(null);
              }}
              placeholder="http://localhost:11434"
              className="w-full max-w-md border px-2.5 py-1.5 text-xs font-mono outline-none"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            />
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Overrides <code>OMEN_OLLAMA_BASE_URL</code>. Leave blank or reset to
              fall back to environment / default.
            </p>
          </div>

          <SettingsActionButtons
            saveLabel="Save Ollama settings"
            saving={saving}
            onSave={() => void handleSave()}
            onReset={() => void handleReset()}
          />
        </div>
      )}
    </section>
  );
}
