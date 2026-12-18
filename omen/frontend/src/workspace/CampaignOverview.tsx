import { useState } from "react";
import type {
  CampaignDetail,
  CampaignUpdateInput,
  SynthesisAgent,
  SynthesisRole,
  ToneConfig,
} from "../api";
import { DocumentViewToggle } from "../DocumentViewToggle";
import { MarkdownProse } from "../MarkdownProse";
import {
  SynthesisAgentSelector,
  buildAgentRoles,
} from "../SynthesisAgentSelector";
import { TonePicker } from "../TonePicker";
import { useTerms } from "../terminology";

interface CampaignOverviewProps {
  campaign: CampaignDetail;
  agents?: SynthesisAgent[];
  profileDefaults?: Partial<Record<SynthesisRole, string>>;
  onUpdateCampaign?: (
    patch: CampaignUpdateInput
  ) => Promise<CampaignDetail | null>;
}

/** Mount with `key={campaign.slug}` so the Prose/Source toggle resets. */
export function CampaignOverview({
  campaign,
  agents = [],
  profileDefaults,
  onUpdateCampaign,
}: CampaignOverviewProps) {
  const terms = useTerms();
  const agentRoles = buildAgentRoles(terms.session, terms.quest);
  const [showSource, setShowSource] = useState(false);
  const [tone, setTone] = useState<ToneConfig>(
    campaign.default_tone ?? { tags: [], vibe_note: "" }
  );
  const [synthesisAgents, setSynthesisAgents] = useState<
    Partial<Record<SynthesisRole, string>>
  >(campaign.synthesis_agents ?? {}); // term-ok: API field name
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  async function handleSaveSettings() {
    if (!onUpdateCampaign || saving) return;
    setSaving(true);
    setSavedNotice(false);
    try {
      const updated = await onUpdateCampaign({
        default_tone: {
          tags: tone.tags,
          vibe_note: tone.vibe_note.trim(),
        },
        synthesis_agents: synthesisAgents,
      });
      if (updated) {
        setSavedNotice(true);
      }
    } finally {
      setSaving(false);
    }
  }
  return (
  <article>
    {/* Editorial Masthead */}
    <header
      className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b pb-4"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      <div>
        <div
          className="text-xs uppercase tracking-[0.14em]"
          style={{
            color: "var(--text-muted)",
            fontFamily: "var(--font-mono)",
          }}
        >
          {campaign.slug}/campaign.md
        </div>
        <h1
          className="mt-1 text-3xl font-medium tracking-tight"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {campaign.name}
        </h1>
        {campaign.description && (
          <p
            className="mt-1 text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            {campaign.description}
          </p>
        )}
      </div>

      <DocumentViewToggle showSource={showSource} onChange={setShowSource} />
    </header>

    {showSource ? (
      <pre
        className="overflow-x-auto border p-4 text-xs leading-relaxed"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
          borderRadius: "var(--radius-sm)",
          fontFamily: "var(--font-mono)",
          color: "var(--text-secondary)",
        }}
      >
        {campaign.markdown}
      </pre>
    ) : (
      <MarkdownProse content={campaign.markdown} stripLeadingHeading />
    )}

    {onUpdateCampaign && (
      <section
        className="mt-8 border p-5 space-y-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
          borderRadius: "var(--radius-md)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            className="text-lg font-medium"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Tone &amp; Synthesis Agents
          </h2>
          {savedNotice && (
            <span
              className="text-xs"
              style={{ color: "var(--accent-primary)" }}
            >
              Saved
            </span>
          )}
        </div>

        <div>
          <div
            className="mb-2 text-xs font-medium uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            {terms.campaign} Default Tone
          </div>
          <TonePicker
            value={tone}
            onChange={(next) => {
              setTone(next);
              setSavedNotice(false);
            }}
            idPrefix="campaign-overview"
            disabled={saving}
          />
        </div>

        {agents.length > 0 && (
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
                  agents={agents}
                  synthesisRole={role}
                  campaignDefaults={synthesisAgents}
                  profileDefaults={profileDefaults}
                  value={synthesisAgents[role]}
                  onChange={(agentId) => {
                    setSynthesisAgents((prev) => ({
                      ...prev,
                      [role]: agentId,
                    }));
                    setSavedNotice(false);
                  }}
                  label={label}
                  disabled={saving}
                />
              ))}
            </div>
          </div>
        )}

        <div className="pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveSettings()}
            className="cursor-pointer px-4 py-1.5 text-sm font-medium disabled:opacity-60"
            style={{
              backgroundColor: "var(--accent-primary)",
              color: "var(--bg-canvas)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            {saving ? "Saving..." : "Save Tone & Agents"}
          </button>
        </div>
      </section>
    )}
  </article>
  );
}
