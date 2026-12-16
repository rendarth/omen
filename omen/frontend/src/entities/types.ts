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

export interface FormProps<F> {
  form: F;
  setField: <K extends keyof F>(key: K, value: F[K]) => void;
  ctx: EntityContext;
}

export interface DetailProps<D> {
  detail: D;
  ctx: EntityContext;
}
