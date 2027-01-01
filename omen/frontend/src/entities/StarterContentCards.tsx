import { useState, type Dispatch, type SetStateAction } from "react";
import {
  createNPC,
  createPlotThread,
  createQuest,
  generateStarterContent,
  type NPCWriteInput,
  type PlotThreadWriteInput,
  type QuestWriteInput,
  type StarterContentRequest,
  type StarterContentResponse,
} from "../api";
import { useTerms } from "../terminology";

interface StarterContentCardsProps {
  campaignSlug: string;
  selectedAgentId?: string;
}

interface PreviewCard<T> {
  id: string;
  data: T;
  saved: boolean;
  saving: boolean;
  regenerating: boolean;
  error: string | null;
}

let nextCardId = 1;
function makeCard<T>(data: T): PreviewCard<T> {
  return {
    id: `card-${nextCardId++}`,
    data,
    saved: false,
    saving: false,
    regenerating: false,
    error: null,
  };
}

const INPUT_STYLE = {
  backgroundColor: "var(--bg-surface)",
  borderColor: "var(--border-subtle)",
};

const ACCENT_BTN_STYLE = {
  backgroundColor: "var(--accent-primary)",
  color: "var(--bg-canvas)",
};

function CardFooter({
  card,
  onSave,
  onRegenerate,
  onDiscard,
}: {
  card: PreviewCard<unknown>;
  onSave: () => void;
  onRegenerate: () => void;
  onDiscard: () => void;
}) {
  return (
    <>
      {card.error && <p className="text-xs text-red-400">{card.error}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-action="save"
          disabled={card.saved || card.saving || card.regenerating}
          onClick={onSave}
          className="rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium"
          style={ACCENT_BTN_STYLE}
        >
          {card.saved ? "Saved" : card.saving ? "Saving..." : "Save"}
        </button>
        <button
          type="button"
          data-action="regenerate"
          disabled={card.saved || card.saving || card.regenerating}
          onClick={onRegenerate}
          className="rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs"
          style={INPUT_STYLE}
        >
          {card.regenerating ? "Regenerating..." : "Regenerate"}
        </button>
        <button
          type="button"
          data-action="discard"
          disabled={card.saved || card.saving}
          onClick={onDiscard}
          className="rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs"
          style={INPUT_STYLE}
        >
          Discard
        </button>
      </div>
    </>
  );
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

  const [npcCards, setNpcCards] = useState<PreviewCard<NPCWriteInput>[]>([]);
  const [questCards, setQuestCards] = useState<PreviewCard<QuestWriteInput>[]>([]);
  const [threadCards, setThreadCards] = useState<PreviewCard<PlotThreadWriteInput>[]>([]);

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
      setNpcCards(resp.npcs.map(makeCard));
      setQuestCards(resp.quests.map(makeCard));
      setThreadCards(resp.plot_threads.map(makeCard));
    } catch (err) {
      setGenError(
        err instanceof Error ? err.message : "Failed to generate starter content."
      );
    } finally {
      setGenerating(false);
    }
  }

  function updateCard<T>(
    setter: Dispatch<SetStateAction<PreviewCard<T>[]>>,
    id: string,
    patch: Partial<T>
  ) {
    setter((prev) =>
      prev.map((c) => (c.id === id ? { ...c, data: { ...c.data, ...patch } } : c))
    );
  }

  async function saveCard<T>(
    setter: Dispatch<SetStateAction<PreviewCard<T>[]>>,
    card: PreviewCard<T>,
    persist: (data: T) => Promise<unknown>,
    entityLabel: string
  ) {
    setter((prev) =>
      prev.map((c) => (c.id === card.id ? { ...c, saving: true, error: null } : c))
    );
    try {
      await persist(card.data);
      setter((prev) =>
        prev.map((c) => (c.id === card.id ? { ...c, saving: false, saved: true } : c))
      );
    } catch (err) {
      setter((prev) =>
        prev.map((c) =>
          c.id === card.id
            ? {
                ...c,
                saving: false,
                error:
                  err instanceof Error ? err.message : `Failed to save ${entityLabel}.`,
              }
            : c
        )
      );
    }
  }

  async function regenerateCard<T>(
    setter: Dispatch<SetStateAction<PreviewCard<T>[]>>,
    id: string,
    flags: Pick<
      StarterContentRequest,
      "include_npcs" | "include_quests" | "include_plot_threads"
    >,
    extract: (resp: StarterContentResponse) => T | undefined,
    entityLabel: string
  ) {
    setter((prev) =>
      prev.map((c) => (c.id === id ? { ...c, regenerating: true, error: null } : c))
    );
    try {
      const resp = await generateStarterContent(campaignSlug, {
        ...flags,
        prompt: instructions.trim() || undefined,
        agent_id: selectedAgentId || undefined,
      });
      const replacement = extract(resp);
      setter((prev) =>
        prev.map((c) =>
          c.id === id
            ? { ...c, data: replacement ?? c.data, regenerating: false }
            : c
        )
      );
    } catch (err) {
      setter((prev) =>
        prev.map((c) =>
          c.id === id
            ? {
                ...c,
                regenerating: false,
                error:
                  err instanceof Error
                    ? err.message
                    : `Failed to regenerate ${entityLabel}.`,
              }
            : c
        )
      );
    }
  }

  const inputStyle = INPUT_STYLE;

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
          style={inputStyle}
        />
        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={generating}
          className="rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-medium"
          style={ACCENT_BTN_STYLE}
        >
          {generating ? "Generating..." : "Generate Starter Content"}
        </button>
      </div>

      {genError && (
        <p role="alert" className="text-xs text-red-400">
          {genError}
        </p>
      )}

      {/* NPC Preview Cards */}
      {npcCards.length > 0 && (
        <div className="space-y-2">
          <h5 className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            Starter {terms.npcs}
          </h5>
          <div className="grid gap-3 md:grid-cols-2">
            {npcCards.map((card) => (
              <div
                key={card.id}
                data-testid="starter-card-npc"
                className="space-y-2 rounded-[var(--radius-sm)] border p-3"
                style={inputStyle}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase" style={{ color: "var(--text-muted)" }}>
                    {terms.npc} Draft
                  </span>
                  {card.saved && (
                    <span className="rounded-[var(--radius-sm)] bg-emerald-900/40 px-2 py-0.5 text-[11px] text-emerald-300">
                      Saved
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  aria-label={`${terms.npc} Name`}
                  value={card.data.name}
                  disabled={card.saved}
                  onChange={(e) =>
                    updateCard(setNpcCards, card.id, { name: e.target.value })
                  }
                  className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-sm font-medium"
                  style={inputStyle}
                />
                <input
                  type="text"
                  aria-label={`${terms.npc} Role`}
                  value={card.data.role}
                  disabled={card.saved}
                  onChange={(e) =>
                    updateCard(setNpcCards, card.id, { role: e.target.value })
                  }
                  placeholder="Role"
                  className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-xs"
                  style={inputStyle}
                />
                <textarea
                  aria-label={`${terms.npc} Public Knowledge`}
                  rows={2}
                  value={card.data.public_knowledge}
                  disabled={card.saved}
                  onChange={(e) =>
                    updateCard(setNpcCards, card.id, {
                      public_knowledge: e.target.value,
                    })
                  }
                  className="w-full rounded-[var(--radius-sm)] border p-1.5 text-xs"
                  style={inputStyle}
                />
                <CardFooter
                  card={card}
                  onSave={() =>
                    void saveCard(
                      setNpcCards,
                      card,
                      (data) => createNPC(campaignSlug, data),
                      terms.npc
                    )
                  }
                  onRegenerate={() =>
                    void regenerateCard(
                      setNpcCards,
                      card.id,
                      {
                        include_npcs: true,
                        include_quests: false,
                        include_plot_threads: false,
                      },
                      (resp) => resp.npcs[0],
                      terms.npc
                    )
                  }
                  onDiscard={() =>
                    setNpcCards((prev) => prev.filter((c) => c.id !== card.id))
                  }
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quest Preview Cards */}
      {questCards.length > 0 && (
        <div className="space-y-2">
          <h5 className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            Starter {terms.quests}
          </h5>
          <div className="grid gap-3 md:grid-cols-2">
            {questCards.map((card) => (
              <div
                key={card.id}
                data-testid="starter-card-quest"
                className="space-y-2 rounded-[var(--radius-sm)] border p-3"
                style={inputStyle}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase" style={{ color: "var(--text-muted)" }}>
                    {terms.quest} Draft
                  </span>
                  {card.saved && (
                    <span className="rounded-[var(--radius-sm)] bg-emerald-900/40 px-2 py-0.5 text-[11px] text-emerald-300">
                      Saved
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  aria-label={`${terms.quest} Title`}
                  value={card.data.title}
                  disabled={card.saved}
                  onChange={(e) =>
                    updateCard(setQuestCards, card.id, { title: e.target.value })
                  }
                  className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-sm font-medium"
                  style={inputStyle}
                />
                <input
                  type="text"
                  aria-label={`${terms.quest} Giver`}
                  value={card.data.quest_giver}
                  disabled={card.saved}
                  onChange={(e) =>
                    updateCard(setQuestCards, card.id, {
                      quest_giver: e.target.value,
                    })
                  }
                  placeholder={`${terms.quest} Giver`}
                  className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-xs"
                  style={inputStyle}
                />
                <textarea
                  aria-label={`${terms.quest} Objective`}
                  rows={2}
                  value={card.data.objective}
                  disabled={card.saved}
                  onChange={(e) =>
                    updateCard(setQuestCards, card.id, {
                      objective: e.target.value,
                    })
                  }
                  className="w-full rounded-[var(--radius-sm)] border p-1.5 text-xs"
                  style={inputStyle}
                />
                <CardFooter
                  card={card}
                  onSave={() =>
                    void saveCard(
                      setQuestCards,
                      card,
                      (data) => createQuest(campaignSlug, data),
                      terms.quest
                    )
                  }
                  onRegenerate={() =>
                    void regenerateCard(
                      setQuestCards,
                      card.id,
                      {
                        include_npcs: false,
                        include_quests: true,
                        include_plot_threads: false,
                      },
                      (resp) => resp.quests[0],
                      terms.quest
                    )
                  }
                  onDiscard={() =>
                    setQuestCards((prev) => prev.filter((c) => c.id !== card.id))
                  }
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Plot Thread Preview Cards */}
      {threadCards.length > 0 && (
        <div className="space-y-2">
          <h5 className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            Starter {terms.plot_threads}
          </h5>
          <div className="grid gap-3 md:grid-cols-2">
            {threadCards.map((card) => (
              <div
                key={card.id}
                data-testid="starter-card-plot-thread"
                className="space-y-2 rounded-[var(--radius-sm)] border p-3"
                style={inputStyle}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase" style={{ color: "var(--text-muted)" }}>
                    {terms.plot_thread} Draft
                  </span>
                  {card.saved && (
                    <span className="rounded-[var(--radius-sm)] bg-emerald-900/40 px-2 py-0.5 text-[11px] text-emerald-300">
                      Saved
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  aria-label={`${terms.plot_thread} Title`}
                  value={card.data.title}
                  disabled={card.saved}
                  onChange={(e) =>
                    updateCard(setThreadCards, card.id, { title: e.target.value })
                  }
                  className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-sm font-medium"
                  style={inputStyle}
                />
                <textarea
                  aria-label={`${terms.plot_thread} Tensions`}
                  rows={2}
                  value={card.data.active_tensions}
                  disabled={card.saved}
                  onChange={(e) =>
                    updateCard(setThreadCards, card.id, {
                      active_tensions: e.target.value,
                    })
                  }
                  className="w-full rounded-[var(--radius-sm)] border p-1.5 text-xs"
                  style={inputStyle}
                />
                <CardFooter
                  card={card}
                  onSave={() =>
                    void saveCard(
                      setThreadCards,
                      card,
                      (data) => createPlotThread(campaignSlug, data),
                      terms.plot_thread
                    )
                  }
                  onRegenerate={() =>
                    void regenerateCard(
                      setThreadCards,
                      card.id,
                      {
                        include_npcs: false,
                        include_quests: false,
                        include_plot_threads: true,
                      },
                      (resp) => resp.plot_threads[0],
                      terms.plot_thread
                    )
                  }
                  onDiscard={() =>
                    setThreadCards((prev) => prev.filter((c) => c.id !== card.id))
                  }
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
