import { useCallback, useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { getLlmConfig, updateLlmConfig } from "../api";
import type { LLMConfigResponse, LLMMode, LLMTaskTier } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { SaveIndicator } from "./SaveIndicator";
import { SettingsSectionShell } from "./SettingsSectionShell";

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

export function LLMOllamaSection() {
  const [config, setConfig] = useState<LLMConfigResponse | null>(null);
  const [mode, setMode] = useState<LLMMode>("cloud");
  const [overrides, setOverrides] = useState<Record<LLMTaskTier, string>>({
    npc_dialogue: "",
    synthesis: "",
    embeddings: "",
  });
  const [ollamaUrl, setOllamaUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingLlm, setSavingLlm] = useState(false);
  const [savedLlm, setSavedLlm] = useState<string | null>(null);
  const [savingOllama, setSavingOllama] = useState(false);
  const [savedOllama, setSavedOllama] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingReset, setPendingReset] = useState<"llm" | "ollama" | null>(
    null
  );
  const [resetting, setResetting] = useState(false);

  const applyConfig = useCallback((data: LLMConfigResponse) => {
    setConfig(data);
    setMode(data.mode === "local" ? "local" : "cloud");
    setOverrides({
      npc_dialogue: data.global_overrides.npc_dialogue ?? "",
      synthesis: data.global_overrides.synthesis ?? "",
      embeddings: data.global_overrides.embeddings ?? "",
    });
    setOllamaUrl(data.ollama_base_url ?? "");
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getLlmConfig()
      .then((data) => {
        if (!cancelled) {
          applyConfig(data);
          setError(null);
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
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyConfig]);

  const persistLlm = useCallback(
    async (nextMode: LLMMode, nextOverrides: Record<LLMTaskTier, string>) => {
      setSavingLlm(true);
      setError(null);
      try {
        const updated = await updateLlmConfig({
          mode: nextMode,
          global_overrides: {
            npc_dialogue: nextOverrides.npc_dialogue.trim(),
            synthesis: nextOverrides.synthesis.trim(),
            embeddings: nextOverrides.embeddings.trim(),
          },
        });
        applyConfig(updated);
        setSavedLlm("Saved");
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to save LLM settings."
        );
      } finally {
        setSavingLlm(false);
      }
    },
    [applyConfig]
  );

  const handleModeChange = useCallback(
    (nextMode: LLMMode) => {
      setMode(nextMode);
      void persistLlm(nextMode, overrides);
    },
    [overrides, persistLlm]
  );

  const handleTierCommit = useCallback(() => {
    const prev = config?.global_overrides ?? {};
    const changed =
      overrides.npc_dialogue.trim() !== (prev.npc_dialogue ?? "") ||
      overrides.synthesis.trim() !== (prev.synthesis ?? "") ||
      overrides.embeddings.trim() !== (prev.embeddings ?? "");
    if (!changed) return;
    void persistLlm(mode, overrides);
  }, [config, mode, overrides, persistLlm]);

  const handleOllamaCommit = useCallback(async () => {
    const trimmed = ollamaUrl.trim();
    if (trimmed === (config?.ollama_base_url ?? "")) return;
    setSavingOllama(true);
    setError(null);
    try {
      const updated = await updateLlmConfig({ ollama_base_url: trimmed });
      applyConfig(updated);
      setSavedOllama("Saved");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save Ollama settings."
      );
    } finally {
      setSavingOllama(false);
    }
  }, [ollamaUrl, config, applyConfig]);

  const handleConfirmReset = useCallback(async () => {
    if (!pendingReset) return;
    setResetting(true);
    setError(null);
    try {
      if (pendingReset === "llm") {
        const updated = await updateLlmConfig({
          mode: null,
          global_overrides: null,
        });
        applyConfig(updated);
        setSavedLlm("Reset");
      } else {
        const updated = await updateLlmConfig({ ollama_base_url: null });
        applyConfig(updated);
        setSavedOllama("Reset");
      }
      setPendingReset(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reset settings."
      );
    } finally {
      setResetting(false);
    }
  }, [pendingReset, applyConfig]);

  return (
    <SettingsSectionShell
      headingId="settings-llm-heading"
      title="LLM & Ollama"
      description="Routing mode saves immediately. Model overrides and Ollama endpoint auto-save on blur or Enter."
      error={error}
      loading={loading}
      loadingLabel="Loading LLM & Ollama settings…"
    >
      <div className="space-y-6">
          <div
            className="border p-4 space-y-4"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              borderRadius: "var(--radius-md)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3
                  className="text-sm font-medium"
                  style={{ color: "var(--text-primary)" }}
                >
                  Routing &amp; Default Models
                </h3>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Choose cloud or local Ollama routing and optional per-tier
                  model overrides.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <SaveIndicator saving={savingLlm} savedLabel={savedLlm} />
                <button
                  type="button"
                  onClick={() => setPendingReset("llm")}
                  aria-label="Reset LLM settings"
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

            <div
              role="radiogroup"
              aria-label="LLM routing mode"
              className="inline-flex border p-0.5"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {(["cloud", "local"] as const).map((opt) => {
                const selected = mode === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => handleModeChange(opt)}
                    className="cursor-pointer px-3 py-1 text-xs font-medium capitalize transition-colors"
                    style={{
                      backgroundColor: selected
                        ? "var(--bg-surface)"
                        : "transparent",
                      color: selected
                        ? "var(--text-primary)"
                        : "var(--text-muted)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    {opt === "cloud" ? "Cloud" : "Local (Ollama)"}
                  </button>
                );
              })}
            </div>

            <div className="space-y-3">
              {LLM_TIERS.map((tier) => {
                const preset = config?.presets[tier.id];
                const effectiveModel =
                  preset?.[mode === "local" ? "local" : "cloud"];
                return (
                  <div key={tier.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`llm-tier-${tier.id}`}
                        className="text-xs font-medium"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {tier.label}
                      </label>
                      {effectiveModel && (
                        <span
                          className="text-[11px] font-mono"
                          style={{ color: "var(--text-muted)" }}
                        >
                          Default: {effectiveModel}
                        </span>
                      )}
                    </div>
                    <p
                      className="text-[11px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {tier.description}
                    </p>
                    <input
                      id={`llm-tier-${tier.id}`}
                      type="text"
                      value={overrides[tier.id]}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [tier.id]: e.target.value,
                        }))
                      }
                      onBlur={handleTierCommit}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleTierCommit();
                        }
                      }}
                      placeholder={effectiveModel ?? "provider/model-name"}
                      className="w-full border px-3 py-1.5 text-xs font-mono"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div
            className="border p-4 space-y-3"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              borderRadius: "var(--radius-md)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3
                  className="text-sm font-medium"
                  style={{ color: "var(--text-primary)" }}
                >
                  Ollama Endpoint
                </h3>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Local host URL used for Ollama inference and model management.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <SaveIndicator saving={savingOllama} savedLabel={savedOllama} />
                <button
                  type="button"
                  onClick={() => setPendingReset("ollama")}
                  aria-label="Reset Ollama endpoint"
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

            <div>
              <label
                htmlFor="settings-ollama-base-url"
                className="block text-xs font-medium mb-1"
                style={{ color: "var(--text-primary)" }}
              >
                Ollama Base URL
              </label>
              <input
                id="settings-ollama-base-url"
                type="url"
                value={ollamaUrl}
                onChange={(e) => setOllamaUrl(e.target.value)}
                onBlur={() => void handleOllamaCommit()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleOllamaCommit();
                  }
                }}
                placeholder="http://localhost:11434"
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
      </div>

      {pendingReset && (
        <ConfirmDialog
          title={
            pendingReset === "llm"
              ? "Reset LLM settings to fallback?"
              : "Reset Ollama endpoint to fallback?"
          }
          message={
            pendingReset === "llm"
              ? "This clears your custom routing mode and per-tier model overrides, reverting to environment/default values."
              : "This clears your custom Ollama base URL and reverts to the default local endpoint."
          }
          confirmLabel="Reset"
          destructive
          busy={resetting}
          onConfirm={() => void handleConfirmReset()}
          onCancel={() => setPendingReset(null)}
        />
      )}
    </SettingsSectionShell>
  );
}
