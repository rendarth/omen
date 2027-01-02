import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { RefreshCw, Trash2, Sparkles, Download } from "lucide-react";
import {
  assignOllamaTier,
  deleteOllamaModel,
  getOllamaStatus,
  listOllamaModels,
  listOllamaPulls,
  pullOllamaModel,
} from "./api";
import type { OllamaModel, OllamaPullProgress } from "./api";
import { PRIMARY_BTN_STYLE } from "./entities/ui";
import { useTerms } from "./terminology";

export const DEFAULT_RP_MODEL = "HammerAI/rocinante-v1.1:latest";
const RECOMMENDED_RP_MODELS = [DEFAULT_RP_MODEL, "qwen2.5:14b", "llama3.1:8b"];

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(0)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${bytes} B`;
}

export function OllamaModelManager() {
  const terms = useTerms();
  const TIERS: Array<{ id: string; label: string }> = [
    { id: "npc_dialogue", label: `${terms.npc} Dialogue` },
    { id: "synthesis", label: `${terms.session} Synthesis` },
    { id: "embeddings", label: "Embeddings" },
  ];

  const [status, setStatus] = useState<{
    available: boolean;
    base_url: string;
  } | null>(null);
  const [models, setModels] = useState<OllamaModel[]>([]);
  const [loading, setLoading] = useState(false);
  const [pulling, setPulling] = useState<string | null>(null);
  const [pullProgress, setPullProgress] = useState<OllamaPullProgress | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newModel, setNewModel] = useState("");

  const inputRef = useRef<HTMLInputElement>(null);
  const pullAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      pullAbortRef.current?.abort();
    };
  }, []);

  const refresh = useCallback(async () => {
    try {
      const modelsList = await listOllamaModels();
      setModels(modelsList);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load Ollama models."
      );
    }
  }, []);

  const handlePull = useCallback(
    async (model: string, initialProgress?: OllamaPullProgress) => {
      pullAbortRef.current?.abort();
      const controller = new AbortController();
      pullAbortRef.current = controller;

      setPulling(model);
      setPullProgress(initialProgress ?? { status: "Starting pull…" });
      setError(null);
      try {
        await pullOllamaModel(
          model,
          (progress) => {
            if (!controller.signal.aborted) {
              setPullProgress(progress);
            }
          },
          controller.signal
        );
        if (!controller.signal.aborted) {
          setNewModel("");
          await refresh();
        }
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        setError(
          err instanceof Error ? err.message : `Failed to pull ${model}.`
        );
      } finally {
        if (pullAbortRef.current === controller) {
          pullAbortRef.current = null;
        }
        if (!controller.signal.aborted) {
          setPulling(null);
          setPullProgress(null);
        }
      }
    },
    [refresh]
  );

  useEffect(() => {
    let cancelled = false;
    void getOllamaStatus()
      .then((s) => {
        if (!cancelled) {
          setStatus(s);
          if (s.available) {
            void refresh();
            void listOllamaPulls()
              .then((pulls) => {
                if (cancelled) return;
                const active = pulls.find((p) => p.model);
                if (active?.model) {
                  void handlePull(active.model, active);
                }
              })
              .catch(() => {
                // Non-fatal: active pulls endpoint may be unavailable during startup
              });
          }
        }
      })
      .catch(() => {
        if (!cancelled) setStatus({ available: false, base_url: "" });
      });
    return () => {
      cancelled = true;
    };
  }, [refresh, handlePull]);

  const handleDelete = useCallback(async (model: string) => {
    setDeleting(model);
    setError(null);
    try {
      await deleteOllamaModel(model);
      await refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to delete ${model}.`
      );
    } finally {
      setDeleting(null as string | null);
    }
  }, [refresh]);

  const handleAssign = useCallback(
    async (tier: string, model: string) => {
      setLoading(true);
      setError(null);
      try {
        await assignOllamaTier(tier, model);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : `Failed to assign ${model} to ${tier}.`
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const isInstalled = useMemo(
    () => new Set(models.map((m) => m.name)),
    [models]
  );

  return (
    <section className="space-y-6" style={{ color: "var(--text-primary)" }}>
      <div
        className="border-b pb-4"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div
          className="text-xs uppercase tracking-[0.14em]"
          style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
        >
          Ollama Model Manager
        </div>
        <h1
          className="mt-1 text-3xl font-medium"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Local Models
        </h1>
        <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
          Pull, delete, and assign curated RP models running in Ollama to
          Omen&rsquo;s inference tiers.
        </p>
      </div>

      {status === null ? (
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Checking Ollama…
        </p>
      ) : !status.available ? (
        <div
          className="border px-4 py-3 text-xs"
          style={{
            borderColor: "var(--danger)",
            backgroundColor: "var(--danger-subtle)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          Ollama is not reachable at{" "}
          <span className="font-mono">{status.base_url || "http://localhost:11434"}</span>.
          Start Ollama (e.g. via Docker Compose) to manage models.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                value={newModel}
                onChange={(e) => setNewModel(e.target.value)}
                placeholder="e.g. HammerAI/rocinante-v1.1:latest"
                className="flex-1 border px-3 py-2 text-sm outline-none font-mono"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              />
              <button
                type="button"
                onClick={() => void handlePull(newModel.trim())}
                disabled={pulling !== null || !newModel.trim()}
                className="px-4 py-1.5 text-xs font-medium disabled:opacity-50"
                style={{
                  ...PRIMARY_BTN_STYLE,
                  opacity: pulling !== null || !newModel.trim() ? 0.5 : 1,
                }}
              >
                {pulling ? (
                  <Download className="h-3.5 w-3.5 mr-1.5" strokeWidth={1.5} />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 mr-1.5" strokeWidth={1.5} />
                )}
                {pulling ? `Pulling ${pulling}…` : "Pull model"}
              </button>
            </div>
            <button
              type="button"
              onClick={refresh}
              className="border px-3 py-1.5 text-xs"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" strokeWidth={1.5} />
              Refresh
            </button>
          </div>

          {pulling && pullProgress && (
            <div
              className="border px-4 py-3 text-xs space-y-2"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-surface)",
                borderRadius: "var(--radius-sm)",
              }}
              aria-live="polite"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono" style={{ color: "var(--text-primary)" }}>
                  {pulling}: {pullProgress.status || "Pulling…"}
                </span>
                <span className="font-mono" style={{ color: "var(--text-secondary)" }}>
                  {pullProgress.percent !== undefined ? `${pullProgress.percent}%` : ""}
                  {pullProgress.completed !== undefined &&
                  pullProgress.total !== undefined &&
                  pullProgress.total > 0
                    ? ` (${formatBytes(pullProgress.completed)} / ${formatBytes(pullProgress.total)})`
                    : ""}
                </span>
              </div>
              {pullProgress.percent !== undefined && (
                <div
                  role="progressbar"
                  aria-label={`Pulling ${pulling}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pullProgress.percent}
                  className="h-1.5 w-full overflow-hidden"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  <div
                    className="h-full transition-all duration-150"
                    style={{
                      width: `${pullProgress.percent}%`,
                      backgroundColor: "var(--accent-primary)",
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {error && (
            <div
              className="mt-3 border px-3 py-2 text-xs"
              style={{
                borderColor: "var(--danger)",
                color: "var(--danger)",
                backgroundColor: "var(--danger-subtle)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {error}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {models.length === 0 ? (
              <p className="text-xs text-center col-span-full" style={{ color: "var(--text-muted)" }}>
                No models installed yet. Pull one from the recommended list
                above.
              </p>
            ) : (
              models.map((model) => {
                const installed = isInstalled.has(model.name);
                const recommended = RECOMMENDED_RP_MODELS.includes(model.name);
                return (
                  <article
                    key={model.name}
                    className="border p-4"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-subtle)",
                      borderRadius: "var(--radius-md)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <Download
                          className="h-4 w-4 shrink-0"
                          strokeWidth={1.5}
                          style={{ color: recommended ? "var(--accent-primary)" : "var(--text-muted)" }}
                          aria-hidden="true"
                        />
                        <span
                          className="font-mono text-sm"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {model.name}
                        </span>
                        {recommended && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider"
                            style={{
                              backgroundColor: "rgba(201, 138, 58, 0.10)",
                              color: "var(--accent-primary)",
                              borderColor: "rgba(201, 138, 58, 0.30)",
                              borderRadius: "var(--radius-sm)",
                            }}
                          >
                            Recommended RP
                          </span>
                        )}
                      </div>
                      {installed && model.size !== null && (
                        <span
                          className="font-mono text-[10px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {(model.size / 1024 / 1024 / 1024).toFixed(1)} GB
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      {installed ? (
                        <button
                          type="button"
                          onClick={() => void handleDelete(model.name)}
                          disabled={deleting === model.name}
                          className="border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                          style={{
                            borderColor: "var(--danger)",
                            color: "var(--danger)",
                            borderRadius: "var(--radius-sm)",
                            opacity: deleting === model.name ? 0.5 : 1,
                          }}
                        >
                          {deleting === model.name ? (
                            <Trash2 className="h-3.5 w-3.5 mr-1.5" strokeWidth={1.5} />
                          ) : null}
                          Delete
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handlePull(model.name)}
                          disabled={pulling !== null}
                          className="border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                          style={{
                            borderColor: "var(--border-subtle)",
                            backgroundColor: "var(--bg-elevated)",
                            color: "var(--text-primary)",
                            borderRadius: "var(--radius-sm)",
                            opacity: pulling !== null ? 0.5 : 1,
                          }}
                        >
                          Pull
                        </button>
                      )}
                    </div>

                    {installed && (
                      <div className="mt-4 border-t pt-3 space-y-2">
                        <p className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                          Assign to tier
                        </p>
                        <div className="flex gap-2">
                          {TIERS.map((tier) => (
                            <button
                              key={tier.id}
                              type="button"
                              onClick={() => void handleAssign(tier.id, model.name)}
                              disabled={loading}
                              className="border px-2.5 py-1 text-xs font-medium disabled:opacity-50"
                              style={{
                                borderColor: "var(--border-subtle)",
                                backgroundColor: "var(--bg-elevated)",
                                color: "var(--text-primary)",
                                borderRadius: "var(--radius-sm)",
                                opacity: loading ? 0.5 : 1,
                              }}
                            >
                              {tier.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>

          <div className="mt-4 border p-4">
            <p className="text-xs font-medium mb-2" style={{ color: "var(--text-secondary)" }}>
              Curated RP models
            </p>
            <p className="text-xs mb-3" style={{ color: "var(--text-muted)" }}>
              Recommended starting points for tabletop RPG roleplay:
            </p>
            <div className="flex flex-wrap gap-2">
              {RECOMMENDED_RP_MODELS.map((model) => (
                <button
                  key={model}
                  type="button"
                  onClick={() => {
                    inputRef.current?.focus();
                    setNewModel(model);
                  }}
                  className="border px-3 py-1.5 text-xs font-medium"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--text-primary)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  {model}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
