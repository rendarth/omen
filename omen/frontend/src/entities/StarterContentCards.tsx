import { useState } from "react";
import { generateStarterContent } from "../api";
import { useTerms } from "../terminology";
import { StarterDraftCards } from "./StarterDraftCards";
import { INPUT_STYLE, PRIMARY_BTN_STYLE } from "./ui";
import { useStarterDrafts } from "./useStarterDrafts";

interface StarterContentCardsProps {
  campaignSlug: string;
  selectedAgentId?: string;
}

export function StarterContentCards({
  campaignSlug,
  selectedAgentId,
}: StarterContentCardsProps) {
  const terms = useTerms();
  const [includeNpcs, setIncludeNpcs] = useState(true);
  const [includeQuests, setIncludeQuests] = useState(true);
  const [includeThreads, setIncludeThreads] = useState(true);
  const [instructions, setInstructions] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const drafts = useStarterDrafts(campaignSlug);

  async function handleGenerate() {
    if (!includeNpcs && !includeQuests && !includeThreads) {
      setGenError("Select at least one content type to generate.");
      return;
    }
    setGenerating(true);
    setGenError(null);
    try {
      const resp = await generateStarterContent(campaignSlug, {
        include_npcs: includeNpcs,
        include_quests: includeQuests,
        include_plot_threads: includeThreads,
        prompt: instructions.trim() || undefined,
        agent_id: selectedAgentId || undefined,
      });
      drafts.setFromResponse(resp);
    } catch (err) {
      setGenError(
        err instanceof Error
          ? err.message
          : "Failed to generate starter content."
      );
    } finally {
      setGenerating(false);
    }
  }

  const regenOpts = { prompt: instructions, agentId: selectedAgentId };

  return (
    <div
      className="space-y-3 border-t pt-4"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      <h4 className="text-sm font-semibold">Starter Content Generator</h4>
      <div className="flex flex-wrap items-center gap-4 text-xs">
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={includeNpcs}
            onChange={(e) => setIncludeNpcs(e.target.checked)}
          />
          {terms.npcs}
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={includeQuests}
            onChange={(e) => setIncludeQuests(e.target.checked)}
          />
          {terms.quests}
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={includeThreads}
            onChange={(e) => setIncludeThreads(e.target.checked)}
          />
          {terms.plot_threads}
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          aria-label="Starter Content Prompt"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder="Optional guidance (e.g., coastal frontier town)"
          className="min-w-[220px] flex-1 rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-sm"
          style={INPUT_STYLE}
        />
        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={generating}
          className="rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-medium"
          style={PRIMARY_BTN_STYLE}
        >
          {generating ? "Generating..." : "Generate Starter Content"}
        </button>
      </div>

      {genError && (
        <p role="alert" className="text-xs text-red-400">
          {genError}
        </p>
      )}

      <StarterDraftCards
        npcs={drafts.npcs}
        quests={drafts.quests}
        threads={drafts.threads}
        onUpdateNpc={drafts.updateNpc}
        onSaveNpc={drafts.saveNpc}
        onRegenerateNpc={(idx) => drafts.regenerateNpc(idx, regenOpts)}
        onDiscardNpc={drafts.discardNpc}
        onUpdateQuest={drafts.updateQuest}
        onSaveQuest={drafts.saveQuest}
        onRegenerateQuest={(idx) => drafts.regenerateQuest(idx, regenOpts)}
        onDiscardQuest={drafts.discardQuest}
        onUpdateThread={drafts.updateThread}
        onSaveThread={drafts.saveThread}
        onRegenerateThread={(idx) => drafts.regenerateThread(idx, regenOpts)}
        onDiscardThread={drafts.discardThread}
      />
    </div>
  );
}
