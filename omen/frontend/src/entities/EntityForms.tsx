import { useState } from "react";

import {
  type PlotThreadWriteInput,
  type QuestWriteInput,
  type ToneConfig,
  previewNpcDifficulty,
} from "../api";
import { TonePicker } from "../TonePicker";
import { useTerms } from "../terminology";
import { QuestThreadBuilderPanel } from "./QuestThreadBuilderPanel";
import {
  DMOnlyField,
  SelectField,
  TextAreaField,
  TextField,
  VisibilityField,
} from "./ui";
import type { FormProps } from "./types";

const PLOT_STATUSES = ["active", "dormant", "resolved"];
const QUEST_STATUSES = ["active", "completed", "failed", "abandoned"];

export interface SessionForm {
  title: string;
  number: string;
  visibility: string;
  toneOverride: ToneConfig | null;
  prep: string;
  playLog: string;
  recap: string;
  dmOnly: string;
}

export interface NpcForm {
  name: string;
  role: string;
  visibility: string;
  voiceProvider: string;
  voiceId: string;
  relationships: string;
  publicKnowledge: string;
  dmOnly: string;
  disposition: string;
  resistance: string;
  socialStats: Record<string, number>;
  roleplayPosture: string;
}

export interface ThreadForm {
  title: string;
  status: string;
  visibility: string;
  whatHappened: string;
  activeTensions: string;
  whatMightHappen: string;
  dmOnly: string;
}

export interface QuestForm {
  title: string;
  status: string;
  visibility: string;
  questGiver: string;
  objective: string;
  stakesRewards: string;
  dmOnly: string;
}

export function SessionFields({ form, setField }: FormProps<SessionForm>) {
  const terms = useTerms();
  const label = terms.session;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[1fr_100px_130px]">
        <TextField
          id="session-title"
          label="Title"
          required
          value={form.title}
          onChange={(v) => setField("title", v)}
          placeholder={`${label} 1: The Flooded Gate`}
        />
        <TextField
          id="session-number"
          label="Number"
          type="number"
          min={0}
          value={form.number}
          onChange={(v) => setField("number", v)}
        />
        <VisibilityField
          id="session-visibility"
          value={form.visibility}
          onChange={(v) => setField("visibility", v)}
        />
      </div>
      <div
        className="border p-3 space-y-3"
        style={{
          borderColor: "var(--border-subtle)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium uppercase tracking-wider">
          <input
            type="checkbox"
            checked={form.toneOverride !== null}
            onChange={(e) =>
              setField(
                "toneOverride",
                e.target.checked ? { tags: [], vibe_note: "" } : null
              )
            }
          />
          <span style={{ color: "var(--text-secondary)" }}>
            Override {terms.campaign} tone
          </span>
        </label>
        {form.toneOverride !== null ? (
          <TonePicker
            value={form.toneOverride}
            onChange={(next) => setField("toneOverride", next)}
            idPrefix="session-tone"
          />
        ) : (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Inherits {terms.campaign} default tone.
          </p>
        )}
      </div>
      <TextAreaField
        id="session-prep"
        label={`Pre-${label} Prep`}
        value={form.prep}
        onChange={(v) => setField("prep", v)}
      />
      <TextAreaField
        id="session-play-log"
        label="Live Play Log / Transcript"
        value={form.playLog}
        onChange={(v) => setField("playLog", v)}
      />
      <TextAreaField
        id="session-recap"
        label={`Post-${label} Recap`}
        value={form.recap}
        onChange={(v) => setField("recap", v)}
      />
      <DMOnlyField
        id="session-dm-only"
        value={form.dmOnly}
        onChange={(v) => setField("dmOnly", v)}
        placeholder="Hidden secrets, unrevealed twists..."
      />
    </>
  );
}

const DISPOSITION_OPTIONS = [
  { value: "", label: "Unset" },
  { value: "cooperative", label: "Cooperative / Friendly" },
  { value: "neutral", label: "Neutral" },
  { value: "guarded", label: "Guarded" },
  { value: "hostile", label: "Hostile" },
];

const RESISTANCE_OPTIONS = [
  { value: "", label: "Unset" },
  { value: "pushover", label: "Pushover / Low" },
  { value: "moderate", label: "Moderate" },
  { value: "stubborn", label: "Stubborn" },
  { value: "high", label: "Unyielding / High" },
];

export function NpcFields({ form, setField, ctx }: FormProps<NpcForm>) {
  const terms = useTerms();
  const [previewError, setPreviewError] = useState<string | null>(null);

  const runPreview = async (nextDisposition: string, nextResistance: string) => {
    if (!nextDisposition || !nextResistance) return;
    setPreviewError(null);
    try {
      const result = await previewNpcDifficulty(ctx.campaignSlug, {
        disposition: nextDisposition,
        resistance: nextResistance,
        social_stats: {},
      });
      setField("socialStats", result.social_stats);
      setField("roleplayPosture", result.roleplay_posture);
    } catch {
      setPreviewError("Could not compute difficulty stats from the active System Profile.");
    }
  };

  const handleDispositionChange = (value: string) => {
    setField("disposition", value);
    void runPreview(value, form.resistance);
  };

  const handleResistanceChange = (value: string) => {
    setField("resistance", value);
    void runPreview(form.disposition, value);
  };

  const handleStatOverride = (key: string, raw: string) => {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return;
    setField("socialStats", {
      ...form.socialStats,
      [key]: parsed,
    });
  };

  const statEntries = Object.entries(form.socialStats);

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_130px]">
        <TextField
          id="npc-name"
          label="Name"
          required
          value={form.name}
          onChange={(v) => setField("name", v)}
          placeholder="Mira the Ferryman"
        />
        <TextField
          id="npc-role"
          label="Role / Title"
          value={form.role}
          onChange={(v) => setField("role", v)}
          placeholder="River Guide"
        />
        <VisibilityField
          id="npc-visibility"
          value={form.visibility}
          onChange={(v) => setField("visibility", v)}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          id="npc-voice-provider"
          label="TTS Provider"
          value={form.voiceProvider}
          options={ctx.voiceProviders}
          onChange={(v) => setField("voiceProvider", v)}
        />
        <TextField
          id="npc-voice-id"
          label="Voice Identifier"
          mono
          value={form.voiceId}
          onChange={(v) => setField("voiceId", v)}
          placeholder="e.g. af_heart or elevenlabs voice ID"
        />
      </div>

      <div
        className="space-y-3 rounded-[var(--radius-md)] border p-3"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-elevated)",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h4
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Social Difficulty Tuning
          </h4>
          <span
            className="rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
            style={{
              backgroundColor: "var(--spoiler-dm-bg)",
              color: "var(--spoiler-dm-border)",
            }}
          >
            DM-only stats
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="npc-disposition"
              className="mb-1 block text-xs font-medium"
              style={{ color: "var(--text-secondary)" }}
            >
              Disposition
            </label>
            <select
              id="npc-disposition"
              value={form.disposition}
              onChange={(e) => handleDispositionChange(e.target.value)}
              className="w-full rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-sm"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--text-primary)",
              }}
            >
              {DISPOSITION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="npc-resistance"
              className="mb-1 block text-xs font-medium"
              style={{ color: "var(--text-secondary)" }}
            >
              Resistance
            </label>
            <select
              id="npc-resistance"
              value={form.resistance}
              onChange={(e) => handleResistanceChange(e.target.value)}
              className="w-full rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-sm"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--text-primary)",
              }}
            >
              {RESISTANCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {previewError && (
          <p className="text-xs" style={{ color: "var(--danger)" }}>
            {previewError}
          </p>
        )}

        {statEntries.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Mechanical Social Stats &amp; DCs (hidden from AI {terms.npc} via Spoiler Gate; edit any value to override):
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {statEntries.map(([key, val]) => (
                <div key={key}>
                  <label
                    htmlFor={`npc-stat-${key}`}
                    className="mb-1 block font-mono text-xs"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {key}
                  </label>
                  <input
                    id={`npc-stat-${key}`}
                    type="number"
                    value={val}
                    onChange={(e) => handleStatOverride(key, e.target.value)}
                    className="w-full rounded-[var(--radius-sm)] border px-2 py-1 font-mono text-sm"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-surface)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        <TextAreaField
          id="npc-roleplay-posture"
          label={`Roleplay Posture Guidance (injected into AI ${terms.npc} prompt)`}
          value={form.roleplayPosture}
          onChange={(v) => setField("roleplayPosture", v)}
          placeholder={`Natural-language guidance for how this ${terms.npc} responds to persuasion or pressure...`}
        />
      </div>

      <TextAreaField
        id="npc-relationships"
        label="Relationships (one per line)"
        value={form.relationships}
        onChange={(v) => setField("relationships", v)}
        placeholder="Owes a debt to Captain Vane"
      />
      <TextAreaField
        id="npc-public-knowledge"
        label="Public Knowledge"
        value={form.publicKnowledge}
        onChange={(v) => setField("publicKnowledge", v)}
      />
      <DMOnlyField
        id="npc-dm-only"
        value={form.dmOnly}
        onChange={(v) => setField("dmOnly", v)}
        placeholder="Hidden allegiance, secrets never revealed to players..."
      />
    </>
  );
}

export function ThreadFields({
  form,
  setField,
  ctx,
  editingSlug = null,
}: FormProps<ThreadForm>) {
  function applyThreadDraft(
    draft: Partial<QuestWriteInput> | Partial<PlotThreadWriteInput>
  ) {
    const threadDraft = draft as Partial<PlotThreadWriteInput>;
    if (threadDraft.title !== undefined) setField("title", threadDraft.title);
    if (threadDraft.status !== undefined) setField("status", threadDraft.status);
    if (threadDraft.what_happened !== undefined) {
      setField("whatHappened", threadDraft.what_happened);
    }
    if (threadDraft.active_tensions !== undefined) {
      setField("activeTensions", threadDraft.active_tensions);
    }
    if (threadDraft.what_might_happen !== undefined) {
      setField("whatMightHappen", threadDraft.what_might_happen);
    }
    if (threadDraft.dm_only_notes !== undefined) {
      setField("dmOnly", threadDraft.dm_only_notes);
    }
  }

  return (
    <>
      <QuestThreadBuilderPanel
        campaignSlug={ctx.campaignSlug}
        targetType="plot_thread"
        existingSlug={editingSlug}
        synthesisAgents={ctx.synthesisAgents}
        campaignDefaultAgents={ctx.campaignDefaultAgents}
        profileDefaultAgents={
          ctx.profileDefaultAgents ?? ctx.defaultSynthesisAgents
        }
        onDraftReady={applyThreadDraft}
      />
      <div className="grid gap-3 sm:grid-cols-[1fr_140px_130px]">
        <TextField
          id="thread-title"
          label="Title"
          required
          value={form.title}
          onChange={(v) => setField("title", v)}
          placeholder="The Sunken Crown"
        />
        <SelectField
          id="thread-status"
          label="Status"
          value={form.status}
          options={PLOT_STATUSES}
          onChange={(v) => setField("status", v)}
        />
        <VisibilityField
          id="thread-visibility"
          value={form.visibility}
          onChange={(v) => setField("visibility", v)}
        />
      </div>
      <TextAreaField
        id="thread-what-happened"
        label="What Happened"
        value={form.whatHappened}
        onChange={(v) => setField("whatHappened", v)}
      />
      <TextAreaField
        id="thread-tensions"
        label="Active Tensions"
        value={form.activeTensions}
        onChange={(v) => setField("activeTensions", v)}
      />
      <TextAreaField
        id="thread-might-happen"
        label="What Might Happen"
        value={form.whatMightHappen}
        onChange={(v) => setField("whatMightHappen", v)}
      />
      <DMOnlyField
        id="thread-dm-only"
        value={form.dmOnly}
        onChange={(v) => setField("dmOnly", v)}
        placeholder="Hidden mastermind, secret clocks..."
      />
    </>
  );
}

export function QuestFields({
  form,
  setField,
  ctx,
  editingSlug = null,
}: FormProps<QuestForm>) {
  const terms = useTerms();
  function applyQuestDraft(
    draft: Partial<QuestWriteInput> | Partial<PlotThreadWriteInput>
  ) {
    const questDraft = draft as Partial<QuestWriteInput>;
    if (questDraft.title !== undefined) setField("title", questDraft.title);
    if (questDraft.status !== undefined) setField("status", questDraft.status);
    if (questDraft.quest_giver !== undefined) {
      setField("questGiver", questDraft.quest_giver);
    }
    if (questDraft.objective !== undefined) {
      setField("objective", questDraft.objective);
    }
    if (questDraft.stakes_rewards !== undefined) {
      setField("stakesRewards", questDraft.stakes_rewards);
    }
    if (questDraft.dm_only_notes !== undefined) {
      setField("dmOnly", questDraft.dm_only_notes);
    }
  }

  return (
    <>
      <QuestThreadBuilderPanel
        campaignSlug={ctx.campaignSlug}
        targetType="quest"
        existingSlug={editingSlug}
        synthesisAgents={ctx.synthesisAgents}
        campaignDefaultAgents={ctx.campaignDefaultAgents}
        profileDefaultAgents={
          ctx.profileDefaultAgents ?? ctx.defaultSynthesisAgents
        }
        onDraftReady={applyQuestDraft}
      />
      <div className="grid gap-3 sm:grid-cols-[1fr_140px_130px]">
        <TextField
          id="quest-title"
          label="Title"
          required
          value={form.title}
          onChange={(v) => setField("title", v)}
          placeholder="Recover the Lantern"
        />
        <SelectField
          id="quest-status"
          label="Status"
          value={form.status}
          options={QUEST_STATUSES}
          onChange={(v) => setField("status", v)}
        />
        <VisibilityField
          id="quest-visibility"
          value={form.visibility}
          onChange={(v) => setField("visibility", v)}
        />
      </div>
      <TextField
        id="quest-giver"
        label={`${terms.quest} Giver`}
        value={form.questGiver}
        onChange={(v) => setField("questGiver", v)}
        placeholder="Warden Sera"
      />
      <TextAreaField
        id="quest-objective"
        label="Objective"
        value={form.objective}
        onChange={(v) => setField("objective", v)}
        placeholder="What the party needs to accomplish..."
      />
      <TextAreaField
        id="quest-stakes-rewards"
        label="Stakes & Rewards"
        value={form.stakesRewards}
        onChange={(v) => setField("stakesRewards", v)}
        placeholder="What is at risk and what the party earns..."
      />
      <DMOnlyField
        id="quest-dm-only"
        value={form.dmOnly}
        onChange={(v) => setField("dmOnly", v)}
        placeholder="Twists, hidden complications, secret patrons..."
      />
    </>
  );
}
