import { useCallback, useEffect, useState } from "react";
import { Save } from "lucide-react";
import { getLlmConfig, updateLlmConfig } from "./api";
import type { LLMConfigResponse, LLMMode, LLMTaskTier } from "./api";
import { PRIMARY_BTN_STYLE } from "./entities/ui";

const LLM_TIERS: Array<{ id: LLMTaskTier; label: string; description: string }> = [
  {
    id: "npc_dialogue",
    label: "NPC Dialogue", // term-ok: workspace-global LLM task tier label
    description: "Fast conversational model for live NPC roleplay.", // term-ok: workspace-global LLM task tier description
  },
  {
    id: "synthesis",
    label: "DM Synthesis",
    description: "Higher-reasoning model for session & plot thread synthesis.", // term-ok: workspace-global LLM task tier description
  },
  {
    id: "embeddings",
    label: "Embeddings",
    description: "Embedding model for campaign & rulebook semantic search.", // term-ok: workspace-global LLM task tier description
  },
];

interface LLMSettingsSectionProps {
  sharedConfig?: LLMConfigResponse | null;
  sharedLoading?: boolean;
  sharedLoadError?: string | null;
  onConfigUpdated?: (config: LLMConfigResponse) => void;
}

export function LLMSettingsSection({
  sharedConfig,
  sharedLoading,
  sharedLoadError,
  onConfigUpdated,
}: LLMSettingsSectionProps = {}) {
  const isShared = sharedConfig !== undefined || sharedLoading !== undefined;
  const [config, setConfig] = useState<LLMConfigResponse | null>(
    sharedConfig ?? null
  );
  const [mode, setMode] = useState<LLMMode>("cloud");
  const [overrides, setOverrides] = useState<Record<LLMTaskTier, string>>({
    npc_dialogue: "",
    synthesis: "",
    embeddings: "",
  });
  const [localLoading, setLocalLoading] = useState(!isShared);
  const loading = isShared ? Boolean(sharedLoading) : localLoading;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const applyConfig = useCallback((data: LLMConfigResponse) => {
    setConfig(data);
    setMode(data.mode === "local" ? "local" : "cloud");
    setOverrides({
      npc_dialogue: data.global_overrides.npc_dialogue ?? "",
      synthesis: data.global_overrides.synthesis ?? "",
      embeddings: data.global_overrides.embeddings ?? "",
    });
  }, []);

  if (isShared && sharedConfig && sharedConfig !== config) {
    applyConfig(sharedConfig);
  }

  useEffect(() => {
    if (isShared) {
      return;
    }
    let cancelled = false;
    getLlmConfig()
      .then((data) => {
        if (!cancelled) {
          applyConfig(data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load LLM settings."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLocalLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isShared, applyConfig]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      const updated = await updateLlmConfig({
        mode,
        global_overrides: {
          npc_dialogue: overrides.npc_dialogue.trim(),
          synthesis: overrides.synthesis.trim(),
          embeddings: overrides.embeddings.trim(),
        },
      });
      applyConfig(updated);
      onConfigUpdated?.(updated);
      setSavedMessage("LLM settings saved.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save LLM settings."
      );
    } finally {
      setSaving(false);
    }
  }, [mode, overrides, applyConfig, onConfigUpdated]);

  const handleReset = useCallback(async () => {
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      const updated = await updateLlmConfig({
        mode: null,
        global_overrides: null,
      });
      applyConfig(updated);
      onConfigUpdated?.(updated);
      setSavedMessage("LLM settings reset to fallback.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reset LLM settings."
      );
    } finally {
      setSaving(false);
    }
  }, [applyConfig, onConfigUpdated]);

  const displayError = error ?? (isShared ? (sharedLoadError ?? null) : null);

  return (
    <section aria-labelledby="settings-llm-models-heading" className="space-y-4">
      <div
        className="border-b pb-2"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <h2
          id="settings-llm-models-heading"
          className="text-xl font-medium"
          style={{ fontFamily: "var(--font-display)" }}
        >
          LLM &amp; Models
        </h2>
        <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
          Choose between cloud and local LLM modes and set default models per
          task tier. Leave a model blank to use the active mode&apos;s preset or
          environment fallback.
        </p>
      </div>

      {loading ? (
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Loading LLM settings…
        </p>
      ) : (
        <div
          className="border p-4 space-y-5"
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

          <fieldset className="space-y-2">
            <legend
              className="text-xs font-medium uppercase tracking-wider"
              style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
            >
              LLM Mode
            </legend>
            <div className="flex flex-wrap gap-3">
              {(["cloud", "local"] as const).map((option) => (
                <label
                  key={option}
                  className="inline-flex cursor-pointer items-center gap-2 border px-3 py-2 text-xs font-medium"
                  style={{
                    borderColor:
                      mode === option
                        ? "var(--accent-primary)"
                        : "var(--border-subtle)",
                    backgroundColor:
                      mode === option
                        ? "var(--bg-elevated)"
                        : "var(--bg-canvas)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  <input
                    type="radio"
                    name="llm-mode"
                    value={option}
                    checked={mode === option}
                    onChange={() => {
                      setMode(option);
                      setSavedMessage(null);
                    }}
                  />
                  <span>{option === "cloud" ? "Cloud" : "Local"}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 md:grid-cols-3">
            {LLM_TIERS.map((tier) => {
              const preset = config?.presets?.[tier.id]?.[mode] ?? "";
              const inputId = `llm-tier-${tier.id}`;
              return (
                <div key={tier.id} className="space-y-1.5">
                  <label
                    htmlFor={inputId}
                    className="block text-xs font-semibold"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {tier.label}
                  </label>
                  <input
                    id={inputId}
                    type="text"
                    value={overrides[tier.id]}
                    onChange={(e) => {
                      setOverrides((prev) => ({
                        ...prev,
                        [tier.id]: e.target.value,
                      }));
                      setSavedMessage(null);
                    }}
                    placeholder={preset || "Default preset"}
                    className="w-full border px-3 py-1.5 font-mono text-xs"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  />
                  <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                    {tier.description}
                    {preset ? ` Preset: ${preset}` : ""}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
              style={PRIMARY_BTN_STYLE}
            >
              <Save className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              Save LLM settings
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleReset()}
              className="inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              Reset to fallback
            </button>
            {savedMessage && (
              <span className="text-xs" style={{ color: "var(--success)" }}>
                {savedMessage}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
