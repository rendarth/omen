import { useCallback, useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import {
  checkSessionOffScript,
  generateNextSession,
  getCampaign,
  getCredentials,
  getEffectiveLlmConfig,
  listOllamaModels,
  type OffScriptDetection,
  type SessionDetail,
} from "../api";
import { useTerms } from "../terminology";
import { PRIMARY_BTN_STYLE, SelectField } from "./ui";

const PROVIDER_DEFAULT_MODELS: Record<string, string[]> = {
  anthropic: ["anthropic/claude-sonnet-4-20250514"],
  openai: ["openai/gpt-4o"],
  gemini: ["gemini/gemini-2.5-pro", "gemini/gemini-2.5-flash"],
  openrouter: ["openrouter/anthropic/claude-sonnet-4"],
};

interface GenerateNextSessionPanelProps {
  campaignSlug: string;
  previousSessionSlug: string;
  onGenerated: (session: SessionDetail) => void;
  onClose: () => void;
}

export function GenerateNextSessionPanel({
  campaignSlug,
  previousSessionSlug,
  onGenerated,
  onClose,
}: GenerateNextSessionPanelProps) {
  const terms = useTerms();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [model, setModel] = useState("");
  const [instructions, setInstructions] = useState("");
  const [defaultModel, setDefaultModel] = useState<string | null>(null);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [pendingOffScript, setPendingOffScript] =
    useState<OffScriptDetection | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      getCampaign(campaignSlug)
        .then((campaign) => getEffectiveLlmConfig(campaign.system_profile))
        .catch(() => null),
      getCredentials().catch(() => ({ providers: {} as Record<string, boolean> })),
      listOllamaModels().catch(() => []),
    ]).then(([config, creds, ollamaModels]) => {
      if (cancelled) return;
      const options: string[] = [];
      const add = (m: string | undefined | null) => {
        if (m && !options.includes(m)) options.push(m);
      };
      if (config) {
        setDefaultModel(config.synthesis);
        add(config.synthesis);
        add(config.npc_dialogue);
      }
      for (const [provider, configured] of Object.entries(creds.providers)) {
        if (!configured) continue;
        for (const m of PROVIDER_DEFAULT_MODELS[provider] ?? []) {
          add(m);
        }
      }
      for (const ollama of ollamaModels) {
        add(`ollama/${ollama.name}`);
      }
      setAvailableModels(options);
    });
    return () => {
      cancelled = true;
    };
  }, [campaignSlug]);

  const modelOptions = useMemo(() => {
    if (availableModels.length > 0) return availableModels;
    return defaultModel ? [defaultModel] : [];
  }, [availableModels, defaultModel]);

  const runGenerate = useCallback(
    async (tangentMode?: "confirm_tangent" | "override_on_rail") => {
      setLoading(true);
      setError(null);
      setPendingOffScript(null);
      try {
        const created = await generateNextSession(campaignSlug, {
          previous_session_slug: previousSessionSlug,
          model: model || defaultModel || undefined,
          instructions,
          ...(tangentMode ? { tangent_mode: tangentMode } : {}),
        });
        onGenerated(created);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : `Failed to generate next ${terms.session}.`
        );
      } finally {
        setLoading(false);
      }
    },
    [
      campaignSlug,
      previousSessionSlug,
      model,
      defaultModel,
      instructions,
      terms.session,
      onGenerated,
    ]
  );

  const handleGenerate = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const detection = await checkSessionOffScript(
        campaignSlug,
        previousSessionSlug
      ).catch(() => null);
      if (detection?.off_script) {
        setPendingOffScript(detection);
        setLoading(false);
        return;
      }
    } catch {
      // Fall through to generation if check fails
    }
    await runGenerate();
  }, [campaignSlug, previousSessionSlug, runGenerate]);

  return (
    <div
      className="border-b px-4 py-4"
      style={{
        backgroundColor: "var(--bg-elevated)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="space-y-3">
        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
          Draft the next {terms.session}&rsquo;s Prep from the previous{" "}
          {terms.session} and active {terms.plot_threads}, then open it in the
          editor.
        </p>

        <SelectField
          id="generate-next-model"
          label="Model"
          value={model || defaultModel || ""}
          options={modelOptions}
          onChange={(value) => setModel(value || "")}
        />

        <div>
          <label
            htmlFor="generate-next-instructions"
            className="mb-1 block text-xs font-medium"
          >
            Steering Prompt (optional)
          </label>
          <textarea
            id="generate-next-instructions"
            rows={3}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="e.g. focus on the thieves’ guild ambush"
            className="w-full border px-3 py-2 text-sm outline-none"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          />
        </div>

        {pendingOffScript && (
          <div
            data-testid="off-script-confirm-dialog"
            role="alertdialog"
            aria-label="Confirm off-script divergence"
            className="border p-3 text-xs space-y-2"
            style={{
              borderColor: "var(--accent-primary)",
              backgroundColor: "var(--bg-surface)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <p className="font-semibold">Off-script divergence detected</p>
            {pendingOffScript.reason && (
              <p style={{ color: "var(--text-secondary)" }}>
                {pendingOffScript.reason}
              </p>
            )}
            {pendingOffScript.diverged_beats.length > 0 && (
              <p style={{ color: "var(--text-muted)" }}>
                Unvisited beats: {pendingOffScript.diverged_beats.join(", ")}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingOffScript(null)}
                className="border px-2.5 py-1 text-xs"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-secondary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void runGenerate("override_on_rail")}
                disabled={loading}
                className="border px-2.5 py-1 text-xs font-medium"
                style={{
                  borderColor: "var(--border-strong)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                Override (Stay On-Rail)
              </button>
              <button
                type="button"
                onClick={() => void runGenerate("confirm_tangent")}
                disabled={loading}
                className="px-3 py-1 text-xs font-medium"
                style={PRIMARY_BTN_STYLE}
              >
                Confirm Tangent
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className="text-xs" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="border px-3 py-1.5 text-xs"
            style={{
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium"
            style={{
              ...PRIMARY_BTN_STYLE,
              opacity: loading ? 0.6 : 1,
            }}
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
            {loading ? "Generating..." : "Generate"}
          </button>
        </div>
      </div>
    </div>
  );
}
