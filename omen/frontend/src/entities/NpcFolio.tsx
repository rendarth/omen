import { useEffect, useState, type FormEvent } from "react";
import { Shield, Volume2 } from "lucide-react";
import {
  deleteNPC,
  getNPC,
  listNPCs,
  previewNpcDifficulty,
  updateNPC,
  type NPCDetail,
  type NPCSummary,
  type NPCWriteInput,
} from "../api";
import { Card } from "../components/Card";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { SplitLedgerFolio } from "../components/SplitLedgerFolio";
import { RollTriggerButton } from "../dice/RollTriggerButton";
import { DocumentViewToggle } from "../DocumentViewToggle";
import { NPCDialogueBox } from "../NPCDialogueBox";
import { useTerms } from "../terminology";
import { useOptionalRightDrawer } from "../workspace/RightDrawerContext";
import { NpcFields, type NpcForm } from "./EntityForms";
import type { EntityContext } from "./types";
import { DMOnlyCard, EditorialSection, SpoilerGateCallout } from "./ui";

type SpoilerFilter = "all" | "player-safe" | "dm-only";

const DISPOSITIONS = ["friendly", "neutral", "wary", "hostile"] as const;
const RESISTANCES = ["low", "medium", "high"] as const;

function npcToForm(d: NPCDetail): NpcForm {
  return {
    name: d.name,
    role: d.role,
    visibility: d.visibility || "public",
    voiceProvider: d.voice.provider,
    voiceId: d.voice.voice_id,
    relationships: d.relationships.join("\n"),
    publicKnowledge: d.public_knowledge,
    dmOnly: d.dm_only_notes,
    disposition: d.disposition ?? "",
    resistance: d.resistance ?? "",
    socialStats: d.social_stats ?? {},
    roleplayPosture: d.roleplay_posture ?? "",
  };
}

function formToNpcPayload(f: NpcForm): NPCWriteInput {
  return {
    name: f.name.trim(),
    role: f.role.trim(),
    visibility: f.visibility || "public",
    voice: {
      provider: f.voiceProvider,
      voice_id: f.voiceId.trim(),
    },
    relationships: f.relationships
      .split("\n")
      .map((r) => r.trim())
      .filter(Boolean),
    public_knowledge: f.publicKnowledge,
    dm_only_notes: f.dmOnly,
    disposition: f.disposition || null,
    resistance: f.resistance || null,
    social_stats:
      Object.keys(f.socialStats).length > 0 ? f.socialStats : undefined,
    roleplay_posture: f.roleplayPosture.trim() || undefined,
  };
}

export function NpcFolioWorkspace({ ctx }: { ctx: EntityContext }) {
  const terms = useTerms();
  const rightDrawer = useOptionalRightDrawer();
  const [items, setItems] = useState<NPCSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [detail, setDetail] = useState<NPCDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState<NpcForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [spoilerFilter, setSpoilerFilter] = useState<SpoilerFilter>("all");
  const [showSource, setShowSource] = useState(false);
  const [tuningBusy, setTuningBusy] = useState(false);

  const createdVersion =
    rightDrawer?.lastCreated?.kind === "npc"
      ? rightDrawer.lastCreated.version
      : 0;

  useEffect(() => {
    let cancelled = false;
    void listNPCs(ctx.campaignSlug)
      .then((list) => {
        if (cancelled) return;
        setItems(list);
        setError(null);
        setSelectedSlug((prev) => {
          if (prev && list.some((n) => n.slug === prev)) return prev;
          return list[0]?.slug ?? null;
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : `Failed to load ${terms.npcs}.`
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ctx.campaignSlug, createdVersion, terms.npcs]);

  useEffect(() => {
    if (!selectedSlug) return;
    let cancelled = false;
    void getNPC(ctx.campaignSlug, selectedSlug)
      .then((d) => {
        if (!cancelled) {
          setDetail(d);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : `Failed to load ${terms.npc}.`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [ctx.campaignSlug, selectedSlug, terms.npc]);

  const activeDetail =
    selectedSlug && detail?.slug === selectedSlug ? detail : null;
  const detailLoading = Boolean(selectedSlug) && !activeDetail && !error;

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!detail || !editForm) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await updateNPC(
        ctx.campaignSlug,
        detail.slug,
        formToNpcPayload(editForm)
      );
      setDetail(updated);
      setItems((prev) =>
        prev.map((item) => (item.slug === updated.slug ? updated : item))
      );
      setEditing(false);
      setEditForm(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to save ${terms.npc}.`);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!detail) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteNPC(ctx.campaignSlug, detail.slug);
      setConfirmDelete(false);
      const remaining = items.filter((i) => i.slug !== detail.slug);
      setItems(remaining);
      setSelectedSlug(remaining[0]?.slug ?? null);
      if (remaining.length === 0) setDetail(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : `Failed to delete ${terms.npc}.`
      );
    } finally {
      setDeleting(false);
    }
  }

  async function handleTuneDifficulty(nextDisposition: string, nextResistance: string) {
    if (!detail) return;
    setTuningBusy(true);
    setError(null);
    try {
      let nextSocialStats = detail.social_stats;
      let nextPosture = detail.roleplay_posture;
      if (nextDisposition && nextResistance) {
        try {
          const preview = await previewNpcDifficulty(ctx.campaignSlug, {
            disposition: nextDisposition,
            resistance: nextResistance,
            social_stats: detail.social_stats,
          });
          nextSocialStats = preview.social_stats;
          nextPosture = preview.roleplay_posture || nextPosture;
        } catch {
          // Fall back to saving disposition/resistance directly if preview fails
        }
      }
      const updated = await updateNPC(ctx.campaignSlug, detail.slug, {
        name: detail.name,
        role: detail.role,
        visibility: detail.visibility,
        voice: detail.voice,
        relationships: detail.relationships,
        public_knowledge: detail.public_knowledge,
        dm_only_notes: detail.dm_only_notes,
        disposition: nextDisposition || null,
        resistance: nextResistance || null,
        social_stats: nextSocialStats,
        roleplay_posture: nextPosture,
      });
      setDetail(updated);
      setItems((prev) =>
        prev.map((item) => (item.slug === updated.slug ? updated : item))
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update social difficulty."
      );
    } finally {
      setTuningBusy(false);
    }
  }

  const overflowActions = detail
    ? [
        {
          label: editing ? "Cancel Edit" : `Edit ${terms.npc}`,
          onClick: () => {
            if (editing) {
              setEditing(false);
              setEditForm(null);
            } else {
              setEditForm(npcToForm(detail));
              setEditing(true);
            }
          },
        },
        {
          label: `Delete ${terms.npc}`,
          destructive: true,
          onClick: () => {
            setDeleteError(null);
            setConfirmDelete(true);
          },
        },
      ]
    : [];

  return (
    <>
      <SplitLedgerFolio
        title={terms.npcs}
        countLabel={`${items.length} ${items.length === 1 ? "entry" : "entries"}`}
        filterPlaceholder={`Filter ${terms.npcs.toLowerCase()}...`}
        items={items}
        selectedId={selectedSlug}
        onSelect={(slug) => {
          setSelectedSlug(slug);
          setEditing(false);
          setEditForm(null);
        }}
        getItemKey={(n) => n.slug}
        getItemTitle={(n) => n.name}
        getItemSubline={(n) =>
          [n.role || "Unassigned", n.disposition].filter(Boolean).join(" · ")
        }
        getItemSearchText={(n) => `${n.name} ${n.role} ${n.disposition ?? ""}`}
        primaryAction={{
          label: `New ${terms.npc}`,
          onClick: () => rightDrawer?.openCreate("npc"),
        }}
        overflowActions={overflowActions}
        loading={loading}
        emptyListMessage={`No ${terms.npcs.toLowerCase()} yet.`}
        renderFolio={() => {
          if (error) {
            return (
              <div
                role="alert"
                className="mb-3 border px-3 py-2 text-xs"
                style={{
                  borderColor: "var(--danger)",
                  backgroundColor: "var(--danger-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                {error}
              </div>
            );
          }
          if (detailLoading) {
            return (
              <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                Loading {terms.npc.toLowerCase()}…
              </p>
            );
          }
          if (!detail) {
            return (
              <div className="py-12 text-center">
                <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                  Select a {terms.npc.toLowerCase()} from the ledger or create a new one.
                </p>
              </div>
            );
          }
          if (editing && editForm) {
            return (
              <Card variant="elevated" bodyClassName="space-y-4">
                <form onSubmit={handleSaveEdit} className="space-y-4">
                  <NpcFields
                    form={editForm}
                    setField={(k, v) =>
                      setEditForm((prev) => (prev ? { ...prev, [k]: v } : prev))
                    }
                    ctx={ctx}
                    editingSlug={detail.slug}
                  />
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(false);
                        setEditForm(null);
                      }}
                      className="cursor-pointer border px-3 py-1.5 text-xs font-medium"
                      style={{
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-secondary)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="cursor-pointer px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                      style={{
                        backgroundColor: "var(--accent-primary)",
                        color: "#ffffff", // color-ok: white text on solid accent fill
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      {saving ? "Saving…" : `Save ${terms.npc}`}
                    </button>
                  </div>
                </form>
              </Card>
            );
          }

          const showPlayerSafe =
            spoilerFilter === "all" || spoilerFilter === "player-safe";
          const showDmOnly =
            spoilerFilter === "all" || spoilerFilter === "dm-only";
          const canSpeakInline =
            detail.visibility === "public" ||
            detail.visibility === `npc:${detail.slug}`;

          return (
            <div className="mx-auto max-w-5xl space-y-4">
              {/* Folio Header */}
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
                    <p
                      className="text-sm"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {detail.role || "Unassigned"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <DocumentViewToggle showSource={showSource} onChange={setShowSource} />
                    {/* Spoiler Gate Filter Pills */}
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
                        onClick={() => setSpoilerFilter(opt.id)}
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

                {/* Voice Configuration Strip */}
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
                <Card variant="elevated">
                  <pre
                    className="overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {detail.markdown}
                  </pre>
                </Card>
              ) : (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
                <div className="min-w-0 space-y-4">
                  {/* Social Difficulty Tuning */}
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
                              void handleTuneDifficulty(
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
                              void handleTuneDifficulty(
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

                  {/* Relationships & Public Knowledge */}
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

                  {/* Inline Voice/Speak & Live NPC Dialogue (kept inline, not in drawer) */}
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

                {/* Spoiler Gate DM-Only Knowledge Column */}
                {showDmOnly && (
                  <div className="min-w-0">
                    <DMOnlyCard notes={detail.dm_only_notes} />
                  </div>
                )}
              </div>
              )}
            </div>
          );
        }}
      />

      {confirmDelete && detail && (
        <ConfirmDialog
          title={`Delete ${detail.name}?`}
          message={`Permanently delete this ${terms.npc.toLowerCase()}? This action cannot be undone.`}
          confirmLabel="Delete"
          destructive
          busy={deleting}
          error={deleteError}
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </>
  );
}
