import { Shield, Volume2 } from "lucide-react";
import type { NPCDetail } from "../api";
import { Card } from "../components/Card";
import { FolioSourcePre } from "../components/FolioPrimitives";
import { RollTriggerButton } from "../dice/RollTriggerButton";
import { DocumentViewToggle } from "../DocumentViewToggle";
import { NPCDialogueBox } from "../NPCDialogueBox";
import { useTerms } from "../terminology";
import type { EntityContext } from "./types";
import { DMOnlyCard, EditorialSection, SpoilerGateCallout } from "./ui";

export type SpoilerFilter = "all" | "player-safe" | "dm-only";

const DISPOSITIONS = ["friendly", "neutral", "wary", "hostile"] as const;
const RESISTANCES = ["low", "medium", "high"] as const;

interface NpcDetailViewProps {
  detail: NPCDetail;
  ctx: EntityContext;
  showSource: boolean;
  onShowSourceChange: (next: boolean) => void;
  spoilerFilter: SpoilerFilter;
  onSpoilerFilterChange: (next: SpoilerFilter) => void;
  tuningBusy: boolean;
  onTuneDifficulty: (nextDisposition: string, nextResistance: string) => void;
}

export function NpcDetailView({
  detail,
  ctx,
  showSource,
  onShowSourceChange,
  spoilerFilter,
  onSpoilerFilterChange,
  tuningBusy,
  onTuneDifficulty,
}: NpcDetailViewProps) {
  const terms = useTerms();
  const showPlayerSafe =
    spoilerFilter === "all" || spoilerFilter === "player-safe";
  const showDmOnly = spoilerFilter === "all" || spoilerFilter === "dm-only";
  const canSpeakInline =
    detail.visibility === "public" ||
    detail.visibility === `npc:${detail.slug}`;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div
        className="border-b pb-3"
        style={{ borderColor: "var(--stat-rule)" }}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3
              className="text-2xl font-semibold"
              style={{
                fontFamily: "var(--font-display)",
                color: "var(--text-primary)",
                lineHeight: "var(--leading-sheet-heading)",
              }}
            >
              {detail.name}
            </h3>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              {detail.role || "Unassigned"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <DocumentViewToggle showSource={showSource} onChange={onShowSourceChange} />
            <div
              className="inline-flex items-center gap-1 border p-0.5 text-xs"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
                borderRadius: "var(--radius-sm)",
              }}
              role="group"
              aria-label="Spoiler Gate filter"
            >
              <Shield
                className="mx-1.5 h-3.5 w-3.5"
                strokeWidth={1.5}
                style={{ color: "var(--text-muted)" }}
                aria-hidden="true"
              />
              {(
                [
                  { id: "all", label: "All" },
                  { id: "player-safe", label: "Player-Safe" },
                  { id: "dm-only", label: "DM-Only" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSpoilerFilterChange(opt.id)}
                  className="cursor-pointer px-2 py-1 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor:
                      spoilerFilter === opt.id
                        ? "var(--bg-elevated)"
                        : "transparent",
                    color:
                      spoilerFilter === opt.id
                        ? "var(--text-primary)"
                        : "var(--text-muted)",
                    borderRadius: "var(--radius-stat)",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div
          className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 border px-3 py-2 text-xs"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
            borderRadius: "var(--radius-stat)",
          }}
        >
          <span
            className="inline-flex items-center gap-1.5 font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            <Volume2
              className="h-3.5 w-3.5"
              strokeWidth={1.5}
              style={{ color: "var(--accent-primary)" }}
              aria-hidden="true"
            />
            Voice
          </span>
          <div>
            <span style={{ color: "var(--text-muted)" }}>Provider: </span>
            <span className="font-mono">{detail.voice.provider || "local"}</span>
          </div>
          <div>
            <span style={{ color: "var(--text-muted)" }}>Voice ID: </span>
            <span className="font-mono">{detail.voice.voice_id || "default"}</span>
          </div>
          <div>
            <span style={{ color: "var(--text-muted)" }}>Visibility: </span>
            <span className="font-mono">{detail.visibility}</span>
          </div>
        </div>
      </div>

      {showSource ? (
        <FolioSourcePre markdown={detail.markdown} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
          <div className="min-w-0 space-y-4">
            <Card variant="elevated" bodyClassName="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4
                  className="text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Social Difficulty &amp; Roleplay Posture
                </h4>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="inline-flex items-center gap-1.5">
                    <span style={{ color: "var(--text-muted)" }}>Disposition</span>
                    <select
                      aria-label="Disposition"
                      disabled={tuningBusy}
                      value={detail.disposition ?? ""}
                      onChange={(e) =>
                        onTuneDifficulty(
                          e.target.value,
                          detail.resistance ?? "medium"
                        )
                      }
                      className="border px-2 py-0.5 text-xs capitalize"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                        borderRadius: "var(--radius-stat)",
                      }}
                    >
                      <option value="">Unset</option>
                      {DISPOSITIONS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <span style={{ color: "var(--text-muted)" }}>Resistance</span>
                    <select
                      aria-label="Resistance"
                      disabled={tuningBusy}
                      value={detail.resistance ?? ""}
                      onChange={(e) =>
                        onTuneDifficulty(
                          detail.disposition ?? "neutral",
                          e.target.value
                        )
                      }
                      className="border px-2 py-0.5 text-xs capitalize"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                        borderRadius: "var(--radius-stat)",
                      }}
                    >
                      <option value="">Unset</option>
                      {RESISTANCES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              {detail.roleplay_posture && (
                <p
                  className="text-sm"
                  style={{
                    color: "var(--text-primary)",
                    lineHeight: "var(--leading-stat)",
                  }}
                >
                  {detail.roleplay_posture}
                </p>
              )}

              {detail.social_stats &&
                Object.keys(detail.social_stats).length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {Object.entries(detail.social_stats).map(([k, v]) => (
                      <RollTriggerButton
                        key={k}
                        value={v}
                        rollLabel={`${detail.name} — ${k}`}
                        className="border px-2.5 py-1 font-mono text-xs transition-colors"
                      >
                        <span style={{ color: "var(--text-muted)" }}>{k}: </span>
                        <span className="font-semibold">{v}</span>
                      </RollTriggerButton>
                    ))}
                  </div>
                )}
            </Card>

            {showPlayerSafe && (
              <Card variant="elevated" bodyClassName="space-y-4">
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
                    <p
                      className="text-sm italic"
                      style={{ color: "var(--text-muted)" }}
                    >
                      No relationships recorded.
                    </p>
                  )}
                </div>

                <EditorialSection
                  heading="Public Knowledge"
                  content={detail.public_knowledge}
                  emptyLabel="No public knowledge recorded."
                />
              </Card>
            )}

            {canSpeakInline ? (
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
                <p
                  className="text-sm"
                  style={{ color: "var(--text-secondary)" }}
                >
                  This {terms.npc} has visibility{" "}
                  <code className="font-mono text-xs">{detail.visibility}</code>{" "}
                  and is hidden from itself by the Spoiler Gate. Set visibility to{" "}
                  <code className="font-mono text-xs">public</code> or{" "}
                  <code className="font-mono text-xs">{`npc:${detail.slug}`}</code>{" "}
                  to enable live dialogue.
                </p>
              </SpoilerGateCallout>
            )}
          </div>

          {showDmOnly && (
            <div className="min-w-0">
              <DMOnlyCard notes={detail.dm_only_notes} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
