import type {
  NPCWriteInput,
  PlotThreadWriteInput,
  QuestWriteInput,
} from "../api";
import { INPUT_STYLE, PRIMARY_BTN_STYLE } from "./ui";
import { useTerms } from "../terminology";

export interface DraftItem<T> {
  id?: string;
  data: T;
  saved: boolean;
  saving?: boolean;
  regenerating?: boolean;
  error?: string | null;
}

export interface StarterDraftCardsProps {
  npcs: Array<DraftItem<NPCWriteInput>>;
  quests: Array<DraftItem<QuestWriteInput>>;
  threads: Array<DraftItem<PlotThreadWriteInput>>;
  onUpdateNpc: (index: number, patch: Partial<NPCWriteInput>) => void;
  onSaveNpc: (index: number) => void | Promise<void>;
  onRegenerateNpc?: (index: number) => void | Promise<void>;
  onDiscardNpc?: (index: number) => void;
  onUpdateQuest: (index: number, patch: Partial<QuestWriteInput>) => void;
  onSaveQuest: (index: number) => void | Promise<void>;
  onRegenerateQuest?: (index: number) => void | Promise<void>;
  onDiscardQuest?: (index: number) => void;
  onUpdateThread: (index: number, patch: Partial<PlotThreadWriteInput>) => void;
  onSaveThread: (index: number) => void | Promise<void>;
  onRegenerateThread?: (index: number) => void | Promise<void>;
  onDiscardThread?: (index: number) => void;
}

function CardActions({
  item,
  onSave,
  onRegenerate,
  onDiscard,
}: {
  item: DraftItem<unknown>;
  onSave: () => void;
  onRegenerate?: () => void;
  onDiscard?: () => void;
}) {
  const busy = Boolean(item.saving || item.regenerating);
  return (
    <>
      {item.error && <p className="text-xs text-red-400">{item.error}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-action="save"
          disabled={item.saved || busy}
          onClick={onSave}
          className="rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium"
          style={PRIMARY_BTN_STYLE}
        >
          {item.saved ? "Saved" : item.saving ? "Saving..." : "Save"}
        </button>
        {onRegenerate && (
          <button
            type="button"
            data-action="regenerate"
            disabled={item.saved || busy}
            onClick={onRegenerate}
            className="rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs"
            style={INPUT_STYLE}
          >
            {item.regenerating ? "Regenerating..." : "Regenerate"}
          </button>
        )}
        {onDiscard && (
          <button
            type="button"
            data-action="discard"
            disabled={item.saved || Boolean(item.saving)}
            onClick={onDiscard}
            className="rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs"
            style={INPUT_STYLE}
          >
            Discard
          </button>
        )}
      </div>
    </>
  );
}

export function StarterDraftCards({
  npcs,
  quests,
  threads,
  onUpdateNpc,
  onSaveNpc,
  onRegenerateNpc,
  onDiscardNpc,
  onUpdateQuest,
  onSaveQuest,
  onRegenerateQuest,
  onDiscardQuest,
  onUpdateThread,
  onSaveThread,
  onRegenerateThread,
  onDiscardThread,
}: StarterDraftCardsProps) {
  const terms = useTerms();

  return (
    <>
      {npcs.length > 0 && (
        <div className="space-y-2">
          <h3
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Starter {terms.npcs}
          </h3>
          <div className="grid gap-3 md:grid-cols-2">
            {npcs.map((item, idx) => (
              <div
                key={item.id ?? idx}
                data-testid="starter-card-npc"
                className="space-y-2 rounded-[var(--radius-sm)] border p-3 text-xs"
                style={INPUT_STYLE}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {terms.npc} Draft
                  </span>
                  {item.saved && (
                    <span className="rounded-[var(--radius-sm)] bg-emerald-900/40 px-2 py-0.5 text-[11px] text-emerald-300">
                      Saved
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  aria-label={`${terms.npc} Name`}
                  value={item.data.name}
                  disabled={item.saved}
                  onChange={(e) => onUpdateNpc(idx, { name: e.target.value })}
                  className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-sm font-medium"
                  style={INPUT_STYLE}
                />
                <input
                  type="text"
                  aria-label={`${terms.npc} Role`}
                  value={item.data.role ?? ""}
                  disabled={item.saved}
                  placeholder="Role"
                  onChange={(e) => onUpdateNpc(idx, { role: e.target.value })}
                  className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-xs"
                  style={INPUT_STYLE}
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    aria-label={`${terms.npc} Disposition`}
                    value={item.data.disposition ?? ""}
                    disabled={item.saved}
                    placeholder="Disposition"
                    onChange={(e) =>
                      onUpdateNpc(idx, { disposition: e.target.value || null })
                    }
                    className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-xs"
                    style={INPUT_STYLE}
                  />
                  <input
                    type="text"
                    aria-label={`${terms.npc} Resistance`}
                    value={item.data.resistance ?? ""}
                    disabled={item.saved}
                    placeholder="Resistance"
                    onChange={(e) =>
                      onUpdateNpc(idx, { resistance: e.target.value || null })
                    }
                    className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-xs"
                    style={INPUT_STYLE}
                  />
                </div>
                <textarea
                  rows={2}
                  aria-label={`${terms.npc} Public Knowledge`}
                  value={item.data.public_knowledge ?? ""}
                  disabled={item.saved}
                  onChange={(e) =>
                    onUpdateNpc(idx, { public_knowledge: e.target.value })
                  }
                  className="w-full rounded-[var(--radius-sm)] border p-1.5 text-xs"
                  style={INPUT_STYLE}
                />
                <CardActions
                  item={item}
                  onSave={() => void onSaveNpc(idx)}
                  onRegenerate={
                    onRegenerateNpc ? () => void onRegenerateNpc(idx) : undefined
                  }
                  onDiscard={onDiscardNpc ? () => onDiscardNpc(idx) : undefined}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {quests.length > 0 && (
        <div className="space-y-2">
          <h3
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Starter {terms.quests}
          </h3>
          <div className="grid gap-3 md:grid-cols-2">
            {quests.map((item, idx) => (
              <div
                key={item.id ?? idx}
                data-testid="starter-card-quest"
                className="space-y-2 rounded-[var(--radius-sm)] border p-3 text-xs"
                style={INPUT_STYLE}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {terms.quest} Draft
                  </span>
                  {item.saved && (
                    <span className="rounded-[var(--radius-sm)] bg-emerald-900/40 px-2 py-0.5 text-[11px] text-emerald-300">
                      Saved
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  aria-label={`${terms.quest} Title`}
                  value={item.data.title}
                  disabled={item.saved}
                  onChange={(e) => onUpdateQuest(idx, { title: e.target.value })}
                  className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-sm font-medium"
                  style={INPUT_STYLE}
                />
                <input
                  type="text"
                  aria-label={`${terms.quest} Giver`}
                  value={item.data.quest_giver ?? ""}
                  disabled={item.saved}
                  placeholder={`${terms.quest} Giver`}
                  onChange={(e) =>
                    onUpdateQuest(idx, { quest_giver: e.target.value })
                  }
                  className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-xs"
                  style={INPUT_STYLE}
                />
                <textarea
                  rows={2}
                  aria-label={`${terms.quest} Objective`}
                  value={item.data.objective ?? ""}
                  disabled={item.saved}
                  onChange={(e) =>
                    onUpdateQuest(idx, { objective: e.target.value })
                  }
                  className="w-full rounded-[var(--radius-sm)] border p-1.5 text-xs"
                  style={INPUT_STYLE}
                />
                <CardActions
                  item={item}
                  onSave={() => void onSaveQuest(idx)}
                  onRegenerate={
                    onRegenerateQuest
                      ? () => void onRegenerateQuest(idx)
                      : undefined
                  }
                  onDiscard={
                    onDiscardQuest ? () => onDiscardQuest(idx) : undefined
                  }
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {threads.length > 0 && (
        <div className="space-y-2">
          <h3
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Starter {terms.plot_threads}
          </h3>
          <div className="grid gap-3 md:grid-cols-2">
            {threads.map((item, idx) => (
              <div
                key={item.id ?? idx}
                data-testid="starter-card-plot-thread"
                className="space-y-2 rounded-[var(--radius-sm)] border p-3 text-xs"
                style={INPUT_STYLE}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {terms.plot_thread} Draft
                  </span>
                  {item.saved && (
                    <span className="rounded-[var(--radius-sm)] bg-emerald-900/40 px-2 py-0.5 text-[11px] text-emerald-300">
                      Saved
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  aria-label={`${terms.plot_thread} Title`}
                  value={item.data.title}
                  disabled={item.saved}
                  onChange={(e) => onUpdateThread(idx, { title: e.target.value })}
                  className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-sm font-medium"
                  style={INPUT_STYLE}
                />
                <textarea
                  rows={2}
                  aria-label={`${terms.plot_thread} Tensions`}
                  value={item.data.active_tensions ?? ""}
                  disabled={item.saved}
                  onChange={(e) =>
                    onUpdateThread(idx, { active_tensions: e.target.value })
                  }
                  className="w-full rounded-[var(--radius-sm)] border p-1.5 text-xs"
                  style={INPUT_STYLE}
                />
                <CardActions
                  item={item}
                  onSave={() => void onSaveThread(idx)}
                  onRegenerate={
                    onRegenerateThread
                      ? () => void onRegenerateThread(idx)
                      : undefined
                  }
                  onDiscard={
                    onDiscardThread ? () => onDiscardThread(idx) : undefined
                  }
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
