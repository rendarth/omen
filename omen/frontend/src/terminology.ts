export type CanonicalTermKey =
  | "campaign"
  | "dm"
  | "session"
  | "sessions"
  | "npc"
  | "npcs"
  | "plot_thread"
  | "plot_threads"
  | "rulebooks";

const CANONICAL_GLOSSARY_TERMS: Record<CanonicalTermKey, string> = {
  campaign: "Campaign",
  dm: "Dungeon Master",
  session: "Session",
  sessions: "Sessions",
  npc: "NPC",
  npcs: "NPCs",
  plot_thread: "Plot Thread",
  plot_threads: "Plot Threads",
  rulebooks: "Rulebooks",
};

const SINGULAR_TO_PLURAL: Partial<Record<CanonicalTermKey, CanonicalTermKey>> = {
  session: "sessions",
  npc: "npcs",
  plot_thread: "plot_threads",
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
