import { useState, type FormEvent } from "react";
import {
  deleteNPC,
  getNPC,
  listNPCs,
  previewNpcDifficulty,
  updateNPC,
  type NPCDetail,
  type NPCWriteInput,
} from "../api";
import { Card } from "../components/Card";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  FolioEmptyState,
  FolioErrorBanner,
  FolioFormActions,
  FolioLoadingState,
} from "../components/FolioPrimitives";
import { SplitLedgerFolio } from "../components/SplitLedgerFolio";
import { useTerms } from "../terminology";
import { useOptionalRightDrawer } from "../workspace/RightDrawerContext";
import { NpcFields, type NpcForm } from "./EntityForms";
import { NpcDetailView, type SpoilerFilter } from "./NpcDetailView";
import type { EntityContext } from "./types";
import { useEntityFolio } from "./useEntityFolio";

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

export function NpcFolioWorkspace({
  ctx,
  initialSelectedSlug,
}: {
  ctx: EntityContext;
  initialSelectedSlug?: string | null;
}) {
  const terms = useTerms();
  const rightDrawer = useOptionalRightDrawer();
  const createdVersion =
    rightDrawer?.lastCreated?.kind === "npc"
      ? rightDrawer.lastCreated.version
      : 0;

  const folio = useEntityFolio({
    campaignSlug: ctx.campaignSlug,
    createdVersion,
    initialSelectedSlug,
    listFn: listNPCs,
    getFn: getNPC,
    deleteFn: deleteNPC,
    listErrorMessage: `Failed to load ${terms.npcs}.`,
    detailErrorMessage: `Failed to load ${terms.npc}.`,
    deleteErrorMessage: `Failed to delete ${terms.npc}.`,
  });

  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState<NpcForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [spoilerFilter, setSpoilerFilter] = useState<SpoilerFilter>("all");
  const [tuningBusy, setTuningBusy] = useState(false);

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!folio.detail || !editForm) return;
    setSaving(true);
    folio.setError(null);
    try {
      const updated = await updateNPC(
        ctx.campaignSlug,
        folio.detail.slug,
        formToNpcPayload(editForm)
      );
      folio.applyUpdated(updated);
      setEditing(false);
      setEditForm(null);
    } catch (err) {
      folio.setError(
        err instanceof Error ? err.message : `Failed to save ${terms.npc}.`
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleTuneDifficulty(
    nextDisposition: string,
    nextResistance: string
  ) {
    if (!folio.detail) return;
    setTuningBusy(true);
    folio.setError(null);
    try {
      let nextSocialStats = folio.detail.social_stats;
      let nextPosture = folio.detail.roleplay_posture;
      if (nextDisposition && nextResistance) {
        try {
          const preview = await previewNpcDifficulty(ctx.campaignSlug, {
            disposition: nextDisposition,
            resistance: nextResistance,
            social_stats: folio.detail.social_stats,
          });
          nextSocialStats = preview.social_stats;
          nextPosture = preview.roleplay_posture || nextPosture;
        } catch {
          // Fall back to saving disposition/resistance directly if preview fails
        }
      }
      const updated = await updateNPC(ctx.campaignSlug, folio.detail.slug, {
        name: folio.detail.name,
        role: folio.detail.role,
        visibility: folio.detail.visibility,
        voice: folio.detail.voice,
        relationships: folio.detail.relationships,
        public_knowledge: folio.detail.public_knowledge,
        dm_only_notes: folio.detail.dm_only_notes,
        disposition: nextDisposition || null,
        resistance: nextResistance || null,
        social_stats: nextSocialStats,
        roleplay_posture: nextPosture,
      });
      folio.setDetail(updated);
      folio.setItems((prev) =>
        prev.map((item) => (item.slug === updated.slug ? updated : item))
      );
    } catch (err) {
      folio.setError(
        err instanceof Error ? err.message : "Failed to update social difficulty."
      );
    } finally {
      setTuningBusy(false);
    }
  }

  const overflowActions = folio.detail
    ? [
        {
          label: editing ? "Cancel Edit" : `Edit ${terms.npc}`,
          onClick: () => {
            if (editing) {
              setEditing(false);
              setEditForm(null);
            } else if (folio.detail) {
              setEditForm(npcToForm(folio.detail));
              setEditing(true);
            }
          },
        },
        {
          label: `Delete ${terms.npc}`,
          destructive: true,
          onClick: folio.openConfirmDelete,
        },
      ]
    : [];

  return (
    <>
      <SplitLedgerFolio
        title={terms.npcs}
        countLabel={`${folio.items.length} ${folio.items.length === 1 ? "entry" : "entries"}`}
        filterPlaceholder={`Filter ${terms.npcs.toLowerCase()}...`}
        items={folio.items}
        selectedId={folio.selectedSlug}
        onSelect={(slug) => {
          folio.setSelectedSlug(slug);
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
        loading={folio.loading}
        emptyListMessage={`No ${terms.npcs.toLowerCase()} yet.`}
        renderFolio={() => {
          if (folio.error) {
            return <FolioErrorBanner error={folio.error} variant="box" />;
          }
          if (folio.detailLoading) {
            return <FolioLoadingState label={`Loading ${terms.npc.toLowerCase()}…`} />;
          }
          if (!folio.detail) {
            return (
              <FolioEmptyState
                centered
                message={`Select a ${terms.npc.toLowerCase()} from the ledger or create a new one.`}
              />
            );
          }
          if (editing && editForm) {
            return (
              <Card variant="elevated" bodyClassName="space-y-4">
                <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
                  <NpcFields
                    form={editForm}
                    setField={(k, v) =>
                      setEditForm((prev) => (prev ? { ...prev, [k]: v } : prev))
                    }
                    ctx={ctx}
                    editingSlug={folio.detail.slug}
                  />
                  <FolioFormActions
                    saving={saving}
                    saveLabel={`Save ${terms.npc}`}
                    onCancel={() => {
                      setEditing(false);
                      setEditForm(null);
                    }}
                  />
                </form>
              </Card>
            );
          }

          return (
            <NpcDetailView
              detail={folio.detail}
              ctx={ctx}
              showSource={folio.showSource}
              onShowSourceChange={folio.setShowSource}
              spoilerFilter={spoilerFilter}
              onSpoilerFilterChange={setSpoilerFilter}
              tuningBusy={tuningBusy}
              onTuneDifficulty={(d, r) => void handleTuneDifficulty(d, r)}
            />
          );
        }}
      />

      {folio.confirmDelete && folio.detail && (
        <ConfirmDialog
          title={`Delete ${folio.detail.name}?`}
          message={`Permanently delete this ${terms.npc.toLowerCase()}? This action cannot be undone.`}
          confirmLabel="Delete"
          destructive
          busy={folio.deleting}
          error={folio.deleteError}
          onConfirm={() => void folio.handleConfirmDelete()}
          onCancel={() => folio.setConfirmDelete(false)}
        />
      )}
    </>
  );
}
