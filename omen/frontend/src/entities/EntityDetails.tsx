import { NPCDialogueBox } from "../NPCDialogueBox";
import { SynthesisBox } from "../SynthesisBox";
import type { NPCDetail, PlotThreadDetail, SessionDetail } from "../api";
import { DMOnlyBlock, DMOnlyPill, EditorialSection } from "./ui";
import type { DetailProps } from "./types";

export function SessionView({ detail, ctx }: DetailProps<SessionDetail>) {
  const label = ctx.labels.sessions.singular;
  return (
    <div className="space-y-5">
      <EditorialSection
        heading={`Pre-${label} Prep`}
        content={detail.prep}
        emptyLabel="No prep notes recorded."
      />
      <EditorialSection
        heading="Live Play Log"
        content={detail.play_log}
        emptyLabel="No play log entries yet."
      />
      <EditorialSection
        heading={`Post-${label} Recap`}
        content={detail.recap}
        emptyLabel="No recap written yet."
      />
      <DMOnlyBlock content={detail.dm_only_notes} npcsLabel={ctx.labels.npcs.plural} />
      <SynthesisBox
        campaignSlug={ctx.campaignSlug}
        entityType="session"
        entitySlug={detail.slug}
      />
    </div>
  );
}

export function NpcView({ detail, ctx }: DetailProps<NPCDetail>) {
  return (
    <div className="space-y-5">
      <div
        className="flex flex-wrap gap-x-6 gap-y-2 border px-3.5 py-2.5 text-xs"
        style={{
          backgroundColor: "var(--bg-elevated)",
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
      <DMOnlyBlock content={detail.dm_only_notes} npcsLabel={ctx.labels.npcs.plural} />
      {detail.visibility === "public" || detail.visibility === `npc:${detail.slug}` ? (
        <NPCDialogueBox
          campaignSlug={ctx.campaignSlug}
          npcSlug={detail.slug}
          npcName={detail.name}
          npcLabel={ctx.labels.npcs.singular}
        />
      ) : (
        <div
          className="border-l-2 px-4 py-3"
          style={{
            backgroundColor: "var(--spoiler-dm-bg)",
            borderLeftColor: "var(--spoiler-dm-border)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <div className="mb-1.5 flex items-center gap-2">
            <DMOnlyPill label="Spoiler Gate" />
            <span className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
              Live {ctx.labels.npcs.singular} Dialogue Unavailable
            </span>
          </div>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            This {ctx.labels.npcs.singular} has visibility{" "}
            <code className="font-mono text-xs">{detail.visibility}</code> and is hidden from
            itself by the Spoiler Gate. Set visibility to{" "}
            <code className="font-mono text-xs">public</code> or{" "}
            <code className="font-mono text-xs">{`npc:${detail.slug}`}</code> to enable live
            dialogue.
          </p>
        </div>
      )}
    </div>
  );
}

export function ThreadView({ detail, ctx }: DetailProps<PlotThreadDetail>) {
  return (
    <div className="space-y-5">
      <div className="text-xs">
        <span style={{ color: "var(--text-muted)" }}>Status: </span>
        <span
          className="border px-2 py-0.5 font-mono uppercase"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-elevated)",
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
      <DMOnlyBlock content={detail.dm_only_notes} npcsLabel={ctx.labels.npcs.plural} />
      <SynthesisBox
        campaignSlug={ctx.campaignSlug}
        entityType="plot-thread"
        entitySlug={detail.slug}
      />
    </div>
  );
}
