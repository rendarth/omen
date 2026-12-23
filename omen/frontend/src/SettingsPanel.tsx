import { useState } from "react";
import { Cpu, KeyRound, Puzzle, Volume2 } from "lucide-react";
import { LLMOllamaSection } from "./settings/LLMOllamaSection";
import { PluginsSection } from "./settings/PluginsSection";
import { ProvidersSection } from "./settings/ProvidersSection";
import { VoiceTTSSection } from "./settings/VoiceTTSSection";

export type SettingsTab = "providers" | "llm" | "tts" | "plugins";

const SETTINGS_NAV: Array<{
  id: SettingsTab;
  label: string;
  description: string;
  icon: typeof KeyRound;
}> = [
  {
    id: "providers",
    label: "Providers & Keys",
    description: "API credentials & endpoints",
    icon: KeyRound,
  },
  {
    id: "llm",
    label: "LLM & Ollama",
    description: "Routing mode, tiers & local host",
    icon: Cpu,
  },
  {
    id: "tts",
    label: "Voice & TTS",
    description: "Local speech & Piper voices",
    icon: Volume2,
  },
  {
    id: "plugins",
    label: "Plugins",
    description: "Manifests, toggles & secrets",
    icon: Puzzle,
  },
];

export function SettingsPanel() {
  const [activeTab, setActiveTab] = useState<SettingsTab>("providers");

  return (
    <div className="flex flex-col gap-6 md:flex-row md:items-start">
      <nav
        aria-label="Settings sections"
        className="w-full shrink-0 md:w-56"
      >
        <div
          className="flex flex-row gap-1 overflow-x-auto border p-1.5 md:flex-col"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
            borderRadius: "var(--radius-md)",
          }}
        >
          {SETTINGS_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setActiveTab(item.id)}
                className="flex shrink-0 cursor-pointer items-center gap-2.5 px-3 py-2 text-left transition-colors"
                style={{
                  backgroundColor: active
                    ? "var(--bg-elevated)"
                    : "transparent",
                  color: active
                    ? "var(--text-primary)"
                    : "var(--text-secondary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <Icon
                  className="h-4 w-4 shrink-0"
                  strokeWidth={1.5}
                  style={{
                    color: active
                      ? "var(--accent-primary)"
                      : "var(--text-muted)",
                  }}
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block text-xs font-medium leading-tight">
                    {item.label}
                  </span>
                  <span
                    className="hidden text-[11px] leading-tight md:block"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {item.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <div className="min-w-0 flex-1 max-w-3xl">
        {activeTab === "providers" && <ProvidersSection />}
        {activeTab === "llm" && <LLMOllamaSection />}
        {activeTab === "tts" && <VoiceTTSSection />}
        {activeTab === "plugins" && <PluginsSection />}
      </div>
    </div>
  );
}
