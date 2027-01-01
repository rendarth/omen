import { useEffect, useMemo, useRef } from "react";
import { Sparkles } from "lucide-react";
import { updateSession, type SessionDetail } from "../api";
import { Card } from "../components/Card";
import { SynthesisBox } from "../SynthesisBox";
import { useTerms } from "../terminology";
import { InlineProseSection } from "../workspace/InlineProseSection";
import { LiveReferenceDesk } from "../workspace/LiveReferenceDesk";
import {
  useOptionalRightDrawer,
  type SynthesisTarget,
} from "../workspace/RightDrawerContext";
import { SessionZeroPanel } from "./SessionZeroPanel";
import type { DetailProps } from "./types";
import { DMOnlyCard } from "./ui";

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
                className="inline-flex cursor-pointer items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-90"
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
