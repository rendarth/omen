import type { Terms } from "../terminology";

export type EntityTab = "sessions" | "npcs" | "plot-threads";

export interface EntityLabels {
  singular: string;
  plural: string;
}

/** Campaign-wide context every entity form and detail view may need. */
export interface EntityContext {
  campaignSlug: string;
  labels: Record<EntityTab, EntityLabels>;
  voiceProviders: string[];
}

/** What the panel supplies; the workspace adds the labels from `useTerms()`. */
export type EntityContextInput = Omit<EntityContext, "labels">;

export interface FormProps<F> {
  form: F;
  setField: <K extends keyof F>(key: K, value: F[K]) => void;
  ctx: EntityContext;
}

export interface DetailProps<D> {
  detail: D;
  ctx: EntityContext;
}

export function entityLabels(terms: Terms): Record<EntityTab, EntityLabels> {
  return {
    sessions: { singular: terms.session, plural: terms.sessions },
    npcs: { singular: terms.npc, plural: terms.npcs },
    "plot-threads": { singular: terms.plot_thread, plural: terms.plot_threads },
  };
}
