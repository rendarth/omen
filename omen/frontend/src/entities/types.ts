import type { StatFieldSchema, SynthesisAgent, SynthesisRole } from "../api";
import type { Terms } from "../terminology";

export type EntityTab = "sessions" | "npcs" | "plot-threads" | "quests" | "pcs";

export interface EntityLabels {
  singular: string;
  plural: string;
}

/** Campaign-wide context every entity form and detail view may need. */
export interface EntityContext {
  campaignSlug: string;
  voiceProviders: string[];
  statSchema?: StatFieldSchema[];
  synthesisAgents?: SynthesisAgent[];
  campaignDefaultAgents?: Partial<Record<SynthesisRole, string>> | null;
  profileDefaultAgents?: Partial<Record<SynthesisRole, string>> | null;
  defaultSynthesisAgents?: Partial<Record<SynthesisRole, string>>;
}

export interface FormProps<F> {
  form: F;
  setField: <K extends keyof F>(key: K, value: F[K]) => void;
  ctx: EntityContext;
  /** Slug of the existing entity when editing, or null when creating. */
  editingSlug?: string | null;
}

export interface DetailProps<D> {
  detail: D;
  ctx: EntityContext;
  /** Optional callback invoked when the currently open entity is updated in place (e.g. appending DM Notes). */
  onDetailUpdated?: (detail: D) => void;
}

export function entityLabels(terms: Terms): Record<EntityTab, EntityLabels> {
  return {
    sessions: { singular: terms.session, plural: terms.sessions },
    npcs: { singular: terms.npc, plural: terms.npcs },
    "plot-threads": { singular: terms.plot_thread, plural: terms.plot_threads },
    quests: { singular: terms.quest, plural: terms.quests },
    pcs: { singular: terms.pc, plural: terms.pcs },
  };
}
