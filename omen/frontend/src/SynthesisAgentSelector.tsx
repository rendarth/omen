import { useId } from "react";
import type { SynthesisAgent, SynthesisRole } from "./api";

export function buildAgentRoles(
  sessionLabel: string,
  questLabel = "Objective"
): { role: SynthesisRole; label: string }[] {
  return [
    { role: "session_synthesis", label: `${sessionLabel} Synthesis` },
    { role: "hook_synthesis", label: "Hook Synthesis" },
    { role: "quest_thread_builder", label: `${questLabel} / Thread Builder` },
  ];
}

export function resolveDefaultAgentId(
  role: SynthesisRole,
  campaignDefaults?: Partial<Record<SynthesisRole, string>> | null,
  profileDefaults?: Partial<Record<SynthesisRole, string>> | null,
  agents: SynthesisAgent[] = []
): string {
  const candidate =
    campaignDefaults?.[role] ?? profileDefaults?.[role] ?? agents[0]?.id ?? "";
  if (agents.length === 0) return candidate;
  return agents.some((a) => a.id === candidate)
    ? candidate
    : (agents[0]?.id ?? "");
}

interface SynthesisAgentSelectorProps {
  agents: SynthesisAgent[];
  synthesisRole: SynthesisRole;
  campaignDefaults?: Partial<Record<SynthesisRole, string>> | null;
  profileDefaults?: Partial<Record<SynthesisRole, string>> | null;
  value?: string | null;
  onChange: (agentId: string) => void;
  label?: string;
  id?: string;
  disabled?: boolean;
}

export function SynthesisAgentSelector({
  agents,
  synthesisRole,
  campaignDefaults,
  profileDefaults,
  value,
  onChange,
  label = "Synthesis Agent",
  id,
  disabled = false,
}: SynthesisAgentSelectorProps) {
  const autoId = useId();
  const selectId = id ?? `${autoId}-agent`;

  if (agents.length === 0) return null;

  const defaultId = resolveDefaultAgentId(
    synthesisRole,
    campaignDefaults,
    profileDefaults,
    agents
  );
  const selectedId =
    value && agents.some((a) => a.id === value) ? value : defaultId;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label
        htmlFor={selectId}
        className="text-xs font-medium uppercase tracking-wider"
        style={{ color: "var(--text-secondary)" }}
      >
        {label}
      </label>
      <select
        id={selectId}
        value={selectedId}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="border px-2.5 py-1 text-xs outline-none disabled:opacity-60"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-primary)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        {agents.map((agent) => (
          <option key={agent.id} value={agent.id}>
            {agent.name}
          </option>
        ))}
      </select>
    </div>
  );
}
