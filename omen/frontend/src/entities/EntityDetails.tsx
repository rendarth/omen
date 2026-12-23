import { useEffect, useMemo, useRef } from "react";
import { Sparkles } from "lucide-react";
import { Card } from "../components/Card";
import { NPCDialogueBox } from "../NPCDialogueBox";
import { SynthesisBox } from "../SynthesisBox";
import {
  updatePlotThread,
  updateSession,
  type NPCDetail,
  type PlotThreadDetail,
  type QuestDetail,
  type SessionDetail,
} from "../api";
import {
  DMOnlyCard,
  EditorialSection,
  SpoilerGateCallout,
} from "./ui";
import { RollTriggerButton } from "../dice/RollTriggerButton";
import { SessionZeroPanel } from "./SessionZeroPanel";
import { InlineProseSection } from "../workspace/InlineProseSection";
import { LiveReferenceDesk } from "../workspace/LiveReferenceDesk";
import type { DetailProps } from "./types";
import { useTerms } from "../terminology";
import {
  useOptionalRightDrawer,
  type SynthesisTarget,
} from "../workspace/RightDrawerContext";

function appendDmNotes(existing: string, draft: string): string {
  const trimmedDraft = draft.trim();
  if (!trimmedDraft) return existing;
  const trimmedExisting = existing.trimEnd();
  return trimmedExisting ? `${trimmedExisting}\n\n${trimmedDraft}` : trimmedDraft;
}

export function SessionView({
  detail,
  ctx,
  onDetailUpdated,
}: DetailProps<SessionDetail>) {
  const terms = useTerms();
  const label = terms.session;
  const rightDrawer = useOptionalRightDrawer();
  const latestRef = useRef({ detail, onDetailUpdated });
  useEffect(() => {
    latestRef.current = { detail, onDetailUpdated };
  }, [detail, onDetailUpdated]);

  const synthesisTarget = useMemo<SynthesisTarget>(
    () => ({
      campaignSlug: ctx.campaignSlug,
      entityType: "session",
      entitySlug: detail.slug,
      entityTitle: detail.title,
      agents: ctx.synthesisAgents,
      campaignDefaultAgents: ctx.campaignDefaultAgents,
      profileDefaultAgents: ctx.profileDefaultAgents,
      onAppendToDmNotes: async (draft) => {
        const current = latestRef.current;
        const updated = await updateSession(ctx.campaignSlug, current.detail.slug, {
          title: current.detail.title,
          session_number: current.detail.session_number,
          visibility: current.detail.visibility,
          prep: current.detail.prep,
          play_log: current.detail.play_log,
          recap: current.detail.recap,
          dm_only_notes: appendDmNotes(current.detail.dm_only_notes, draft),
        });
        current.onDetailUpdated?.(updated);
      },
    }),
    [
      ctx.campaignSlug,
      ctx.synthesisAgents,
      ctx.campaignDefaultAgents,
      ctx.profileDefaultAgents,
      detail.slug,
      detail.title,
    ]
  );

  const synthesisTargetRef = useRef(synthesisTarget);
  useEffect(() => {
    synthesisTargetRef.current = synthesisTarget;
  }, [synthesisTarget]);

  const registerSynthesisTarget = rightDrawer?.registerSynthesisTarget;
  useEffect(() => {
    if (!registerSynthesisTarget) return;
    registerSynthesisTarget(synthesisTargetRef.current);
    return () => registerSynthesisTarget(null);
  }, [registerSynthesisTarget, ctx.campaignSlug, detail.slug, detail.title]);
  return (
    <div className="space-y-6">
      {detail.session_number === 0 && (
        <SessionZeroPanel
          detail={detail}
          ctx={ctx}
          onDetailUpdated={onDetailUpdated}
        />
      )}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <Card variant="elevated" bodyClassName="space-y-5">
        <InlineProseSection
          heading={`Pre-${label} Prep`}
          content={detail.prep}
          emptyLabel="No prep notes recorded."
          onSave={async (nextPrep) => {
            const updated = await updateSession(ctx.campaignSlug, detail.slug, {
              title: detail.title,
              session_number: detail.session_number,
              visibility: detail.visibility,
              prep: nextPrep,
              play_log: detail.play_log,
              recap: detail.recap,
              dm_only_notes: detail.dm_only_notes,
            });
            onDetailUpdated?.(updated);
          }}
        />
        <InlineProseSection
          heading="Live Play Log"
          content={detail.play_log}
          emptyLabel="No play log entries yet."
          onSave={async (nextPlayLog) => {
            const updated = await updateSession(ctx.campaignSlug, detail.slug, {
              title: detail.title,
              session_number: detail.session_number,
              visibility: detail.visibility,
              prep: detail.prep,
              play_log: nextPlayLog,
              recap: detail.recap,
              dm_only_notes: detail.dm_only_notes,
            });
            onDetailUpdated?.(updated);
          }}
        />
        <InlineProseSection
          heading={`Post-${label} Recap`}
          content={detail.recap}
          emptyLabel="No recap written yet."
          onSave={async (nextRecap) => {
            const updated = await updateSession(ctx.campaignSlug, detail.slug, {
              title: detail.title,
              session_number: detail.session_number,
              visibility: detail.visibility,
              prep: detail.prep,
              play_log: detail.play_log,
              recap: nextRecap,
              dm_only_notes: detail.dm_only_notes,
            });
            onDetailUpdated?.(updated);
          }}
        />
      </Card>

      <div className="space-y-4">
        <LiveReferenceDesk campaignSlug={ctx.campaignSlug} />
        <DMOnlyCard notes={detail.dm_only_notes}>
          {rightDrawer ? (
            <button
              type="button"
              onClick={() => rightDrawer.openSynthesis(synthesisTarget)}
              className="inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-90"
              style={{
                borderColor: "var(--border-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <Sparkles
                className="h-3.5 w-3.5"
                strokeWidth={1.5}
                style={{ color: "var(--accent-primary)" }}
                aria-hidden="true"
              />
              <span>Open {terms.dm} Synthesis</span>
            </button>
          ) : (
            <SynthesisBox
              key={`session-${ctx.campaignSlug}-${detail.slug}`}
              campaignSlug={ctx.campaignSlug}
              entityType="session"
              entitySlug={detail.slug}
              agents={ctx.synthesisAgents}
              campaignDefaultAgents={ctx.campaignDefaultAgents}
              profileDefaultAgents={ctx.profileDefaultAgents}
              onAppendToDmNotes={synthesisTarget.onAppendToDmNotes}
            />
          )}
        </DMOnlyCard>
      </div>
      </div>
    </div>
  );
}

export function NpcView({ detail, ctx }: DetailProps<NPCDetail>) {
  const terms = useTerms();
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <Card variant="elevated" bodyClassName="space-y-5">
        <div
          className="flex flex-wrap gap-x-6 gap-y-2 border px-3.5 py-2.5 text-xs"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <div>
            <span style={{ color: "var(--text-muted)" }}>Role: </span>
            <span>{detail.role || "Unassigned"}</span>
          </div>
          <div>
            <span style={{ color: "var(--text-muted)" }}>TTS Provider: </span>
            <span className="font-mono">{detail.voice.provider}</span>
          </div>
          <div>
            <span style={{ color: "var(--text-muted)" }}>Voice ID: </span>
            <span className="font-mono">{detail.voice.voice_id || "default"}</span>
          </div>
        </div>
        <div className="space-y-1.5">
          <h4
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Relationships
          </h4>
          {detail.relationships.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {detail.relationships.map((rel, idx) => (
                <li key={idx}>{rel}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm italic" style={{ color: "var(--text-muted)" }}>
              No relationships recorded.
            </p>
          )}
        </div>
        <EditorialSection
          heading="Public Knowledge"
          content={detail.public_knowledge}
          emptyLabel="No public knowledge recorded."
        />
        {(detail.disposition || detail.resistance || detail.roleplay_posture) && (
          <div className="space-y-2">
            <h4
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-secondary)" }}
            >
              Social Difficulty &amp; Roleplay Posture
            </h4>
            {(detail.disposition || detail.resistance) && (
              <div className="flex flex-wrap gap-2 text-xs">
                {detail.disposition && (
                  <span
                    className="border px-2 py-0.5 font-medium capitalize"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    Disposition: {detail.disposition}
                  </span>
                )}
                {detail.resistance && (
                  <span
                    className="border px-2 py-0.5 font-medium capitalize"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    Resistance: {detail.resistance}
                  </span>
                )}
              </div>
            )}
            {detail.roleplay_posture && (
              <p className="text-sm" style={{ color: "var(--text-primary)" }}>
                {detail.roleplay_posture}
              </p>
            )}
          </div>
        )}
        {detail.visibility === "public" || detail.visibility === `npc:${detail.slug}` ? (
          <NPCDialogueBox
            key={`${ctx.campaignSlug}:${detail.slug}`}
            campaignSlug={ctx.campaignSlug}
            npcSlug={detail.slug}
            npcName={detail.name}
          />
        ) : (
          <SpoilerGateCallout
            pillLabel="Spoiler Gate"
            headerText={`Live ${terms.npc} Dialogue Unavailable`}
          >
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              This {terms.npc} has visibility{" "}
              <code className="font-mono text-xs">{detail.visibility}</code> and is hidden from
              itself by the Spoiler Gate. Set visibility to{" "}
              <code className="font-mono text-xs">public</code> or{" "}
              <code className="font-mono text-xs">{`npc:${detail.slug}`}</code> to enable live
              dialogue.
            </p>
          </SpoilerGateCallout>
        )}
      </Card>

      <DMOnlyCard notes={detail.dm_only_notes}>
        {detail.social_stats && Object.keys(detail.social_stats).length > 0 && (
          <div
            className="space-y-2 border-t pt-3"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <h4
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-secondary)" }}
            >
              Social Stats &amp; DCs
            </h4>
            <div className="flex flex-wrap gap-3 font-mono text-xs">
              {Object.entries(detail.social_stats).map(([key, val]) => (
                <RollTriggerButton
                  key={key}
                  value={val}
                  rollLabel={`${detail.name} — ${key}`}
                  className="rounded-[var(--radius-sm)] border border-transparent px-1.5 py-0.5 text-left transition-colors hover:border-[var(--accent-primary)]"
                >
                  <span style={{ color: "var(--text-muted)" }}>{key}: </span>
                  <strong style={{ color: "var(--text-primary)" }}>{val}</strong>
                </RollTriggerButton>
              ))}
            </div>
          </div>
        )}
      </DMOnlyCard>
    </div>
  );
}

export function ThreadView({
  detail,
  ctx,
  onDetailUpdated,
}: DetailProps<PlotThreadDetail>) {
  const terms = useTerms();
  const rightDrawer = useOptionalRightDrawer();
  const latestRef = useRef({ detail, onDetailUpdated });
  useEffect(() => {
    latestRef.current = { detail, onDetailUpdated };
  }, [detail, onDetailUpdated]);

  const synthesisTarget = useMemo<SynthesisTarget>(
    () => ({
      campaignSlug: ctx.campaignSlug,
      entityType: "plot-thread",
      entitySlug: detail.slug,
      entityTitle: detail.title,
      agents: ctx.synthesisAgents,
      campaignDefaultAgents: ctx.campaignDefaultAgents,
      profileDefaultAgents: ctx.profileDefaultAgents,
      onAppendToDmNotes: async (draft) => {
        const current = latestRef.current;
        const updated = await updatePlotThread(ctx.campaignSlug, current.detail.slug, {
          title: current.detail.title,
          status: current.detail.status,
          visibility: current.detail.visibility,
          what_happened: current.detail.what_happened,
          active_tensions: current.detail.active_tensions,
          what_might_happen: current.detail.what_might_happen,
          dm_only_notes: appendDmNotes(current.detail.dm_only_notes, draft),
        });
        current.onDetailUpdated?.(updated);
      },
    }),
    [
      ctx.campaignSlug,
      ctx.synthesisAgents,
      ctx.campaignDefaultAgents,
      ctx.profileDefaultAgents,
      detail.slug,
      detail.title,
    ]
  );

  const synthesisTargetRef = useRef(synthesisTarget);
  useEffect(() => {
    synthesisTargetRef.current = synthesisTarget;
  }, [synthesisTarget]);

  const registerSynthesisTarget = rightDrawer?.registerSynthesisTarget;
  useEffect(() => {
    if (!registerSynthesisTarget) return;
    registerSynthesisTarget(synthesisTargetRef.current);
    return () => registerSynthesisTarget(null);
  }, [registerSynthesisTarget, ctx.campaignSlug, detail.slug, detail.title]);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <Card variant="elevated" bodyClassName="space-y-5">
        <div className="text-xs">
          <span style={{ color: "var(--text-muted)" }}>Status: </span>
          <span
            className="border px-2 py-0.5 font-mono uppercase"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-surface)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            {detail.status}
          </span>
        </div>
        <EditorialSection
          heading="What Happened"
          content={detail.what_happened}
          emptyLabel="Nothing logged yet."
        />
        <EditorialSection
          heading="Active Tensions"
          content={detail.active_tensions}
          emptyLabel="No active tensions recorded."
        />
        <EditorialSection
          heading="What Might Happen"
          content={detail.what_might_happen}
          emptyLabel="No future developments drafted."
        />
      </Card>

      <DMOnlyCard notes={detail.dm_only_notes}>
        {rightDrawer ? (
          <button
            type="button"
            onClick={() => rightDrawer.openSynthesis(synthesisTarget)}
            className="inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-90"
            style={{
              borderColor: "var(--border-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <Sparkles
              className="h-3.5 w-3.5"
              strokeWidth={1.5}
              style={{ color: "var(--accent-primary)" }}
              aria-hidden="true"
            />
            <span>Open {terms.dm} Synthesis</span>
          </button>
        ) : (
          <SynthesisBox
            key={`thread-${ctx.campaignSlug}-${detail.slug}`}
            campaignSlug={ctx.campaignSlug}
            entityType="plot-thread"
            entitySlug={detail.slug}
            agents={ctx.synthesisAgents}
            campaignDefaultAgents={ctx.campaignDefaultAgents}
            profileDefaultAgents={ctx.profileDefaultAgents}
            onAppendToDmNotes={synthesisTarget.onAppendToDmNotes}
          />
        )}
      </DMOnlyCard>
    </div>
  );
}

export function QuestView({ detail }: DetailProps<QuestDetail>) {
  const terms = useTerms();
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <Card variant="elevated" bodyClassName="space-y-5">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div>
            <span style={{ color: "var(--text-muted)" }}>Status: </span>
            <span
              className="border px-2 py-0.5 font-mono uppercase"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-surface)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {detail.status}
            </span>
          </div>
          {detail.quest_giver && (
            <div>
              <span style={{ color: "var(--text-muted)" }}>{terms.quest} Giver: </span>
              <span style={{ color: "var(--text-primary)" }}>{detail.quest_giver}</span>
            </div>
          )}
        </div>
        <EditorialSection
          heading="Objective"
          content={detail.objective}
          emptyLabel="No objective recorded yet."
        />
        <EditorialSection
          heading="Stakes & Rewards"
          content={detail.stakes_rewards}
          emptyLabel="No stakes or rewards recorded."
        />
      </Card>

      <DMOnlyCard notes={detail.dm_only_notes} />
    </div>
  );
}
