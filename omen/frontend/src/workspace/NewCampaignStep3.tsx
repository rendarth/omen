import { useState } from "react";
import {
  extractAdventureRail,
  generateStarterContent,
  getSession,
  synthesizeSessionZeroHooks,
  updateSession,
  type CampaignDetail,
  type SourcebookSummary,
} from "../api";
import {
  INPUT_STYLE,
  PRIMARY_BTN_STYLE,
  SECONDARY_BTN_STYLE,
} from "../entities/ui";
import { useStarterDrafts } from "../entities/useStarterDrafts";
import { useTerms } from "../terminology";
import { StarterDraftCards } from "../entities/StarterDraftCards";

type ContentMode = "ai" | "sourcebook";

export interface NewCampaignStep3Props {
  createdCampaign: CampaignDetail;
  playerCount: string;
  sourcebooks: SourcebookSummary[];
  campaignSourcebookIds: string[];
  hasAttachedSourcebook: boolean;
  uploadingBook: boolean;
  onAttachInStep3: (sourcebookId: string) => Promise<void>;
  onInlineUpload: (file: File | null) => Promise<void>;
  onCompleteWizard?: (created: CampaignDetail) => Promise<void>;
}

export function NewCampaignStep3({
  createdCampaign,
  playerCount,
  sourcebooks,
  campaignSourcebookIds,
  hasAttachedSourcebook,
  uploadingBook,
  onAttachInStep3,
  onInlineUpload,
  onCompleteWizard,
}: NewCampaignStep3Props) {
  const terms = useTerms();
  const { session: sessionLabel } = terms;

  const [showInlineAttach, setShowInlineAttach] = useState(false);
  const [contentMode, setContentMode] = useState<ContentMode>(
    hasAttachedSourcebook ? "sourcebook" : "ai"
  );
  const [questGiverName, setQuestGiverName] = useState("");
  const [npcDisposition, setNpcDisposition] = useState("");
  const [npcResistance, setNpcResistance] = useState("");
  const [extraPrompt, setExtraPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const [hookDraft, setHookDraft] = useState("");
  const [hookSaved, setHookSaved] = useState(false);
  const drafts = useStarterDrafts(createdCampaign.slug, {
    onError: setGenError,
  });
  const [seedingRail, setSeedingRail] = useState(false);
  const [railSeeded, setRailSeeded] = useState(false);

  async function handleAttach(sourcebookId: string) {
    await onAttachInStep3(sourcebookId);
    setContentMode("sourcebook");
    setShowInlineAttach(false);
  }

  async function handleGenerateStarterPack() {
    setGenerating(true);
    setGenError(null);
    const parsedPlayers = Number.parseInt(playerCount, 10);
    const useSourcebook = contentMode === "sourcebook";
    try {
      const [hooksResp, starterResp] = await Promise.all([
        synthesizeSessionZeroHooks(createdCampaign.slug, {
          prompt: extraPrompt.trim(),
          player_count: Number.isNaN(parsedPlayers) ? null : parsedPlayers,
          quest_giver_name: questGiverName.trim(),
          use_sourcebook: useSourcebook,
        }),
        generateStarterContent(createdCampaign.slug, {
          prompt: extraPrompt.trim(),
          include_npcs: true,
          include_quests: true,
          include_plot_threads: true,
          player_count: Number.isNaN(parsedPlayers) ? null : parsedPlayers,
          quest_giver_name: questGiverName.trim(),
          npc_disposition: npcDisposition || null,
          npc_resistance: npcResistance || null,
          use_sourcebook: useSourcebook,
        }),
      ]);
      setHookDraft(hooksResp.content);
      setHookSaved(false);
      drafts.setFromResponse(starterResp);
    } catch (err) {
      setGenError(
        err instanceof Error ? err.message : "Failed to generate starter content."
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveHookToSessionZero() {
    if (!createdCampaign.initial_session_slug || !hookDraft.trim()) return;
    try {
      const s0 = await getSession(
        createdCampaign.slug,
        createdCampaign.initial_session_slug
      );
      const prep = s0.prep.trim()
        ? `${s0.prep.trimEnd()}\n\n${hookDraft.trim()}`
        : hookDraft.trim();
      await updateSession(createdCampaign.slug, s0.slug, {
        title: s0.title,
        session_number: s0.session_number ?? 0,
        visibility: s0.visibility,
        tone_override: s0.tone_override,
        prep,
        play_log: s0.play_log,
        recap: s0.recap,
        dm_only_notes: s0.dm_only_notes,
      });
      setHookSaved(true);
    } catch (err) {
      setGenError(
        err instanceof Error ? err.message : `Failed to save hook to ${sessionLabel} 0.`
      );
    }
  }

  async function handleSeedAdventureRail() {
    setSeedingRail(true);
    setGenError(null);
    try {
      await extractAdventureRail(createdCampaign.slug, {
        rulebook_ids: campaignSourcebookIds,
      });
      setRailSeeded(true);
    } catch (err) {
      setGenError(
        err instanceof Error ? err.message : "Failed to extract Adventure Rail."
      );
    } finally {
      setSeedingRail(false);
    }
  }

  return (
    <div className="mt-6 space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setContentMode("ai")}
          className="border px-3 py-1.5 text-xs font-medium"
          style={contentMode === "ai" ? PRIMARY_BTN_STYLE : SECONDARY_BTN_STYLE}
        >
          Generate with AI
        </button>
        <button
          type="button"
          disabled={!hasAttachedSourcebook}
          onClick={() => setContentMode("sourcebook")}
          className="border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
          style={
            contentMode === "sourcebook"
              ? PRIMARY_BTN_STYLE
              : SECONDARY_BTN_STYLE
          }
        >
          Pull from Sourcebook
        </button>
        {!hasAttachedSourcebook && (
          <button
            type="button"
            onClick={() => setShowInlineAttach((v) => !v)}
            className="text-xs underline"
            style={{ color: "var(--accent-primary)" }}
          >
            Attach a Sourcebook
          </button>
        )}
      </div>

      {showInlineAttach && !hasAttachedSourcebook && (
        <div
          className="space-y-2 border p-3 text-xs"
          style={{
            borderColor: "var(--border-subtle)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <div className="flex flex-wrap gap-2">
            {sourcebooks.map((book) => (
              <button
                key={book.id}
                type="button"
                onClick={() => void handleAttach(book.id)}
                className="border px-2.5 py-1"
                style={SECONDARY_BTN_STYLE}
              >
                Attach {book.filename}
              </button>
            ))}
            <label
              className="cursor-pointer border px-2.5 py-1"
              style={PRIMARY_BTN_STYLE}
            >
              {uploadingBook ? "Uploading..." : "Upload New"}
              <input
                type="file"
                accept=".pdf,.md,.txt"
                className="hidden"
                disabled={uploadingBook}
                onChange={(e) =>
                  void onInlineUpload(e.target.files?.[0] ?? null)
                }
              />
            </label>
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block space-y-1 text-xs">
          <span style={{ color: "var(--text-secondary)" }}>
            Seed {terms.quest} Giver (optional)
          </span>
          <input
            type="text"
            value={questGiverName}
            onChange={(e) => setQuestGiverName(e.target.value)}
            placeholder="e.g. Magistrate Vorn"
            className="w-full border px-2.5 py-1.5 text-sm"
            style={INPUT_STYLE}
          />
        </label>
        <label className="block space-y-1 text-xs">
          <span style={{ color: "var(--text-secondary)" }}>
            {terms.npc} Disposition Bias
          </span>
          <select
            value={npcDisposition}
            onChange={(e) => setNpcDisposition(e.target.value)}
            className="w-full border px-2.5 py-1.5 text-sm"
            style={INPUT_STYLE}
          >
            <option value="">Default</option>
            <option value="friendly">Friendly</option>
            <option value="neutral">Neutral</option>
            <option value="unfriendly">Unfriendly</option>
            <option value="hostile">Hostile</option>
          </select>
        </label>
        <label className="block space-y-1 text-xs">
          <span style={{ color: "var(--text-secondary)" }}>
            {terms.npc} Persuasion Resistance
          </span>
          <select
            value={npcResistance}
            onChange={(e) => setNpcResistance(e.target.value)}
            className="w-full border px-2.5 py-1.5 text-sm"
            style={INPUT_STYLE}
          >
            <option value="">Default</option>
            <option value="low">Low</option>
            <option value="moderate">Moderate</option>
            <option value="high">High</option>
          </select>
        </label>
      </div>

      <label className="block space-y-1 text-xs">
        <span style={{ color: "var(--text-secondary)" }}>
          Focus / Prompt (optional)
        </span>
        <input
          type="text"
          value={extraPrompt}
          onChange={(e) => setExtraPrompt(e.target.value)}
          placeholder="e.g. Start in a flooded market with a missing courier"
          className="w-full border px-2.5 py-1.5 text-sm"
          style={INPUT_STYLE}
        />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={generating}
          onClick={() => void handleGenerateStarterPack()}
          className="px-4 py-2 text-xs font-medium"
          style={PRIMARY_BTN_STYLE}
        >
          {generating
            ? "Generating..."
            : contentMode === "sourcebook"
            ? "Extract Hook & Starter Content"
            : "Generate Hook & Starter Content"}
        </button>
        {contentMode === "sourcebook" && hasAttachedSourcebook && (
          <button
            type="button"
            disabled={seedingRail || railSeeded}
            onClick={() => void handleSeedAdventureRail()}
            className="border px-3 py-2 text-xs font-medium"
            style={SECONDARY_BTN_STYLE}
          >
            {railSeeded
              ? "Adventure Rail Seeded"
              : seedingRail
              ? "Extracting Rail..."
              : "Seed Adventure Rail"}
          </button>
        )}
      </div>

      {genError && (
        <p role="alert" className="text-xs text-red-400">
          {genError}
        </p>
      )}

      {hookDraft && (
        <div
          className="space-y-2 border p-3"
          style={{
            borderColor: "var(--border-subtle)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Opening Hook Draft</span>
            <button
              type="button"
              disabled={hookSaved}
              onClick={() => void handleSaveHookToSessionZero()}
              className="px-2.5 py-1 text-xs font-medium"
              style={PRIMARY_BTN_STYLE}
            >
              {hookSaved
                ? `Saved to ${sessionLabel} 0`
                : `Save to ${sessionLabel} 0 Prep`}
            </button>
          </div>
          <textarea
            rows={4}
            value={hookDraft}
            onChange={(e) => {
              setHookDraft(e.target.value);
              setHookSaved(false);
            }}
            className="w-full border p-2 text-xs"
            style={INPUT_STYLE}
          />
        </div>
      )}

      <StarterDraftCards
        npcs={drafts.npcs}
        quests={drafts.quests}
        threads={drafts.threads}
        onUpdateNpc={drafts.updateNpc}
        onSaveNpc={drafts.saveNpc}
        onUpdateQuest={drafts.updateQuest}
        onSaveQuest={drafts.saveQuest}
        onUpdateThread={drafts.updateThread}
        onSaveThread={drafts.saveThread}
      />

      <div
        className="flex items-center justify-between border-t pt-4"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
          {sessionLabel} 0 has been created for {createdCampaign.name}.
        </span>
        <button
          type="button"
          onClick={() => void onCompleteWizard?.(createdCampaign)}
          className="px-4 py-2 text-sm font-medium"
          style={PRIMARY_BTN_STYLE}
        >
          Continue to {sessionLabel} 0 →
        </button>
      </div>
    </div>
  );
}
