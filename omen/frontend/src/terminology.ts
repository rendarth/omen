import { createContext, useContext } from "react";

export type CanonicalTermKey =
  | "campaign"
  | "dm"
  | "session"
  | "sessions"
  | "npc"
  | "npcs"
  | "pc"
  | "pcs"
  | "bestiary"
  | "encounter"
  | "encounters"
  | "plot_thread"
  | "plot_threads"
  | "quest"
  | "quests"
  | "adventure_rail"
  | "rulebooks";

const CANONICAL_GLOSSARY_TERMS: Record<CanonicalTermKey, string> = {
  campaign: "Campaign",
  dm: "Dungeon Master",
  session: "Session",
  sessions: "Sessions",
  npc: "NPC",
  npcs: "NPCs",
  pc: "PC",
  pcs: "PCs",
  bestiary: "Bestiary",
  encounter: "Encounter",
  encounters: "Encounters",
  plot_thread: "Plot Thread",
  plot_threads: "Plot Threads",
  quest: "Quest",
  quests: "Quests",
  adventure_rail: "Adventure Rail",
  rulebooks: "Rulebooks",
};

const SINGULAR_TO_PLURAL: Partial<Record<CanonicalTermKey, CanonicalTermKey>> = {
  session: "sessions",
  npc: "npcs",
  pc: "pcs",
  encounter: "encounters",
  plot_thread: "plot_threads",
  quest: "quests",
};

export function resolveTerm(
  terminology: Record<string, string> | null | undefined,
  key: CanonicalTermKey
): string {
  const custom = terminology?.[key]?.trim();
  if (custom) return custom;

  const pluralKey = SINGULAR_TO_PLURAL[key];
  if (pluralKey) {
    const customPlural = terminology?.[pluralKey]?.trim();
    if (customPlural) return customPlural;
  }

  return CANONICAL_GLOSSARY_TERMS[key];
}

export type Terms = Record<CanonicalTermKey, string>;

const TERM_KEYS = Object.keys(CANONICAL_GLOSSARY_TERMS) as CanonicalTermKey[];

/** Every term for a profile's terminology map, with canonical fallbacks. */
export function resolveTerms(
  terminology: Record<string, string> | null | undefined
): Terms {
  const terms = {} as Terms;
  for (const key of TERM_KEYS) terms[key] = resolveTerm(terminology, key);
  return terms;
}

/** Provided once by App from the active profile; defaults to canonical terms. */
export const TerminologyContext = createContext<Terms>(resolveTerms(null));

export function useTerms(): Terms {
  return useContext(TerminologyContext);
}
