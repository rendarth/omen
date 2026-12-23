import type { ComponentType } from "react";
import {
  PlotThreadDetail,
  PlotThreadSummary,
  QuestDetail,
  QuestSummary,
  SessionDetail,
  SessionSummary,
  createPlotThread,
  createQuest,
  createSession,
  deletePlotThread,
  deleteQuest,
  deleteSession,
  getPlotThread,
  getQuest,
  getSession,
  listPlotThreads,
  listQuests,
  listSessions,
  updatePlotThread,
  updateQuest,
  updateSession,
} from "../api";
import {
  QuestFields,
  QuestForm,
  SessionFields,
  SessionForm,
  ThreadFields,
  ThreadForm,
} from "./EntityForms";
import { QuestView, SessionView, ThreadView } from "./EntityDetails";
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


