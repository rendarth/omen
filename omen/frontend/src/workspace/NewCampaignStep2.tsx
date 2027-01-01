import type { FormEvent } from "react";
import type { SynthesisAgent, SynthesisRole, ToneConfig } from "../api";
import {
  SynthesisAgentSelector,
  buildAgentRoles,
} from "../SynthesisAgentSelector";
import { TonePicker } from "../TonePicker";
import { PRIMARY_BTN_STYLE, SECONDARY_BTN_STYLE } from "../entities/ui";
import { useTerms } from "../terminology";

export interface NewCampaignStep2Props {
  seriousness: number;
  onSeriousnessChange: (value: number) => void;
  grittiness: number;
  onGrittinessChange: (value: number) => void;
  tone: ToneConfig;
  onToneChange: (value: ToneConfig) => void;
  effectiveAgents: SynthesisAgent[];
  effectiveDefaults?: Partial<Record<SynthesisRole, string>>;
  synthesisAgents: Partial<Record<SynthesisRole, string>>;
  onSynthesisAgentChange: (role: SynthesisRole, agentId: string) => void;
  submitting: boolean;
  onBack: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

export function NewCampaignStep2({
  seriousness,
  onSeriousnessChange,
  grittiness,
  onGrittinessChange,
  tone,
  onToneChange,
  effectiveAgents,
  effectiveDefaults,
  synthesisAgents,
  onSynthesisAgentChange,
  submitting,
  onBack,
  onSubmit,
}: NewCampaignStep2Props) {
  const terms = useTerms();
  const campaignLabel = terms.campaign;
  const sessionLabel = terms.session;
  const agentRoles = buildAgentRoles(sessionLabel);

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="mt-6 space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1 text-xs">
          <div className="flex justify-between">
            <span>Funny</span>
            <span style={{ color: "var(--text-secondary)" }}>Serious</span>
          </div>
          <input
            type="range"
            aria-label="Funny to Serious"
            min={0}
            max={100}
            value={seriousness}
            onChange={(e) => onSeriousnessChange(Number(e.target.value))}
            className="w-full"
          />
        </label>
        <label className="block space-y-1 text-xs">
          <div className="flex justify-between">
            <span>Outlandish</span>
            <span style={{ color: "var(--text-secondary)" }}>Gritty</span>
          </div>
          <input
            type="range"
            aria-label="Outlandish to Gritty"
            min={0}
            max={100}
            value={grittiness}
            onChange={(e) => onGrittinessChange(Number(e.target.value))}
            className="w-full"
          />
        </label>
      </div>

      <div>
        <div
          className="mb-2 text-xs font-medium uppercase tracking-wider"
          style={{ color: "var(--text-secondary)" }}
        >
          Default Tone
        </div>
        <TonePicker
          value={tone}
          onChange={onToneChange}
          idPrefix="new-campaign"
          disabled={submitting}
        />
      </div>

      {effectiveAgents.length > 0 && (
        <div className="space-y-2">
          <div
            className="text-xs font-medium uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Default Synthesis Agents
          </div>
          <div className="flex flex-wrap gap-4">
            {agentRoles.map(({ role, label }) => (
              <SynthesisAgentSelector
                key={role}
                id={`new-campaign-agent-${role}`}
                synthesisRole={role}
                label={label}
                agents={effectiveAgents}
                value={synthesisAgents[role] ?? effectiveDefaults?.[role] ?? ""}
                onChange={(agentId) => onSynthesisAgentChange(role, agentId)}
                disabled={submitting}
              />
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center gap-3 pt-2">
        <button
          type="button"
          onClick={onBack}
          disabled={submitting}
          className="border px-4 py-2 text-sm"
          style={SECONDARY_BTN_STYLE}
        >
          Back
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="px-4 py-2 text-sm font-medium"
          style={PRIMARY_BTN_STYLE}
        >
          {submitting
            ? `Creating ${campaignLabel}...`
            : `Create ${campaignLabel} & Continue`}
        </button>
      </div>
    </form>
  );
}
