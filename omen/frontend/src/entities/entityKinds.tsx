import type { ComponentType } from "react";
import {
  NPCDetail,
  NPCSummary,
  PCDetail,
  PCSummary,
  PlotThreadDetail,
  PlotThreadSummary,
  QuestDetail,
  QuestSummary,
  SessionDetail,
  SessionSummary,
  createNPC,
  createPC,
  createPlotThread,
  createQuest,
  createSession,
  deleteNPC,
  deletePC,
  deletePlotThread,
  deleteQuest,
  deleteSession,
  getNPC,
  getPC,
  getPlotThread,
  getQuest,
  getSession,
  listNPCs,
  listPCs,
  listPlotThreads,
  listQuests,
  listSessions,
  updateNPC,
  updatePC,
  updatePlotThread,
  updateQuest,
  updateSession,
} from "../api";
import {
  NpcFields,
  NpcForm,
  QuestFields,
  QuestForm,
  SessionFields,
  SessionForm,
  ThreadFields,
  ThreadForm,
} from "./EntityForms";
import { NpcView, QuestView, SessionView, ThreadView } from "./EntityDetails";
import { PCFields, PCForm, PCView } from "./PCCharacterSheet";
import type { DetailProps, EntityTab, FormProps } from "./types";

export interface ListItemView {
  title: string;
  subtitle: string;
  isDmOnly: boolean;
}

/**
 * Everything the generic workspace needs to know about one kind of entity:
 * how to talk to the API, how to map between a detail and its form, and which
 * components render the form fields and the read-only view.
 */
export interface EntityKind<
  S extends { slug: string },
  D extends { slug: string; visibility?: string; markdown: string },
  F,
> {
  tab: EntityTab;
  list(campaign: string): Promise<S[]>;
  get(campaign: string, slug: string): Promise<D>;
  remove(campaign: string, slug: string): Promise<void>;
  /** Create when `editingSlug` is null, otherwise update. */
  save(campaign: string, form: F, editingSlug: string | null): Promise<D>;
  emptyForm(existing: S[]): F;
  toForm(detail: D): F;
  heading(detail: D): string;
  listItem(summary: S): ListItemView;
  Fields: ComponentType<FormProps<F>>;
  View: ComponentType<DetailProps<D>>;
}

function nextSessionNumber(sessions: SessionSummary[]): number {
  return (
    sessions.reduce((max, s) => Math.max(max, s.session_number ?? 0), 0) + 1
  );
}

export const sessionKind: EntityKind<SessionSummary, SessionDetail, SessionForm> = {
  tab: "sessions",
  list: listSessions,
  get: getSession,
  remove: deleteSession,
  async save(campaign, form, editingSlug) {
    const parsedNum = form.number.trim()
      ? Number.parseInt(form.number.trim(), 10)
      : null;
    const payload = {
      title: form.title.trim(),
      session_number: Number.isNaN(parsedNum) ? null : parsedNum,
      visibility: form.visibility,
      tone_override: form.toneOverride
        ? {
            tags: form.toneOverride.tags,
            vibe_note: form.toneOverride.vibe_note.trim(),
          }
        : null,
      prep: form.prep,
      play_log: form.playLog,
      recap: form.recap,
      dm_only_notes: form.dmOnly,
    };
    return editingSlug === null
      ? createSession(campaign, payload)
      : updateSession(campaign, editingSlug, payload);
  },
  emptyForm: (existing) => ({
    title: "",
    number: String(nextSessionNumber(existing)),
    visibility: "public",
    toneOverride: null,
    prep: "",
    playLog: "",
    recap: "",
    dmOnly: "",
  }),
  toForm: (d) => ({
    title: d.title,
    number: d.session_number !== null ? String(d.session_number) : "",
    visibility: d.visibility,
    toneOverride: d.tone_override ?? null,
    prep: d.prep,
    playLog: d.play_log,
    recap: d.recap,
    dmOnly: d.dm_only_notes,
  }),
  heading: (d) => d.title,
  listItem: (s) => ({
    title: s.title,
    subtitle: `${s.session_number !== null ? `#${s.session_number} · ` : ""}${s.slug}.md`,
    isDmOnly: s.visibility === "dm-only",
  }),
  Fields: SessionFields,
  View: SessionView,
};

export const npcKind: EntityKind<NPCSummary, NPCDetail, NpcForm> = {
  tab: "npcs",
  list: listNPCs,
  get: getNPC,
  remove: deleteNPC,
  async save(campaign, form, editingSlug) {
    const payload = {
      name: form.name.trim(),
      role: form.role.trim(),
      visibility: form.visibility,
      voice: {
        provider: form.voiceProvider.trim() || "local",
        voice_id: form.voiceId.trim(),
      },
      relationships: form.relationships
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
      public_knowledge: form.publicKnowledge,
      dm_only_notes: form.dmOnly,
      disposition: form.disposition.trim() || null,
      resistance: form.resistance.trim() || null,
      social_stats: form.socialStats,
      roleplay_posture: form.roleplayPosture.trim(),
    };
    return editingSlug === null
      ? createNPC(campaign, payload)
      : updateNPC(campaign, editingSlug, payload);
  },
  emptyForm: () => ({
    name: "",
    role: "",
    visibility: "public",
    voiceProvider: "local",
    voiceId: "",
    relationships: "",
    publicKnowledge: "",
    dmOnly: "",
    disposition: "",
    resistance: "",
    socialStats: {},
    roleplayPosture: "",
  }),
  toForm: (d) => ({
    name: d.name,
    role: d.role,
    visibility: d.visibility,
    voiceProvider: d.voice.provider,
    voiceId: d.voice.voice_id,
    relationships: d.relationships.join("\n"),
    publicKnowledge: d.public_knowledge,
    dmOnly: d.dm_only_notes,
    disposition: d.disposition ?? "",
    resistance: d.resistance ?? "",
    socialStats: { ...(d.social_stats ?? {}) },
    roleplayPosture: d.roleplay_posture ?? "",
  }),
  heading: (d) => d.name,
  listItem: (n) => ({
    title: n.name,
    subtitle: n.role || n.voice.provider,
    isDmOnly: n.visibility === "dm-only",
  }),
  Fields: NpcFields,
  View: NpcView,
};

export const threadKind: EntityKind<PlotThreadSummary, PlotThreadDetail, ThreadForm> = {
  tab: "plot-threads",
  list: listPlotThreads,
  get: getPlotThread,
  remove: deletePlotThread,
  async save(campaign, form, editingSlug) {
    const payload = {
      title: form.title.trim(),
      status: form.status.trim() || "active",
      visibility: form.visibility,
      what_happened: form.whatHappened,
      active_tensions: form.activeTensions,
      what_might_happen: form.whatMightHappen,
      dm_only_notes: form.dmOnly,
    };
    return editingSlug === null
      ? createPlotThread(campaign, payload)
      : updatePlotThread(campaign, editingSlug, payload);
  },
  emptyForm: () => ({
    title: "",
    status: "active",
    visibility: "public",
    whatHappened: "",
    activeTensions: "",
    whatMightHappen: "",
    dmOnly: "",
  }),
  toForm: (d) => ({
    title: d.title,
    status: d.status,
    visibility: d.visibility,
    whatHappened: d.what_happened,
    activeTensions: d.active_tensions,
    whatMightHappen: d.what_might_happen,
    dmOnly: d.dm_only_notes,
  }),
  heading: (d) => d.title,
  listItem: (t) => ({
    title: t.title,
    subtitle: t.status.toUpperCase(),
    isDmOnly: t.visibility === "dm-only",
  }),
  Fields: ThreadFields,
  View: ThreadView,
};

export const questKind: EntityKind<QuestSummary, QuestDetail, QuestForm> = {
  tab: "quests",
  list: listQuests,
  get: getQuest,
  remove: deleteQuest,
  async save(campaign, form, editingSlug) {
    const payload = {
      title: form.title.trim(),
      status: form.status.trim() || "active",
      visibility: form.visibility,
      quest_giver: form.questGiver.trim(),
      objective: form.objective,
      stakes_rewards: form.stakesRewards,
      dm_only_notes: form.dmOnly,
    };
    return editingSlug === null
      ? createQuest(campaign, payload)
      : updateQuest(campaign, editingSlug, payload);
  },
  emptyForm: () => ({
    title: "",
    status: "active",
    visibility: "public",
    questGiver: "",
    objective: "",
    stakesRewards: "",
    dmOnly: "",
  }),
  toForm: (d) => ({
    title: d.title,
    status: d.status,
    visibility: d.visibility,
    questGiver: d.quest_giver,
    objective: d.objective,
    stakesRewards: d.stakes_rewards,
    dmOnly: d.dm_only_notes,
  }),
  heading: (d) => d.title,
  listItem: (q) => ({
    title: q.title,
    subtitle: q.quest_giver
      ? `${q.status.toUpperCase()} · ${q.quest_giver}`
      : q.status.toUpperCase(),
    isDmOnly: q.visibility === "dm-only",
  }),
  Fields: QuestFields,
  View: QuestView,
};

function parseOptionalInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number.parseInt(trimmed, 10);
  return Number.isNaN(n) ? null : n;
}

export const pcKind: EntityKind<PCSummary, PCDetail, PCForm> = {
  tab: "pcs",
  list: (campaign) => listPCs(campaign),
  get: getPC,
  remove: deletePC,
  async save(campaign, form, editingSlug) {
    const payload = {
      name: form.name.trim(),
      active: form.active,
      level: parseOptionalInt(form.level),
      hp_current: parseOptionalInt(form.hpCurrent),
      hp_max: parseOptionalInt(form.hpMax),
      stats: form.stats,
      resources: form.resources,
      statuses: form.statuses,
      inventory: form.inventory,
      notes: form.notes,
      dm_only_notes: form.dmOnly,
    };
    return editingSlug === null
      ? createPC(campaign, payload)
      : updatePC(campaign, editingSlug, payload);
  },
  emptyForm: () => ({
    name: "",
    active: true,
    level: "1",
    hpCurrent: "",
    hpMax: "",
    stats: {},
    resources: {},
    statuses: [],
    inventory: "",
    notes: "",
    dmOnly: "",
  }),
  toForm: (d) => ({
    name: d.name,
    active: d.active,
    level: d.level !== null ? String(d.level) : "",
    hpCurrent: d.hp_current !== null ? String(d.hp_current) : "",
    hpMax: d.hp_max !== null ? String(d.hp_max) : "",
    stats: { ...d.stats },
    resources: { ...d.resources },
    statuses: [...d.statuses],
    inventory: d.inventory,
    notes: d.notes,
    dmOnly: d.dm_only_notes,
  }),
  heading: (d) => d.name,
  listItem: (pc) => {
    const parts: string[] = [];
    if (pc.level !== null) parts.push(`Lv ${pc.level}`);
    if (pc.hp_current !== null || pc.hp_max !== null) {
      parts.push(`HP ${pc.hp_current ?? "—"}/${pc.hp_max ?? "—"}`);
    }
    if (!pc.active) parts.push("Inactive");
    return {
      title: pc.name,
      subtitle: parts.length > 0 ? parts.join(" · ") : `${pc.slug}.md`,
      isDmOnly: false,
    };
  },
  Fields: PCFields,
  View: PCView,
};
