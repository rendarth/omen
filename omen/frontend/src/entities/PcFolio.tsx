import { useState, type FormEvent } from "react";
import {
  deletePC,
  getPC,
  listPCs,
  updatePC,
  type PCDetail,
  type PCWriteInput,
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
import { PCFields, PCView, type PCForm } from "./PCCharacterSheet";
import type { EntityContext } from "./types";
import { useEntityFolio } from "./useEntityFolio";

function pcToForm(d: PCDetail): PCForm {
  return {
    name: d.name,
    active: d.active,
    level: d.level === null ? "" : String(d.level),
    hpCurrent: d.hp_current === null ? "" : String(d.hp_current),
    hpMax: d.hp_max === null ? "" : String(d.hp_max),
    stats: { ...d.stats },
    resources: { ...d.resources },
    statuses: [...d.statuses],
    inventory: d.inventory,
    notes: d.notes,
    dmOnly: d.dm_only_notes,
  };
}

function parseOptionalInt(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isNaN(n) ? null : Math.trunc(n);
}

function formToPcPayload(f: PCForm): PCWriteInput {
  return {
    name: f.name.trim(),
    active: f.active,
    level: parseOptionalInt(f.level),
    hp_current: parseOptionalInt(f.hpCurrent),
    hp_max: parseOptionalInt(f.hpMax),
    stats: f.stats,
    resources: f.resources,
    statuses: f.statuses,
    inventory: f.inventory,
    notes: f.notes,
    dm_only_notes: f.dmOnly,
  };
}

export function PcFolioWorkspace({
  ctx,
  initialSelectedSlug,
}: {
  ctx: EntityContext;
  initialSelectedSlug?: string | null;
}) {
  const terms = useTerms();
  const rightDrawer = useOptionalRightDrawer();
  const createdVersion =
    rightDrawer?.lastCreated?.kind === "pc"
      ? rightDrawer.lastCreated.version
      : 0;

  const folio = useEntityFolio({
    campaignSlug: ctx.campaignSlug,
    createdVersion,
    initialSelectedSlug,
    listFn: listPCs,
    getFn: getPC,
    deleteFn: deletePC,
    listErrorMessage: `Failed to load ${terms.pcs}.`,
    detailErrorMessage: `Failed to load ${terms.pc}.`,
    deleteErrorMessage: `Failed to delete ${terms.pc}.`,
  });

  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState<PCForm | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!folio.detail || !editForm) return;
    setSaving(true);
    folio.setError(null);
    try {
      const updated = await updatePC(
        ctx.campaignSlug,
        folio.detail.slug,
        formToPcPayload(editForm)
      );
      folio.applyUpdated(updated);
      setEditing(false);
      setEditForm(null);
    } catch (err) {
      folio.setError(
        err instanceof Error ? err.message : `Failed to save ${terms.pc}.`
      );
    } finally {
      setSaving(false);
    }
  }

  const overflowActions = folio.detail
    ? [
        {
          label: editing ? "Cancel Edit" : `Edit ${terms.pc}`,
          onClick: () => {
            if (editing) {
              setEditing(false);
              setEditForm(null);
            } else if (folio.detail) {
              setEditForm(pcToForm(folio.detail));
              setEditing(true);
            }
          },
        },
        {
          label: `Delete ${terms.pc}`,
          destructive: true,
          onClick: folio.openConfirmDelete,
        },
      ]
    : [];

  return (
    <>
      <SplitLedgerFolio
        title={terms.pcs}
        countLabel={`${folio.items.length} ${folio.items.length === 1 ? "entry" : "entries"}`}
        filterPlaceholder={`Filter ${terms.pcs.toLowerCase()}...`}
        items={folio.items}
        selectedId={folio.selectedSlug}
        onSelect={(slug) => {
          folio.setSelectedSlug(slug);
          setEditing(false);
          setEditForm(null);
        }}
        getItemKey={(p) => p.slug}
        getItemTitle={(p) => p.name}
        getItemSubline={(p) =>
          [
            p.level !== null ? `Lv ${p.level}` : null,
            p.hp_current !== null || p.hp_max !== null
              ? `HP ${p.hp_current ?? "—"}/${p.hp_max ?? "—"}`
              : null,
            p.active ? "Active" : "Inactive",
          ]
            .filter(Boolean)
            .join(" · ")
        }
        primaryAction={{
          label: `New ${terms.pc}`,
          onClick: () => rightDrawer?.openCreate("pc"),
        }}
        overflowActions={overflowActions}
        loading={folio.loading}
        emptyListMessage={`No ${terms.pcs.toLowerCase()} yet.`}
        renderFolio={() => {
          if (folio.error) {
            return <FolioErrorBanner error={folio.error} variant="box" />;
          }
          if (folio.detailLoading) {
            return <FolioLoadingState label={`Loading ${terms.pc.toLowerCase()}…`} />;
          }
          if (!folio.detail) {
            return (
              <FolioEmptyState
                centered
                message={`Select a ${terms.pc.toLowerCase()} from the ledger or create a new one.`}
              />
            );
          }
          if (editing && editForm) {
            return (
              <Card variant="elevated" bodyClassName="space-y-4">
                <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
                  <PCFields
                    form={editForm}
                    setField={(k, v) =>
                      setEditForm((prev) => (prev ? { ...prev, [k]: v } : prev))
                    }
                    ctx={ctx}
                    editingSlug={folio.detail.slug}
                  />
                  <FolioFormActions
                    saving={saving}
                    saveLabel={`Save ${terms.pc}`}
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
            <PCView
              detail={folio.detail}
              ctx={ctx}
              onDetailUpdated={(updated) => {
                folio.setDetail(updated);
                folio.setItems((prev) =>
                  prev.map((item) => (item.slug === updated.slug ? updated : item))
                );
              }}
            />
          );
        }}
      />

      {folio.confirmDelete && folio.detail && (
        <ConfirmDialog
          title={`Delete ${folio.detail.name}?`}
          message={`Permanently delete this ${terms.pc.toLowerCase()}? This action cannot be undone.`}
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
