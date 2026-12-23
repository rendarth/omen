import { useCallback, useState } from "react";
import { ChevronDown, ChevronRight, Eye, EyeOff, Puzzle, RotateCcw } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { SaveIndicator } from "./SaveIndicator";
import {
  BUILTIN_PLUGIN_MANIFESTS,
  defaultPluginState,
  loadPluginStore,
  savePluginStore,
  type PluginManifest,
  type PluginStoreState,
} from "./pluginManifests";

export function PluginsSection() {
  const [store, setStore] = useState<PluginStoreState>(() => loadPluginStore());
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [revealedSecrets, setRevealedSecrets] = useState<
    Record<string, boolean>
  >({});
  const [savedLabels, setSavedLabels] = useState<Record<string, string>>({});
  const [pendingReset, setPendingReset] = useState<PluginManifest | null>(null);

  const persistStore = useCallback(
    (pluginId: string, next: PluginStoreState, label = "Saved") => {
      setStore(next);
      savePluginStore(next);
      setSavedLabels((prev) => ({ ...prev, [pluginId]: label }));
    },
    []
  );

  const toggleEnabled = useCallback(
    (pluginId: string) => {
      const current = store[pluginId];
      if (!current) return;
      const next: PluginStoreState = {
        ...store,
        [pluginId]: {
          ...current,
          enabled: !current.enabled,
        },
      };
      persistStore(pluginId, next);
    },
    [store, persistStore]
  );

  const updateFieldImmediate = useCallback(
    (pluginId: string, fieldKey: string, value: string | boolean) => {
      const current = store[pluginId];
      if (!current) return;
      const next: PluginStoreState = {
        ...store,
        [pluginId]: {
          ...current,
          values: {
            ...current.values,
            [fieldKey]: value,
          },
        },
      };
      persistStore(pluginId, next);
    },
    [store, persistStore]
  );

  const commitTextField = useCallback(
    (pluginId: string, fieldKey: string) => {
      const draftKey = `${pluginId}:${fieldKey}`;
      if (!(draftKey in drafts)) return;
      const trimmed = drafts[draftKey].trim();
      const currentVal = String(store[pluginId]?.values[fieldKey] ?? "");
      if (trimmed === currentVal) return;
      updateFieldImmediate(pluginId, fieldKey, trimmed);
    },
    [drafts, store, updateFieldImmediate]
  );

  const handleConfirmReset = useCallback(() => {
    if (!pendingReset) return;
    const next: PluginStoreState = {
      ...store,
      [pendingReset.id]: defaultPluginState(pendingReset),
    };
    setDrafts((prev) => {
      const cleaned = { ...prev };
      for (const field of pendingReset.fields) {
        delete cleaned[`${pendingReset.id}:${field.key}`];
      }
      return cleaned;
    });
    persistStore(pendingReset.id, next, "Reset");
    setPendingReset(null);
  }, [pendingReset, store, persistStore]);

  return (
    <section aria-labelledby="settings-plugins-heading" className="space-y-4">
      <div
        className="border-b pb-3"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <h2
          id="settings-plugins-heading"
          className="text-xl font-medium"
          style={{
            color: "var(--text-primary)",
            fontFamily: "var(--font-display)",
          }}
        >
          Plugins
        </h2>
        <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
          Enable or disable plugins globally and expand any manifest inline to
          configure secrets and options without nested modals.
        </p>
      </div>

      <div
        className="divide-y border"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
          borderRadius: "var(--radius-md)",
        }}
      >
        {BUILTIN_PLUGIN_MANIFESTS.map((manifest) => {
          const state = store[manifest.id] ?? defaultPluginState(manifest);
          const expanded = Boolean(expandedIds[manifest.id]);

          return (
            <div
              key={manifest.id}
              className="p-4 space-y-3"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Puzzle
                      className="h-4 w-4 shrink-0"
                      strokeWidth={1.5}
                      style={{ color: "var(--text-muted)" }}
                      aria-hidden="true"
                    />
                    <span
                      className="text-sm font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {manifest.name}
                    </span>
                    <span
                      className="px-1.5 py-0.5 text-[10px] font-mono"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--text-muted)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      v{manifest.version}
                    </span>
                    <span
                      className="px-1.5 py-0.5 text-[10px] uppercase tracking-wider"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--text-secondary)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      {manifest.category}
                    </span>
                  </div>
                  <p
                    className="text-xs"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {manifest.description}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <SaveIndicator savedLabel={savedLabels[manifest.id] ?? null} />
                  <button
                    type="button"
                    role="switch"
                    aria-checked={state.enabled}
                    aria-label={`Enable ${manifest.name}`}
                    onClick={() => toggleEnabled(manifest.id)}
                    className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors"
                    style={{
                      backgroundColor: state.enabled
                        ? "var(--accent-primary)"
                        : "var(--border-strong)",
                    }}
                  >
                    <span
                      className="inline-block h-3.5 w-3.5 transform rounded-full transition-transform"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        transform: state.enabled
                          ? "translateX(18px)"
                          : "translateX(3px)",
                      }}
                    />
                  </button>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() =>
                      setExpandedIds((prev) => ({
                        ...prev,
                        [manifest.id]: !prev[manifest.id],
                      }))
                    }
                    className="inline-flex cursor-pointer items-center gap-1 border px-2.5 py-1 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: "transparent",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    {expanded ? (
                      <ChevronDown
                        className="h-3.5 w-3.5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        className="h-3.5 w-3.5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    )}
                    Configure
                  </button>
                </div>
              </div>

              {expanded && (
                <div
                  className="border-t pt-3 space-y-3"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[11px] font-medium uppercase tracking-wider"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Manifest Configuration ({manifest.id})
                    </span>
                    <button
                      type="button"
                      onClick={() => setPendingReset(manifest)}
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium"
                      style={{ color: "var(--danger)" }}
                    >
                      <RotateCcw
                        className="h-3 w-3"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      Reset defaults
                    </button>
                  </div>

                  {manifest.fields.map((field) => {
                    const draftKey = `${manifest.id}:${field.key}`;
                    const fieldId = `plugin-${manifest.id}-${field.key}`;
                    const currentVal = state.values[field.key];

                    if (field.kind === "toggle") {
                      const checked = Boolean(currentVal);
                      return (
                        <div
                          key={field.key}
                          className="flex items-center justify-between gap-3 py-1"
                        >
                          <div>
                            <label
                              htmlFor={fieldId}
                              className="text-xs font-medium"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {field.label}
                            </label>
                            <p
                              className="text-[11px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {field.description}
                            </p>
                          </div>
                          <button
                            id={fieldId}
                            type="button"
                            role="switch"
                            aria-checked={checked}
                            onClick={() =>
                              updateFieldImmediate(
                                manifest.id,
                                field.key,
                                !checked
                              )
                            }
                            className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors"
                            style={{
                              backgroundColor: checked
                                ? "var(--accent-primary)"
                                : "var(--border-strong)",
                            }}
                          >
                            <span
                              className="inline-block h-3.5 w-3.5 transform rounded-full transition-transform"
                              style={{
                                backgroundColor: "var(--bg-surface)",
                                transform: checked
                                  ? "translateX(18px)"
                                  : "translateX(3px)",
                              }}
                            />
                          </button>
                        </div>
                      );
                    }

                    if (field.kind === "select") {
                      return (
                        <div key={field.key} className="space-y-1">
                          <label
                            htmlFor={fieldId}
                            className="block text-xs font-medium"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {field.label}
                          </label>
                          <p
                            className="text-[11px]"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {field.description}
                          </p>
                          <select
                            id={fieldId}
                            value={String(currentVal ?? "")}
                            onChange={(e) =>
                              updateFieldImmediate(
                                manifest.id,
                                field.key,
                                e.target.value
                              )
                            }
                            className="w-full border px-3 py-1.5 text-xs"
                            style={{
                              backgroundColor: "var(--bg-elevated)",
                              borderColor: "var(--border-subtle)",
                              color: "var(--text-primary)",
                              borderRadius: "var(--radius-sm)",
                            }}
                          >
                            {field.options?.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    }

                    const isSecret = field.kind === "secret";
                    const isRevealed = Boolean(revealedSecrets[draftKey]);
                    const inputVal =
                      draftKey in drafts
                        ? drafts[draftKey]
                        : String(currentVal ?? "");

                    return (
                      <div key={field.key} className="space-y-1">
                        <label
                          htmlFor={fieldId}
                          className="block text-xs font-medium"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {field.label}
                        </label>
                        <p
                          className="text-[11px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {field.description}
                          {field.kind === "secret"
                            ? " In-memory only — not persisted to browser storage."
                            : ""}
                        </p>
                        <div className="relative">
                          <input
                            id={fieldId}
                            type={
                              isSecret && !isRevealed ? "password" : "text"
                            }
                            value={inputVal}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [draftKey]: e.target.value,
                              }))
                            }
                            onBlur={() =>
                              commitTextField(manifest.id, field.key)
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                commitTextField(manifest.id, field.key);
                              }
                            }}
                            placeholder={field.placeholder}
                            autoComplete="off"
                            className="w-full border px-3 py-1.5 pr-9 text-xs font-mono"
                            style={{
                              backgroundColor: "var(--bg-elevated)",
                              borderColor: "var(--border-subtle)",
                              color: "var(--text-primary)",
                              borderRadius: "var(--radius-sm)",
                            }}
                          />
                          {isSecret && (
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedSecrets((prev) => ({
                                  ...prev,
                                  [draftKey]: !prev[draftKey],
                                }))
                              }
                              aria-label={
                                isRevealed
                                  ? `Hide ${field.label}`
                                  : `Show ${field.label}`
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
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {pendingReset && (
        <ConfirmDialog
          title={`Reset ${pendingReset.name} to defaults?`}
          message={`This clears all stored secrets and custom manifest settings for ${pendingReset.name}.`}
          confirmLabel="Reset"
          destructive
          onConfirm={handleConfirmReset}
          onCancel={() => setPendingReset(null)}
        />
      )}
    </section>
  );
}
