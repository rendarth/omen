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

export function resolveTerm(
  terminology: Record<string, string> | null | undefined,
  key: CanonicalTermKey
): string {
  const custom = terminology?.[key]?.trim();
  if (custom) return custom;
  return CANONICAL_GLOSSARY_TERMS[key];
}
