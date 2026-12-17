import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Eye, EyeOff, RefreshCw, Save, ShieldAlert, Sparkles } from "lucide-react";
import {
  CREDENTIAL_PROVIDERS,
  getCredentials,
  testCredential,
  updateCredential,
} from "./api";
import { PRIMARY_BTN_STYLE } from "./entities/ui";
import { LLMSettingsSection } from "./LLMSettingsSection";

interface ProviderCardProps {
  label: string;
  hint: string;
  configured: boolean;
  supportsApiBase?: boolean;
  apiBase?: string;
  apiBaseDraft: string;
  onApiBaseDraftChange: (value: string) => void;
  testing: boolean;
  testOk: boolean | null;
  testDetail: string | null;
  onToggleEdit: () => void;
  onSave: () => void;
  onClear: () => void;
  onTest: () => void;
  editing: boolean;
  draft: string;
  onDraftChange: (value: string) => void;
}

function ProviderCard({
  label,
  hint,
  configured,
  supportsApiBase,
  apiBase,
  apiBaseDraft,
  onApiBaseDraftChange,
  testing,
  testOk,
  testDetail,
  onToggleEdit,
  onSave,
  onClear,
  onTest,
  editing,
  draft,
  onDraftChange,
}: ProviderCardProps) {
  const [showKey, setShowKey] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const masked = useMemo(() => {
    if (!configured) return "";
    const visible = draft || "";
    if (!visible) return "••••  ••••  ••••  ••••";
    return visible.length > 4
      ? `••••  ••••  ••••  ${visible.slice(-4)}`
      : "••••  ••••  ••••  ••••";
  }, [draft, configured]);

  return (
    <article
      className="border p-4"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        borderRadius: "var(--radius-md)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <ShieldAlert
            className="h-4 w-4 shrink-0"
            strokeWidth={1.5}
            style={{ color: "var(--text-muted)" }}
            aria-hidden="true"
          />
          <span
            className="font-semibold"
            style={{ color: "var(--text-primary)", fontFamily: "var(--font-body)" }}
          >
            {label}
          </span>
        </div>
        {configured ? (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider"
            style={{
              backgroundColor: "var(--success-subtle)",
              color: "var(--success)",
              borderColor: "var(--success)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            Configured
          </span>
        ) : (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider"
            style={{
              backgroundColor: "var(--danger-subtle)",
              color: "var(--danger)",
              borderColor: "var(--danger)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            Not set
          </span>
        )}
      </div>

      <p className="mb-3 text-xs font-mono" style={{ color: "var(--text-muted)" }}>
        {hint}
      </p>

      {editing ? (
        <div className="space-y-3">
          <div className="flex items-end gap-2">
            <input
              ref={inputRef}
              type={showKey ? "text" : "password"}
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              placeholder="API key"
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
              onClick={() => setShowKey((prev) => !prev)}
              className="inline-flex items-center gap-1 border px-2.5 py-2 text-xs outline-none"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {showKey ? <EyeOff size={14} strokeWidth={1.5} /> : <Eye size={14} strokeWidth={1.5} />}
            </button>
          </div>
          {supportsApiBase && (
            <input
              type="url"
              value={apiBaseDraft}
              onChange={(e) => onApiBaseDraftChange(e.target.value)}
              placeholder="https://api.example.com/v1"
              aria-label="API Base URL"
              className="w-full border px-3 py-2 text-sm outline-none font-mono"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            />
          )}
          <div className="flex items-center gap-2">
            {Boolean(draft.trim()) ||
            Boolean(
              supportsApiBase &&
                configured &&
                apiBaseDraft.trim() !== (apiBase ?? "").trim()
            ) ? (
              <>
                <button
                  type="button"
                  onClick={onSave}
                  className="px-4 py-1.5 text-xs font-medium"
                  style={{
                    ...PRIMARY_BTN_STYLE,
                  }}
                >
                  <Save className="h-3.5 w-3.5 mr-1.5" strokeWidth={1.5} />
                  Save key
                </button>
                {configured && (
                  <button
                    type="button"
                    onClick={onClear}
                    className="border px-3 py-1.5 text-xs"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    Clear key
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={onClear}
                className="px-4 py-1.5 text-xs font-medium"
                style={{
                  ...PRIMARY_BTN_STYLE,
                }}
              >
                <Save className="h-3.5 w-3.5 mr-1.5" strokeWidth={1.5} />
                Clear key
              </button>
            )}
            <button
              type="button"
              onClick={onToggleEdit}
              className="border px-3 py-1.5 text-xs"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {supportsApiBase && apiBase && (
            <p className="font-mono text-xs truncate" style={{ color: "var(--text-secondary)" }}>
              {apiBase}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs text-right" style={{ color: "var(--text-muted)" }}>
              {masked || "—"}
            </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTest}
              disabled={testing || !configured}
              className="inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
                opacity: (testing || !configured) ? 0.5 : 1,
              }}
            >
              {testing ? (
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              ) : (
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
              )}
              {testing ? "Testing..." : "Test Connection"}
            </button>
            <button
              type="button"
              onClick={onToggleEdit}
              className="border px-3 py-1.5 text-xs"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {configured ? "Edit key" : "Add key"}
            </button>
          </div>
          </div>
        </div>
      )}

      {testOk !== null && !editing && (
        <p
          className="mt-3 text-xs"
          style={{
            color: testOk ? "var(--success)" : "var(--danger)",
          }}
        >
          {testOk ? "Connection OK." : `Test failed: ${testDetail ?? ""}`}
        </p>
      )}
    </article>
  );
}

export function SettingsPanel() {
  const [configured, setConfigured] = useState<Record<string, boolean>>({});
  const [apiBases, setApiBases] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [apiBaseDrafts, setApiBaseDrafts] = useState<Record<string, string>>({});
  const [testState, setTestState] = useState<Record<
    string,
    { testing: boolean; ok: boolean | null; detail: string | null }
  >>({});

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
            err instanceof Error ? err.message : "Failed to load credentials"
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

  const providers = useMemo(
    () =>
      CREDENTIAL_PROVIDERS.map((p) => ({
        ...p,
        configured: configured[p.id] ?? false,
      })),
    [configured]
  );

  const handleSave = useCallback(
    async (id: string, supportsApiBase?: boolean) => {
      const draft = (drafts[id] || "").trim();
      const apiBaseDraft = (apiBaseDrafts[id] || "").trim();
      const keyArg =
        draft ? draft : supportsApiBase && configured[id] ? undefined : null;
      try {
        const updated = supportsApiBase
          ? await updateCredential(id, keyArg, apiBaseDraft || null)
          : await updateCredential(id, keyArg);
        setConfigured(updated.providers);
        if (updated.api_bases) {
          setApiBases(updated.api_bases);
          setApiBaseDrafts(updated.api_bases);
        }
        setDrafts((prev) => ({ ...prev, [id]: "" }));
        setEditingId(null);
        setTestState((prev) => ({ ...prev, [id]: { testing: false, ok: null, detail: null } }));
      } catch (err) {
        setError(
          err instanceof Error ? err.message : `Failed to save ${id} key.`
        );
      }
    },
    [drafts, apiBaseDrafts, configured]
  );

  const handleClear = useCallback(
    async (id: string, supportsApiBase?: boolean) => {
      try {
        const updated = supportsApiBase
          ? await updateCredential(id, null, null)
          : await updateCredential(id, null);
        setConfigured(updated.providers);
        if (updated.api_bases) {
          setApiBases(updated.api_bases);
          setApiBaseDrafts(updated.api_bases);
        } else if (supportsApiBase) {
          setApiBases((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
          setApiBaseDrafts((prev) => ({ ...prev, [id]: "" }));
        }
        setDrafts((prev) => ({ ...prev, [id]: "" }));
        setEditingId(null);
        setTestState((prev) => ({ ...prev, [id]: { testing: false, ok: null, detail: null } }));
      } catch (err) {
        setError(
          err instanceof Error ? err.message : `Failed to clear ${id} key.`
        );
      }
    },
    []
  );

  const handleTest = useCallback(async (id: string) => {
    setTestState((prev) => ({
      ...prev,
      [id]: { testing: true, ok: null, detail: null },
    }));
    try {
      const result = await testCredential(id);
      setTestState((prev) => ({
        ...prev,
        [id]: {
          testing: false,
          ok: result.ok,
          detail: result.detail ?? null,
        },
      }));
    } catch (err) {
      setTestState((prev) => ({
        ...prev,
        [id]: {
          testing: false,
          ok: false,
          detail: err instanceof Error ? err.message : "Test failed.",
        },
      }));
    }
  }, []);

  return (
    <div
      className="space-y-8"
      style={{ color: "var(--text-primary)" }}
    >
      <div
        className="border-b pb-4"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div
          className="text-xs uppercase tracking-[0.14em]"
          style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
        >
          Workspace Configuration
        </div>
        <h1
          className="mt-1 text-3xl font-medium"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Settings
        </h1>
        <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
          Configure provider API keys, LLM defaults, local Ollama connectivity,
          and voice synthesis. Saved settings take precedence over environment
          variables.
        </p>
      </div>

      {/* Section 1: API Keys */}
      <section aria-labelledby="settings-api-keys-heading" className="space-y-4">
        <div
          className="border-b pb-2"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <h2
            id="settings-api-keys-heading"
            className="text-xl font-medium"
            style={{ fontFamily: "var(--font-display)" }}
          >
            API Keys
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
            Store API keys for LLM and cloud TTS providers. Keys are encrypted at
            rest next to your workspace and are never returned in plaintext.
            Environment variables remain the fallback.
          </p>
        </div>

        {loading ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Loading credentials…
          </p>
        ) : error ? (
          <div
            className="border px-4 py-3 text-xs"
            style={{
              borderColor: "var(--danger)",
              backgroundColor: "var(--danger-subtle)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            {error}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {providers.map((provider) => {
              const state = testState[provider.id] ?? {
                testing: false,
                ok: null,
                detail: null,
              };
              const editing = editingId === provider.id;
              return (
                <ProviderCard
                  key={provider.id}
                  label={provider.label}
                  hint={provider.hint}
                  configured={provider.configured}
                  supportsApiBase={provider.supportsApiBase}
                  apiBase={apiBases[provider.id]}
                  apiBaseDraft={apiBaseDrafts[provider.id] ?? apiBases[provider.id] ?? ""}
                  onApiBaseDraftChange={(value) =>
                    setApiBaseDrafts((prev) => ({ ...prev, [provider.id]: value }))
                  }
                  testing={state.testing}
                  testOk={state.ok}
                  testDetail={state.detail}
                  onToggleEdit={() =>
                    setEditingId((prev) => (prev === provider.id ? null : provider.id))
                  }
                  onSave={() => void handleSave(provider.id, provider.supportsApiBase)}
                  onClear={() => void handleClear(provider.id, provider.supportsApiBase)}
                  onTest={() => void handleTest(provider.id)}
                  editing={editing}
                  draft={drafts[provider.id] ?? ""}
                  onDraftChange={(value) =>
                    setDrafts((prev) => ({ ...prev, [provider.id]: value }))
                  }
                />
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: LLM & Models */}
      <LLMSettingsSection />

      {/* Section 3: Ollama & Local */}
      <section aria-labelledby="settings-ollama-local-heading" className="space-y-4">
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
      </section>

      {/* Section 4: TTS */}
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
      </section>
    </div>
  );
}
