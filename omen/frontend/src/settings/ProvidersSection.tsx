import { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import {
  CREDENTIAL_PROVIDERS,
  getCredentials,
  testCredential,
  updateCredential,
} from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { SaveIndicator } from "./SaveIndicator";
import { SettingsSectionShell } from "./SettingsSectionShell";

interface ProviderStatus {
  testing: boolean;
  ok: boolean | null;
  detail: string | null;
}

export function ProvidersSection() {
  const [configured, setConfigured] = useState<Record<string, boolean>>({});
  const [apiBases, setApiBases] = useState<Record<string, string>>({});
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [apiBaseDrafts, setApiBaseDrafts] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedLabels, setSavedLabels] = useState<Record<string, string>>({});
  const [testState, setTestState] = useState<Record<string, ProviderStatus>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingClear, setPendingClear] = useState<{
    id: string;
    label: string;
    supportsApiBase?: boolean;
  } | null>(null);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getCredentials()
      .then((creds) => {
        if (!cancelled) {
          setConfigured(creds.providers);
          setApiBases(creds.api_bases ?? {});
          setApiBaseDrafts(creds.api_bases ?? {});
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load credentials."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const markSaved = useCallback((id: string, label = "Saved") => {
    setSavedLabels((prev) => ({ ...prev, [id]: label }));
  }, []);

  const handleSaveKey = useCallback(
    async (id: string, supportsApiBase?: boolean) => {
      const trimmed = (keyDrafts[id] ?? "").trim();
      if (!trimmed) return;
      setSavingId(id);
      setError(null);
      try {
        const apiBase = supportsApiBase
          ? (apiBaseDrafts[id] ?? "").trim() || undefined
          : undefined;
        const result = await updateCredential(id, trimmed, apiBase);
        setConfigured(result.providers);
        setApiBases(result.api_bases ?? {});
        setApiBaseDrafts(result.api_bases ?? {});
        setKeyDrafts((prev) => ({ ...prev, [id]: "" }));
        markSaved(id);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to save credential."
        );
      } finally {
        setSavingId(null);
      }
    },
    [keyDrafts, apiBaseDrafts, markSaved]
  );

  const handleSaveApiBase = useCallback(
    async (id: string) => {
      const trimmed = (apiBaseDrafts[id] ?? "").trim();
      const current = apiBases[id] ?? "";
      if (trimmed === current) return;
      setSavingId(id);
      setError(null);
      try {
        const result = await updateCredential(id, undefined, trimmed);
        setConfigured(result.providers);
        setApiBases(result.api_bases ?? {});
        setApiBaseDrafts(result.api_bases ?? {});
        markSaved(id);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to save API base URL."
        );
      } finally {
        setSavingId(null);
      }
    },
    [apiBaseDrafts, apiBases, markSaved]
  );

  const handleConfirmClear = useCallback(async () => {
    if (!pendingClear) return;
    setClearing(true);
    setError(null);
    try {
      const { id, supportsApiBase } = pendingClear;
      const result = await updateCredential(
        id,
        "",
        supportsApiBase ? "" : undefined
      );
      setConfigured(result.providers);
      setApiBases(result.api_bases ?? {});
      setApiBaseDrafts(result.api_bases ?? {});
      setKeyDrafts((prev) => ({ ...prev, [id]: "" }));
      setTestState((prev) => ({
        ...prev,
        [id]: { testing: false, ok: null, detail: null },
      }));
      markSaved(id, "Cleared");
      setPendingClear(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to clear credential."
      );
    } finally {
      setClearing(false);
    }
  }, [pendingClear, markSaved]);

  const handleTest = useCallback(async (id: string) => {
    setTestState((prev) => ({
      ...prev,
      [id]: { testing: true, ok: null, detail: null },
    }));
    try {
      const res = await testCredential(id);
      setTestState((prev) => ({
        ...prev,
        [id]: { testing: false, ok: res.ok, detail: res.detail },
      }));
    } catch (err) {
      setTestState((prev) => ({
        ...prev,
        [id]: {
          testing: false,
          ok: false,
          detail: err instanceof Error ? err.message : "Test failed",
        },
      }));
    }
  }, []);

  return (
    <SettingsSectionShell
      headingId="settings-providers-heading"
      title="Providers & Keys"
      description="API keys auto-save when you leave the field or press Enter. Keys are stored locally and never echoed back in full."
      error={error}
      loading={loading}
      loadingLabel="Loading provider status…"
    >
      <div
        className="divide-y border"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
            borderRadius: "var(--radius-md)",
          }}
        >
          {CREDENTIAL_PROVIDERS.map((provider) => {
            const isConfigured = Boolean(configured[provider.id]);
            const isRevealed = Boolean(revealed[provider.id]);
            const status = testState[provider.id] ?? {
              testing: false,
              ok: null,
              detail: null,
            };
            const isSaving = savingId === provider.id;

            return (
              <div
                key={provider.id}
                className="p-4 space-y-3"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KeyRound
                      className="h-4 w-4 shrink-0"
                      strokeWidth={1.5}
                      style={{ color: "var(--text-muted)" }}
                      aria-hidden="true"
                    />
                    <span
                      className="text-sm font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {provider.label}
                    </span>
                    <span
                      className="inline-flex items-center px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider"
                      style={{
                        backgroundColor: isConfigured
                          ? "var(--success-subtle)"
                          : "var(--bg-elevated)",
                        color: isConfigured
                          ? "var(--success)"
                          : "var(--text-muted)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      {isConfigured ? "Configured" : "Not set"}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <SaveIndicator
                      saving={isSaving}
                      savedLabel={savedLabels[provider.id] ?? null}
                    />
                    <button
                      type="button"
                      disabled={!isConfigured || status.testing}
                      onClick={() => void handleTest(provider.id)}
                      aria-label={`Test ${provider.label} connection`}
                      className="inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                      style={{
                        backgroundColor: "transparent",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-secondary)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      {status.testing ? (
                        <RefreshCw
                          className="h-3.5 w-3.5 animate-spin"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      ) : (
                        <Sparkles
                          className="h-3.5 w-3.5"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      )}
                      {status.testing ? "Testing…" : "Test"}
                    </button>
                    {isConfigured && (
                      <button
                        type="button"
                        onClick={() =>
                          setPendingClear({
                            id: provider.id,
                            label: provider.label,
                            supportsApiBase: provider.supportsApiBase,
                          })
                        }
                        aria-label={`Clear ${provider.label} key`}
                        className="inline-flex cursor-pointer items-center gap-1 border px-2.5 py-1 text-xs font-medium transition-colors"
                        style={{
                          backgroundColor: "transparent",
                          borderColor: "var(--border-subtle)",
                          color: "var(--danger)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        <Trash2
                          className="h-3.5 w-3.5"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <p
                  className="text-xs font-mono"
                  style={{ color: "var(--text-muted)" }}
                >
                  {provider.hint}
                </p>

                <div className="space-y-2">
                  <div>
                    <label
                      htmlFor={`provider-key-${provider.id}`}
                      className="sr-only"
                    >
                      {provider.label} API Key
                    </label>
                    <div className="relative">
                      <input
                        id={`provider-key-${provider.id}`}
                        type={isRevealed ? "text" : "password"}
                        value={keyDrafts[provider.id] ?? ""}
                        onChange={(e) =>
                          setKeyDrafts((prev) => ({
                            ...prev,
                            [provider.id]: e.target.value,
                          }))
                        }
                        onBlur={() =>
                          void handleSaveKey(
                            provider.id,
                            provider.supportsApiBase
                          )
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleSaveKey(
                              provider.id,
                              provider.supportsApiBase
                            );
                          }
                        }}
                        placeholder={
                          isConfigured
                            ? "••••  ••••  ••••  •••• (enter new key to replace)"
                            : `Enter ${provider.label} API key…`
                        }
                        autoComplete="off"
                        className="w-full border px-3 py-1.5 pr-9 text-xs font-mono"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-primary)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setRevealed((prev) => ({
                            ...prev,
                            [provider.id]: !prev[provider.id],
                          }))
                        }
                        aria-label={
                          isRevealed
                            ? `Hide ${provider.label} key`
                            : `Show ${provider.label} key`
                        }
                        className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer p-1"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {isRevealed ? (
                          <EyeOff
                            className="h-3.5 w-3.5"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        ) : (
                          <Eye
                            className="h-3.5 w-3.5"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </div>
                  </div>

                  {provider.supportsApiBase && (
                    <div>
                      <label
                        htmlFor={`provider-base-${provider.id}`}
                        className="block text-[11px] font-medium mb-1"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {provider.label} API Base URL
                      </label>
                      <input
                        id={`provider-base-${provider.id}`}
                        type="url"
                        value={apiBaseDrafts[provider.id] ?? ""}
                        onChange={(e) =>
                          setApiBaseDrafts((prev) => ({
                            ...prev,
                            [provider.id]: e.target.value,
                          }))
                        }
                        onBlur={() => void handleSaveApiBase(provider.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleSaveApiBase(provider.id);
                          }
                        }}
                        placeholder="https://api.example.com/v1"
                        className="w-full border px-3 py-1.5 text-xs font-mono"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-primary)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      />
                    </div>
                  )}
                </div>

                {status.ok !== null && (
                  <p
                    className="text-xs"
                    style={{
                      color: status.ok ? "var(--success)" : "var(--danger)",
                    }}
                  >
                    {status.ok
                      ? "Connection OK."
                      : `Test failed: ${status.detail ?? ""}`}
                  </p>
                )}
              </div>
            );
          })}
        </div>

      {pendingClear && (
        <ConfirmDialog
          title={`Clear ${pendingClear.label} key?`}
          message={`This will remove the stored API key${pendingClear.supportsApiBase ? " and custom API base URL" : ""} for ${pendingClear.label}. You can enter a new key at any time.`}
          confirmLabel="Clear key"
          destructive
          busy={clearing}
          onConfirm={() => void handleConfirmClear()}
          onCancel={() => setPendingClear(null)}
        />
      )}
    </SettingsSectionShell>
  );
}
