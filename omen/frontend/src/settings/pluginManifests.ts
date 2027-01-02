export type PluginFieldKind = "secret" | "text" | "toggle" | "select";

export interface PluginManifestField {
  key: string;
  label: string;
  description: string;
  kind: PluginFieldKind;
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
  defaultValue: string | boolean;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  category: string;
  defaultEnabled: boolean;
  fields: PluginManifestField[];
}

export interface PluginConfigState {
  enabled: boolean;
  values: Record<string, string | boolean>;
}

export type PluginStoreState = Record<string, PluginConfigState>;

const STORAGE_KEY = "omen.settings.plugins.v1";

export const BUILTIN_PLUGIN_MANIFESTS: PluginManifest[] = [
  {
    id: "vtt-bridge",
    name: "VTT Bridge",
    version: "0.2.0",
    description:
      "Sync initiative rolls, scene handouts, and spoiler-safe whispers with a connected virtual tabletop.",
    category: "Tabletop",
    defaultEnabled: false,
    fields: [
      {
        key: "webhook_secret",
        label: "Bridge Secret Token",
        description: "Shared bearer token used to authenticate VTT webhook calls.",
        kind: "secret",
        placeholder: "Enter secret token…",
        defaultValue: "",
      },
      {
        key: "endpoint_url",
        label: "VTT Relay URL",
        description: "Local or remote relay endpoint receiving tabletop events.",
        kind: "text",
        placeholder: "http://localhost:30000/omen",
        defaultValue: "",
      },
      {
        key: "whisper_policy",
        label: "Whisper Policy",
        description: "Control how GM-only rolls are forwarded to the tabletop.",
        kind: "select",
        options: [
          { value: "gm-only", label: "GM only" },
          { value: "public", label: "Public chat" },
          { value: "disabled", label: "Disabled" },
        ],
        defaultValue: "gm-only",
      },
      {
        key: "auto_push_initiative",
        label: "Auto-push initiative order",
        description: "Broadcast combat tracker updates automatically on turn advance.",
        kind: "toggle",
        defaultValue: true,
      },
    ],
  },
  {
    id: "ambient-soundscape",
    name: "Ambient Soundscape",
    version: "0.1.4",
    description:
      "Trigger atmospheric loops and scene transitions from Adventure Rail beats.",
    category: "Audio",
    defaultEnabled: false,
    fields: [
      {
        key: "provider_key",
        label: "Soundboard API Key",
        description: "Optional secret key for external soundscape libraries.",
        kind: "secret",
        placeholder: "Enter secret key…",
        defaultValue: "",
      },
      {
        key: "crossfade_ms",
        label: "Crossfade Duration",
        description: "Fade duration when transitioning between scene tracks.",
        kind: "select",
        options: [
          { value: "500", label: "0.5s (Snappy)" },
          { value: "1500", label: "1.5s (Balanced)" },
          { value: "3000", label: "3.0s (Cinematic)" },
        ],
        defaultValue: "1500",
      },
    ],
  },
];

export function defaultPluginState(manifest: PluginManifest): PluginConfigState {
  const values: Record<string, string | boolean> = {};
  for (const field of manifest.fields) {
    values[field.key] = field.defaultValue;
  }
  return {
    enabled: manifest.defaultEnabled,
    values,
  };
}

export function loadPluginStore(): PluginStoreState {
  const base: PluginStoreState = {};
  for (const manifest of BUILTIN_PLUGIN_MANIFESTS) {
    base[manifest.id] = defaultPluginState(manifest);
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as PluginStoreState;
    for (const manifest of BUILTIN_PLUGIN_MANIFESTS) {
      const saved = parsed[manifest.id];
      if (saved) {
        const secretKeys = new Set(
          manifest.fields.filter((f) => f.kind === "secret").map((f) => f.key)
        );
        const filteredValues: Record<string, string | boolean> = {};
        for (const [k, v] of Object.entries(saved.values ?? {})) {
          if (!secretKeys.has(k)) {
            filteredValues[k] = v;
          }
        }
        base[manifest.id] = {
          enabled:
            typeof saved.enabled === "boolean"
              ? saved.enabled
              : manifest.defaultEnabled,
          values: {
            ...base[manifest.id].values,
            ...filteredValues,
          },
        };
      }
    }
  } catch {
    // Ignore malformed localStorage entries and fall back to defaults.
  }
  return base;
}

export function savePluginStore(state: PluginStoreState): void {
  try {
    const sanitized: PluginStoreState = {};
    for (const manifest of BUILTIN_PLUGIN_MANIFESTS) {
      const entry = state[manifest.id];
      if (!entry) continue;
      const secretKeys = new Set(
        manifest.fields.filter((f) => f.kind === "secret").map((f) => f.key)
      );
      const safeValues: Record<string, string | boolean> = {};
      for (const [k, v] of Object.entries(entry.values)) {
        if (!secretKeys.has(k)) {
          safeValues[k] = v;
        }
      }
      sanitized[manifest.id] = {
        enabled: entry.enabled,
        values: safeValues,
      };
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors in restricted environments.
  }
}
