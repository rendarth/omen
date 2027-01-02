import { useCallback, useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import {
  getOllamaStatus,
  listOllamaModels,
  pullOllamaModel,
  type OllamaPullProgress,
} from "../api";
import { PRIMARY_BTN_STYLE, SECONDARY_BTN_STYLE } from "../entities/ui";
import { DEFAULT_RP_MODEL } from "../OllamaModelManager";

export const OLLAMA_PROMPT_DISMISSED_KEY = "omen:ollama-prompt-dismissed";

interface OllamaInstallPromptProps {
  enabled: boolean;
  onOpenOllama: () => void;
}

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(OLLAMA_PROMPT_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeDismissed(): void {
  try {
    window.localStorage.setItem(OLLAMA_PROMPT_DISMISSED_KEY, "1");
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function OllamaInstallPrompt({
  enabled,
  onOpenOllama,
}: OllamaInstallPromptProps) {
  const [dismissed, setDismissed] = useState<boolean>(readDismissed);
  const [visible, setVisible] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [progress, setProgress] = useState<OllamaPullProgress | null>(null);
  const [installed, setInstalled] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || dismissed) {
      return;
    }

    let cancelled = false;
    void getOllamaStatus()
      .then(async (status) => {
        if (cancelled || !status.available) return;
        const models = await listOllamaModels();
        if (cancelled) return;
        const hasRocinante = models.some((m) =>
          m.name.toLowerCase().startsWith(DEFAULT_RP_MODEL.toLowerCase())
        );
        if (!hasRocinante) {
          setVisible(true);
        }
      })
      .catch(() => {
        // Ollama is optional; stay hidden if unreachable or errored.
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, dismissed]);

  const handleDismiss = useCallback(() => {
    writeDismissed();
    setDismissed(true);
    setVisible(false);
  }, []);

  const handleInstall = useCallback(async () => {
    setPulling(true);
    setError(null);
    setProgress({ status: "Starting pull…" });
    try {
      await pullOllamaModel(DEFAULT_RP_MODEL, (ev) => {
        setProgress(ev);
      });
      setInstalled(true);
      writeDismissed();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Failed to install ${DEFAULT_RP_MODEL}.`
      );
    } finally {
      setPulling(false);
    }
  }, []);

  if (!enabled || dismissed || !visible) return null;

  const pct =
    progress?.total && progress.completed !== undefined
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : null;

  return (
    <aside
      aria-label="Local Ollama model setup"
      className="mb-6 border px-4 py-3 text-sm"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
        color: "var(--text-primary)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium" style={{ color: "var(--text-primary)" }}>
            {installed
              ? `${DEFAULT_RP_MODEL} is ready in Ollama.`
              : `Ollama detected — install ${DEFAULT_RP_MODEL} for local RP?`}
          </p>
          <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
            {installed
              ? "You can assign it to your model tiers in Local Models."
              : "Pull the recommended local roleplay model now, or skip and configure models later."}
          </p>
          {pulling && (
            <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>
              {progress?.status ?? "Downloading…"}
              {pct !== null ? ` (${pct}%)` : ""}
            </p>
          )}
          {error && (
            <p className="mt-2 text-xs" style={{ color: "var(--danger)" }}>
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!installed && (
            <button
              type="button"
              onClick={() => void handleInstall()}
              disabled={pulling}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium disabled:opacity-60"
              style={PRIMARY_BTN_STYLE}
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              {pulling ? "Installing…" : `Install ${DEFAULT_RP_MODEL}`}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenOllama}
            className="border px-3 py-1.5 text-xs font-medium"
            style={SECONDARY_BTN_STYLE}
          >
            Local Models
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            disabled={pulling}
            aria-label="Dismiss Ollama install prompt"
            className="p-1 disabled:opacity-50"
            style={{ color: "var(--text-muted)" }}
          >
            <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  );
}
