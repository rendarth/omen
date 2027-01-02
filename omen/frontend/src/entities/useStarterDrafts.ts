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
import type { DraftItem } from "./StarterDraftCards";

let nextDraftId = 1;
function makeDraft<T>(data: T): DraftItem<T> {
  return {
    id: `draft-${nextDraftId++}`,
    data,
    saved: false,
    saving: false,
    regenerating: false,
    error: null,
  };
}

export interface RegenerateOptions {
  prompt?: string;
  agentId?: string;
}

export function useStarterDrafts(
  campaignSlug: string,
  options?: { onError?: (message: string) => void }
) {
  const terms = useTerms();
  const [npcs, setNpcs] = useState<DraftItem<NPCWriteInput>[]>([]);
  const [quests, setQuests] = useState<DraftItem<QuestWriteInput>[]>([]);
  const [threads, setThreads] = useState<DraftItem<PlotThreadWriteInput>[]>([]);

  function setFromResponse(resp: StarterContentResponse) {
    setNpcs(resp.npcs.map(makeDraft));
    setQuests(resp.quests.map(makeDraft));
    setThreads(resp.plot_threads.map(makeDraft));
  }

  function updateItem<T>(
    setter: Dispatch<SetStateAction<DraftItem<T>[]>>,
    index: number,
    patch: Partial<T>
  ) {
    setter((prev) =>
      prev.map((item, i) =>
        i === index ? { ...item, data: { ...item.data, ...patch } } : item
      )
    );
  }

  async function saveItem<T>(
    setter: Dispatch<SetStateAction<DraftItem<T>[]>>,
    items: DraftItem<T>[],
    index: number,
    persist: (data: T) => Promise<unknown>,
    entityLabel: string
  ) {
    const item = items[index];
    if (!item) return;
    setter((prev) =>
      prev.map((c) =>
        c.id === item.id ? { ...c, saving: true, error: null } : c
      )
    );
    try {
      await persist(item.data);
      setter((prev) =>
        prev.map((c) =>
          c.id === item.id ? { ...c, saving: false, saved: true } : c
        )
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : `Failed to save ${entityLabel}.`;
      setter((prev) =>
        prev.map((c) =>
          c.id === item.id ? { ...c, saving: false, error: message } : c
        )
      );
      options?.onError?.(message);
    }
  }

  async function regenerateItem<T>(
    setter: Dispatch<SetStateAction<DraftItem<T>[]>>,
    items: DraftItem<T>[],
    index: number,
    flags: Pick<
      StarterContentRequest,
      "include_npcs" | "include_quests" | "include_plot_threads"
    >,
    extract: (resp: StarterContentResponse) => T | undefined,
    entityLabel: string,
    regenOpts?: RegenerateOptions
  ) {
    const item = items[index];
    if (!item) return;
    setter((prev) =>
      prev.map((c) =>
        c.id === item.id ? { ...c, regenerating: true, error: null } : c
      )
    );
    try {
      const resp = await generateStarterContent(campaignSlug, {
        ...flags,
        prompt: regenOpts?.prompt?.trim() || undefined,
        agent_id: regenOpts?.agentId || undefined,
      });
      const replacement = extract(resp);
      setter((prev) =>
        prev.map((c) =>
          c.id === item.id
            ? { ...c, data: replacement ?? c.data, regenerating: false }
            : c
        )
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : `Failed to regenerate ${entityLabel}.`;
      setter((prev) =>
        prev.map((c) =>
          c.id === item.id ? { ...c, regenerating: false, error: message } : c
        )
      );
      options?.onError?.(message);
    }
  }

  function discardItem<T>(
    setter: Dispatch<SetStateAction<DraftItem<T>[]>>,
    index: number
  ) {
    setter((prev) => prev.filter((_, i) => i !== index));
  }

  return {
    npcs,
    quests,
    threads,
    setFromResponse,
    updateNpc: (idx: number, patch: Partial<NPCWriteInput>) =>
      updateItem(setNpcs, idx, patch),
    saveNpc: (idx: number) =>
      saveItem(
        setNpcs,
        npcs,
        idx,
        (data) => createNPC(campaignSlug, data),
        terms.npc
      ),
    regenerateNpc: (idx: number, regenOpts?: RegenerateOptions) =>
      regenerateItem(
        setNpcs,
        npcs,
        idx,
        {
          include_npcs: true,
          include_quests: false,
          include_plot_threads: false,
        },
        (resp) => resp.npcs[0],
        terms.npc,
        regenOpts
      ),
    discardNpc: (idx: number) => discardItem(setNpcs, idx),
    updateQuest: (idx: number, patch: Partial<QuestWriteInput>) =>
      updateItem(setQuests, idx, patch),
    saveQuest: (idx: number) =>
      saveItem(
        setQuests,
        quests,
        idx,
        (data) => createQuest(campaignSlug, data),
        terms.quest
      ),
    regenerateQuest: (idx: number, regenOpts?: RegenerateOptions) =>
      regenerateItem(
        setQuests,
        quests,
        idx,
        {
          include_npcs: false,
          include_quests: true,
          include_plot_threads: false,
        },
        (resp) => resp.quests[0],
        terms.quest,
        regenOpts
      ),
    discardQuest: (idx: number) => discardItem(setQuests, idx),
    updateThread: (idx: number, patch: Partial<PlotThreadWriteInput>) =>
      updateItem(setThreads, idx, patch),
    saveThread: (idx: number) =>
      saveItem(
        setThreads,
        threads,
        idx,
        (data) => createPlotThread(campaignSlug, data),
        terms.plot_thread
      ),
    regenerateThread: (idx: number, regenOpts?: RegenerateOptions) =>
      regenerateItem(
        setThreads,
        threads,
        idx,
        {
          include_npcs: false,
          include_quests: false,
          include_plot_threads: true,
        },
        (resp) => resp.plot_threads[0],
        terms.plot_thread,
        regenOpts
      ),
    discardThread: (idx: number) => discardItem(setThreads, idx),
  };
}
