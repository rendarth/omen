import type {
  BestiaryEntryDetail,
  NPCSummary,
  PCSummary,
  PlotThreadSummary,
  QuestSummary,
  SessionSummary,
} from "../api";
import type { Terms } from "../terminology";
import type { WorkspaceSection } from "./useCampaignWorkspace";

export type PaletteItemAction =
  | { type: "toggle-live" }
  | { type: "toggle-sidebar" }
  | { type: "open-synthesis" }
  | { type: "open-create"; kind: "npc" | "pc" | "plot-thread" | "quest" | "session" }
  | { type: "toggle-dice" }
  | { type: "open-shortcuts" }
  | {
      type: "navigate";
      section: WorkspaceSection;
      sessionSlug?: string;
      entitySlug?: string;
    };

export interface PaletteItem {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  shortcut?: string;
  previewSummary: string;
  previewMeta?: string[];
  action: PaletteItemAction;
}

export interface ShortcutEntry {
  id: string;
  keys: string[];
  label: string;
  scope: "Global" | "Prose-Safe" | "Layered Esc";
  description: string;
}

export function buildShortcutEntries(terms: Terms): ShortcutEntry[] {
  return [
    {
      id: "sc-palette",
      keys: ["⌘", "K"],
      label: "Command Palette",
      scope: "Global",
      description: `Jump to views, all 6 ${terms.campaign.toLowerCase()} entity types, core actions, or roll dice inline.`,
    },
    {
      id: "sc-live",
      keys: ["⌘", "⇧", "L"],
      label: "Toggle Live Mode",
      scope: "Global",
      description: `Switch between ${terms.campaign} Prep and Live ${terms.session} mode.`,
    },
    {
      id: "sc-sidebar",
      keys: ["⌘", "\\"],
      label: "Toggle Sidebar",
      scope: "Global",
      description: "Collapse or expand the left workflow navigation rail.",
    },
    {
      id: "sc-help",
      keys: ["⌘", "/"],
      label: "Keyboard Shortcuts",
      scope: "Global",
      description: "Open or close this keyboard shortcut reference.",
    },
    {
      id: "sc-prose",
      keys: ["⌘", "B / I / Z / C / V / A"],
      label: "Native Prose Editing",
      scope: "Prose-Safe",
      description:
        "Never hijacked; single-key shortcuts are intentionally omitted so typing stays safe.",
    },
    {
      id: "sc-esc",
      keys: ["Esc"],
      label: "Layered Dismiss",
      scope: "Layered Esc",
      description:
        "Closes one layer at a time: Command Palette → Modal/Menu → Right Drawer → Blur Prose Editor.",
    },
  ];
}

/**
 * Recognizes dice expressions typed into the Command Palette, such as
 * `roll 2d6+3`, `/roll 1d20`, `r 4d6dl1`, or bare `2d6+3` / `2d20kh1`.
 * Returns the normalized dice expression string, or null if not a dice query.
 */
export function parseDiceQuery(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/^\/?(roll|r)\s+/i, "");
  const match = cleaned.match(
    /^(\d{1,2})d(\d{1,3})(?:(kh|kl|dh|dl)(\d{1,2}))?\s*([+-]\s*\d{1,3})?$/i
  );
  if (!match) return null;

  const count = Math.min(100, Math.max(1, parseInt(match[1], 10)));
  const sides = Math.min(1000, Math.max(2, parseInt(match[2], 10)));
  const keepDrop = match[3] && match[4] ? `${match[3].toLowerCase()}${match[4]}` : "";
  const modRaw = match[5] ? match[5].replace(/\s+/g, "") : "";
  return `${count}d${sides}${keepDrop}${modRaw}`;
}

export interface BuildPaletteParams {
  hasActiveCampaign: boolean;
  campaignName?: string;
  liveMode: boolean;
  terms: Terms;
  sessions: SessionSummary[];
  npcs: NPCSummary[];
  pcs: PCSummary[];
  threads: PlotThreadSummary[];
  quests: QuestSummary[];
  bestiary: BestiaryEntryDetail[];
}

export function buildPaletteItems(params: BuildPaletteParams): PaletteItem[] {
  const {
    hasActiveCampaign,
    campaignName,
    liveMode,
    terms,
    sessions,
    npcs,
    pcs,
    threads,
    quests,
    bestiary,
  } = params;

  const items: PaletteItem[] = [
    {
      id: "act-live",
      title: "Toggle Live Mode",
      subtitle: liveMode
        ? `Switch back to ${terms.campaign} Prep mode`
        : `Switch to Live ${terms.session} mode`,
      category: "Action",
      shortcut: "⌘⇧L",
      previewSummary: `Switches between ${terms.campaign} Prep and Live ${terms.session} mode without leaving your current workspace.`,
      previewMeta: ["Global shortcut: Cmd/Ctrl+Shift+L", "Safe while editing prose"],
      action: { type: "toggle-live" },
    },
    {
      id: "act-sidebar",
      title: "Toggle Sidebar",
      subtitle: "Collapse or expand the left navigation rail",
      category: "Action",
      shortcut: "⌘\\",
      previewSummary: `Frees horizontal canvas width for dense stat-blocks, ${terms.encounter.toLowerCase()} sheets, and live ${terms.session.toLowerCase()} prose.`,
      previewMeta: ["Global shortcut: Cmd/Ctrl+\\"],
      action: { type: "toggle-sidebar" },
    },
    ...(hasActiveCampaign
      ? [
          {
            id: "act-synthesis",
            title: `Open ${terms.dm} Synthesis`,
            subtitle: "Contextual AI drafting & beat coaching in Right Drawer",
            category: "Action",
            previewSummary: `Opens the unified ${terms.dm} Synthesis drawer scoped to your active ${terms.session} or entity.`,
            previewMeta: ["Right Drawer", campaignName ?? terms.campaign],
            action: { type: "open-synthesis" as const },
          },
          {
            id: "act-create-npc",
            title: `Create New ${terms.npc}`,
            subtitle: "Open Structured Create in Right Drawer",
            category: "Action",
            previewSummary: `Opens a lightweight ${terms.npc} creation form in the Right Drawer without leaving your active view.`,
            previewMeta: ["Right Drawer", `Category: ${terms.npc}`],
            action: { type: "open-create" as const, kind: "npc" as const },
          },
        ]
      : []),
    {
      id: "act-dice",
      title: "Toggle Dice Roller",
      subtitle: "Open or close the floating Dice Roller dock",
      category: "Action",
      previewSummary: `Expands the bottom-right floating Dice Roller for quick expressions and ${terms.session.toLowerCase()} roll history.`,
      previewMeta: ["Floating Dock", "Tip: Type 'roll 2d6+3' right here"],
      action: { type: "toggle-dice" },
    },
    {
      id: "act-shortcuts",
      title: "Keyboard Shortcuts",
      subtitle: "View global shortcuts & layered Esc order",
      category: "Action",
      shortcut: "⌘/",
      previewSummary:
        "Displays all modifier-safe global shortcuts, prose-safe guarantees, and the 4-tier Esc dismiss order.",
      previewMeta: ["Global shortcut: Cmd/Ctrl+/"],
      action: { type: "open-shortcuts" },
    },
  ];

  if (hasActiveCampaign) {
    items.push(
      {
        id: "view-overview",
        title: "Overview",
        subtitle: `${campaignName ?? terms.campaign} overview & brief`,
        category: "View",
        previewSummary: `View and edit the ${terms.campaign} overview, description, and default synthesis agents.`,
        previewMeta: ["Play", campaignName ?? terms.campaign],
        action: { type: "navigate", section: "overview" },
      },
      {
        id: "view-sessions",
        title: terms.sessions,
        subtitle: `${terms.session} workspace, beats & live reference desk`,
        category: "View",
        previewSummary: `Open ${terms.sessions} to prep or run live ${terms.session.toLowerCase()} beats with Spoiler Gates and Reference Desk.`,
        previewMeta: [`${sessions.length} ${terms.sessions}`],
        action: { type: "navigate", section: "sessions" },
      },
      {
        id: "view-npcs",
        title: terms.npcs,
        subtitle: `Split Ledger & Folio for ${terms.npcs}`,
        category: "View",
        previewSummary: `Browse, edit, and run voice/dialogue synthesis for ${terms.npcs}.`,
        previewMeta: [`${npcs.length} ${terms.npcs}`],
        action: { type: "navigate", section: "npcs" },
      },
      {
        id: "view-pcs",
        title: terms.pcs,
        subtitle: `Party roster & character sheets (${terms.pcs})`,
        category: "View",
        previewSummary: `Inspect ${terms.pcs} stats, abilities, and party notes.`,
        previewMeta: [`${pcs.length} ${terms.pcs}`],
        action: { type: "navigate", section: "pcs" },
      },
      {
        id: "view-threads",
        title: terms.plot_threads,
        subtitle: `Active arcs, clues & ${terms.plot_threads}`,
        category: "View",
        previewSummary: `Track ongoing ${terms.plot_threads}, hooks, and ${terms.campaign.toLowerCase()} arcs.`,
        previewMeta: [`${threads.length} ${terms.plot_threads}`],
        action: { type: "navigate", section: "threads" },
      },
      {
        id: "view-quests",
        title: terms.quests,
        subtitle: `Objectives, patrons & ${terms.quests}`,
        category: "View",
        previewSummary: `Manage ${terms.quests}, objectives, and rewards.`,
        previewMeta: [`${quests.length} ${terms.quests}`],
        action: { type: "navigate", section: "quests" },
      },
      {
        id: "view-bestiary",
        title: terms.bestiary,
        subtitle: `Monster stat-blocks & ${terms.bestiary}`,
        category: "View",
        previewSummary: `Browse and create ${terms.bestiary} stat-blocks ready for ${terms.encounters.toLowerCase()}.`,
        previewMeta: [`${bestiary.length} entries`],
        action: { type: "navigate", section: "bestiary" },
      },
      {
        id: "view-encounters",
        title: terms.encounters,
        subtitle: `Initiative tracker & combat ${terms.encounters.toLowerCase()}`,
        category: "View",
        previewSummary: `Run ${terms.encounters} with initiative tracking and combatant cards.`,
        previewMeta: ["Play"],
        action: { type: "navigate", section: "encounters" },
      },
      {
        id: "view-rail",
        title: terms.adventure_rail,
        subtitle: "Beat sequence & pacing rail",
        category: "View",
        previewSummary: `Organize beats and scene pacing along the ${terms.adventure_rail}.`,
        previewMeta: ["Play"],
        action: { type: "navigate", section: "rail" },
      },
      {
        id: "view-adhoc",
        title: "Ad-Hoc Rolling",
        subtitle: "Roll tables & improvisation prompts",
        category: "View",
        previewSummary: "Roll on system profile tables and generate ad-hoc prompts.",
        previewMeta: ["Play"],
        action: { type: "navigate", section: "adhoc" },
      },
      {
        id: "view-profile",
        title: "System Profile",
        subtitle: "Active ruleset theme, terminology & templates",
        category: "View",
        previewSummary: `Inspect or switch the active System Profile for this ${terms.campaign.toLowerCase()}.`,
        previewMeta: ["Reference"],
        action: { type: "navigate", section: "profile" },
      }
    );
  }

  items.push(
    {
      id: "view-sourcebooks",
      title: "Sourcebook Library",
      subtitle: "Uploaded PDFs, SRD rules & indexed lore",
      category: "View",
      previewSummary: `Browse and ingest ${terms.campaign.toLowerCase()} sourcebooks and indexed reference material.`,
      previewMeta: ["Reference"],
      action: { type: "navigate", section: "sourcebooks" },
    },
    {
      id: "view-ollama",
      title: "Local Models",
      subtitle: "Manage local Ollama models",
      category: "View",
      previewSummary: "Inspect, pull, and configure local Ollama models for synthesis.",
      previewMeta: ["Reference"],
      action: { type: "navigate", section: "ollama" },
    },
    {
      id: "view-settings",
      title: "Settings",
      subtitle: "LLM providers, TTS voices & app preferences",
      category: "View",
      previewSummary: "Configure LLM providers, TTS voices, and workspace settings.",
      previewMeta: ["Global"],
      action: { type: "navigate", section: "settings" },
    }
  );

  for (const s of sessions) {
    const numLabel =
      s.session_number != null
        ? `${terms.session} #${s.session_number}`
        : terms.session;
    items.push({
      id: `ent-session-${s.slug}`,
      title: s.title,
      subtitle: numLabel,
      category: terms.session,
      previewSummary: `${terms.session} "${s.title}" in ${campaignName ?? terms.campaign}. Visibility: ${s.visibility}. Slug: ${s.slug}. Press Enter to open in the ${terms.sessions} workspace.`,
      previewMeta: [
        terms.session,
        ...(s.session_number != null ? [`#${s.session_number}`] : []),
        s.visibility,
      ],
      action: {
        type: "navigate",
        section: "sessions",
        sessionSlug: s.slug,
        entitySlug: s.slug,
      },
    });
  }

  for (const n of npcs) {
    const traits = [n.disposition, n.resistance ? `res: ${n.resistance}` : ""]
      .filter(Boolean)
      .join(" · ");
    items.push({
      id: `ent-npc-${n.slug}`,
      title: n.name,
      subtitle: n.role ? `${terms.npc} · ${n.role}` : terms.npc,
      category: terms.npc,
      previewSummary: `${n.name}${n.role ? ` (${n.role})` : ""} — ${terms.npc} in ${campaignName ?? terms.campaign}.${traits ? ` Posture: ${traits}.` : ""} Visibility: ${n.visibility}.`,
      previewMeta: [
        terms.npc,
        ...(n.role ? [n.role] : []),
        ...(n.disposition ? [n.disposition] : []),
        n.visibility,
      ],
      action: { type: "navigate", section: "npcs", entitySlug: n.slug },
    });
  }

  for (const p of pcs) {
    const details = [
      p.level != null ? `Lvl ${p.level}` : "",
      p.hp_current != null && p.hp_max != null ? `HP ${p.hp_current}/${p.hp_max}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    items.push({
      id: `ent-pc-${p.slug}`,
      title: p.name,
      subtitle: details || terms.pc,
      category: terms.pc,
      previewSummary: `${p.name}${details ? ` — ${details}` : ""} (${terms.pc} in ${campaignName ?? terms.campaign}).`,
      previewMeta: [
        terms.pc,
        ...(p.level != null ? [`Lvl ${p.level}`] : []),
        ...(p.active ? ["Active"] : ["Inactive"]),
      ],
      action: { type: "navigate", section: "pcs", entitySlug: p.slug },
    });
  }

  for (const t of threads) {
    items.push({
      id: `ent-thread-${t.slug}`,
      title: t.title,
      subtitle: `${terms.plot_thread}${t.status ? ` · ${t.status}` : ""}`,
      category: terms.plot_thread,
      previewSummary: `${terms.plot_thread} "${t.title}"${t.status ? ` (${t.status})` : ""} in ${campaignName ?? terms.campaign}. Visibility: ${t.visibility}.`,
      previewMeta: [
        terms.plot_thread,
        ...(t.status ? [t.status] : []),
        t.visibility,
      ],
      action: { type: "navigate", section: "threads", entitySlug: t.slug },
    });
  }

  for (const q of quests) {
    items.push({
      id: `ent-quest-${q.slug}`,
      title: q.title,
      subtitle: `${terms.quest}${q.status ? ` · ${q.status}` : ""}`,
      category: terms.quest,
      previewSummary: `${terms.quest} "${q.title}"${q.status ? ` (${q.status})` : ""}${q.quest_giver ? ` — Patron: ${q.quest_giver}` : ""}. Visibility: ${q.visibility}.`,
      previewMeta: [
        terms.quest,
        ...(q.status ? [q.status] : []),
        ...(q.quest_giver ? [q.quest_giver] : []),
        q.visibility,
      ],
      action: { type: "navigate", section: "quests", entitySlug: q.slug },
    });
  }

  for (const b of bestiary) {
    const stats = [
      b.role || "",
      `Threat ${b.threat_value}`,
      b.defense != null ? `DEF ${b.defense}` : "",
      `HP ${b.max_hp}`,
    ]
      .filter(Boolean)
      .join(" · ");
    items.push({
      id: `ent-bestiary-${b.id}`,
      title: b.name,
      subtitle: stats || terms.bestiary,
      category: terms.bestiary,
      previewSummary: `${b.name}${stats ? ` (${stats})` : ""} — ${terms.bestiary} entry.`,
      previewMeta: [
        terms.bestiary,
        `Threat ${b.threat_value}`,
        `HP ${b.max_hp}`,
      ],
      action: { type: "navigate", section: "bestiary", entitySlug: b.slug },
    });
  }

  return items;
}

export function filterPaletteItems(
  items: PaletteItem[],
  query: string
): PaletteItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter(
    (item) =>
      item.title.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.previewSummary.toLowerCase().includes(q)
  );
}
