import { useEffect, useId, useState } from "react";
import { Sparkles } from "lucide-react";
import {
  buildQuestOrThread,
  listSessions,
  type PlotThreadWriteInput,
  type QuestThreadBuilderTarget,
  type QuestWriteInput,
  type SessionSummary,
  type SynthesisAgent,
  type SynthesisRole,
} from "../api";
import {
  SynthesisAgentSelector,
  resolveDefaultAgentId,
} from "../SynthesisAgentSelector";
import { useTerms } from "../terminology";

export interface QuestThreadBuilderPanelProps {
  campaignSlug: string;
  targetType: QuestThreadBuilderTarget;
  existingSlug?: string | null;
  synthesisAgents?: SynthesisAgent[];
  campaignDefaultAgents?: Partial<Record<SynthesisRole, string>> | null;
  profileDefaultAgents?: Partial<Record<SynthesisRole, string>> | null;
  onDraftReady: (
    draft: Partial<QuestWriteInput> | Partial<PlotThreadWriteInput>
  ) => void;
}

export function QuestThreadBuilderPanel({
  campaignSlug,
  targetType,
  existingSlug = null,
  synthesisAgents = [],
  campaignDefaultAgents,
  profileDefaultAgents,
  onDraftReady,
}: QuestThreadBuilderPanelProps) {
  const terms = useTerms();
  const goalId = useId();
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [milestoneGoal, setMilestoneGoal] = useState("");
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await listSessions(campaignSlug);
        if (!cancelled) setSessions(list);
      } catch {
        if (!cancelled) setSessions([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [campaignSlug]);

  function toggleSession(slug: string) {
    setSelectedSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  }

  const defaultAgentId = resolveDefaultAgentId(
    "quest_thread_builder",
    campaignDefaultAgents,
    profileDefaultAgents,
    synthesisAgents
  );
  const effectiveAgentId =
    selectedAgentId && synthesisAgents.some((a) => a.id === selectedAgentId)
      ? selectedAgentId
      : defaultAgentId;

  async function handleDraft() {
    setDrafting(true);
    setError(null);
    setStatusMessage(null);
    try {
      const response = await buildQuestOrThread(campaignSlug, {
        entity_kind: targetType,
        entity_slug: existingSlug ?? null,
        session_slugs: selectedSlugs,
        milestone_goal: milestoneGoal.trim(),
        agent_id: effectiveAgentId || null,
      });
      const draft =
        response.entity_kind === "quest"
          ? response.quest_draft
          : response.plot_thread_draft;
      if (draft) {
        onDraftReady(draft);
      }
      setStatusMessage(
        "AI draft populated below. Review and edit before saving."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to draft with AI"
      );
    } finally {
      setDrafting(false);
    }
  }

  const targetLabel =
    targetType === "quest" ? terms.quest : terms.plot_thread;

  return (
    <div
      className="space-y-3 border p-3"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
          <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>
            AI {targetLabel} Builder {existingSlug ? "(Update Draft)" : ""}
          </span>
        </div>
        <SynthesisAgentSelector
          agents={synthesisAgents}
          synthesisRole="quest_thread_builder"
          campaignDefaults={campaignDefaultAgents}
          profileDefaults={profileDefaultAgents}
          value={selectedAgentId}
          onChange={setSelectedAgentId}
          disabled={drafting}
        />
      </div>

      {sessions.length > 0 && (
        <fieldset className="space-y-1.5">
          <legend
            className="text-xs font-medium uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            {terms.session} Notes Context
          </legend>
          <div className="flex flex-wrap gap-2">
            {sessions.map((s) => (
              <label
                key={s.slug}
                className="flex cursor-pointer items-center gap-1.5 border px-2 py-1 text-xs"
                style={{
                  borderColor: "var(--border-subtle)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedSlugs.includes(s.slug)}
                  onChange={() => toggleSession(s.slug)}
                  disabled={drafting}
                />
                <span>{s.title}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div>
        <label
          htmlFor={goalId}
          className="mb-1 block text-xs font-medium uppercase tracking-wider"
          style={{ color: "var(--text-secondary)" }}
        >
          Milestone / Goal (optional)
        </label>
        <input
          id={goalId}
          type="text"
          value={milestoneGoal}
          onChange={(e) => setMilestoneGoal(e.target.value)}
          disabled={drafting}
          placeholder={`What should this ${targetLabel.toLowerCase()} build toward?`}
          className="w-full border px-3 py-1.5 text-xs outline-none disabled:opacity-60"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void handleDraft()}
          disabled={drafting}
          className="inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium disabled:opacity-60"
          style={{
            borderColor: "var(--accent-primary)",
            backgroundColor: "var(--accent-subtle)",
            color: "var(--accent-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
          {drafting ? "Drafting..." : "Draft with AI"}
        </button>
        {statusMessage && (
          <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
            {statusMessage}
          </span>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs"
          style={{ color: "var(--danger)" }}
        >
          {error}
        </p>
      )}
    </div>
  );
}
