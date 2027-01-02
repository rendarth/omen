import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, LayoutDashboard } from "lucide-react";
import {
  createSession,
  deleteSession,
  getSession,
  listSessions,
  updateSession,
  type SessionDetail,
} from "../api";
import {
  FolioDeleteDialog,
  FolioDetailToolbar,
  FolioEditHeader,
  FolioEmptyState,
  FolioErrorBanner,
  FolioSourcePre,
  PRIMARY_BUTTON_STYLE,
} from "../components/FolioPrimitives";
import { SplitLedgerFolio } from "../components/SplitLedgerFolio";
import { useOptionalDiceRoller } from "../dice/DiceRollerContext";
import { DocumentViewToggle } from "../DocumentViewToggle";
import { useTerms } from "../terminology";
import { AdventureRailRibbon } from "../workspace/AdventureRailRibbon";
import { useOptionalRightDrawer } from "../workspace/RightDrawerContext";
import { SessionFields, type SessionForm } from "./EntityForms";
import { GenerateNextSessionPanel } from "./GenerateNextSessionPanel";
import { SessionView } from "./SessionView";
import type { EntityContext } from "./types";
import { useEntityFolio } from "./useEntityFolio";

export { SessionView } from "./SessionView";

const EMPTY_FORM: SessionForm = {
  title: "",
  number: "",
  visibility: "public",
  prep: "",
  playLog: "",
  recap: "",
  dmOnly: "",
  toneOverride: null,
};

function toForm(d: SessionDetail): SessionForm {
  return {
    title: d.title,
    number: d.session_number !== null ? String(d.session_number) : "",
    visibility: d.visibility,
    prep: d.prep,
    playLog: d.play_log,
    recap: d.recap,
    dmOnly: d.dm_only_notes,
    toneOverride: d.tone_override ?? null,
  };
}

interface SessionFolioWorkspaceProps {
  ctx: EntityContext;
  initialSelectedSlug?: string | null;
  liveMode?: boolean;
}

export function SessionFolioWorkspace({
  ctx,
  initialSelectedSlug,
  liveMode = false,
}: SessionFolioWorkspaceProps) {
  const terms = useTerms();
  const rightDrawer = useOptionalRightDrawer();
  const diceRoller = useOptionalDiceRoller();
  const createdVersion =
    rightDrawer?.lastCreated?.kind === "session"
      ? rightDrawer.lastCreated.version
      : 0;

  const folio = useEntityFolio({
    campaignSlug: ctx.campaignSlug,
    createdVersion,
    initialSelectedSlug,
    listFn: listSessions,
    getFn: getSession,
    deleteFn: deleteSession,
    listErrorMessage: `Failed to load ${terms.sessions}.`,
    detailErrorMessage: `Failed to load ${terms.session.toLowerCase()}.`,
    deleteErrorMessage: `Failed to delete ${terms.session.toLowerCase()}.`,
  });

  const [mode, setMode] = useState<"view" | "create" | "edit">("view");
  const [form, setForm] = useState<SessionForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [tableDeskFocused, setTableDeskFocused] = useState(false);
  const isTableDesk = liveMode || tableDeskFocused;

  const setActiveSession = diceRoller?.setActiveSession;
  const activeDetailSlug = folio.detail?.slug ?? null;
  const activeDetailTitle = folio.detail?.title ?? null;

  useEffect(() => {
    if (!setActiveSession) return;
    if (activeDetailSlug) {
      setActiveSession({
        campaignSlug: ctx.campaignSlug,
        sessionSlug: activeDetailSlug,
        sessionTitle: activeDetailTitle ?? activeDetailSlug,
      });
    } else {
      setActiveSession(null);
    }
    return () => setActiveSession(null);
  }, [setActiveSession, ctx.campaignSlug, activeDetailSlug, activeDetailTitle]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    folio.setError(null);
    try {
      const parsedNum = form.number.trim() === "" ? null : Number(form.number);
      const payload = {
        title: form.title.trim(),
        session_number:
          parsedNum !== null && !Number.isNaN(parsedNum) ? parsedNum : null,
        visibility: form.visibility,
        prep: form.prep,
        play_log: form.playLog,
        recap: form.recap,
        dm_only_notes: form.dmOnly,
        tone_override: form.toneOverride,
      };
      const saved =
        mode === "edit" && folio.detail
          ? await updateSession(ctx.campaignSlug, folio.detail.slug, payload)
          : await createSession(ctx.campaignSlug, payload);
      await folio.refreshList();
      folio.setSelectedSlug(saved.slug);
      folio.setDetail(saved);
      setMode("view");
    } catch (err) {
      folio.setError(err instanceof Error ? err.message : "Failed to save.");
    } finally {
      setSaving(false);
    }
  }

  function handleSessionGenerated(generated: SessionDetail) {
    setGenerateOpen(false);
    void folio.refreshList();
    folio.setSelectedSlug(generated.slug);
    folio.setDetail(generated);
  }

  const generatePanel =
    generateOpen && folio.detail ? (
      <div className="border-b p-4" style={{ borderColor: "var(--border-subtle)" }}>
        <GenerateNextSessionPanel
          campaignSlug={ctx.campaignSlug}
          previousSessionSlug={folio.detail.slug}
          onClose={() => setGenerateOpen(false)}
          onGenerated={handleSessionGenerated}
        />
      </div>
    ) : null;

  if (isTableDesk && folio.detail && mode === "view") {
    const detail = folio.detail;
    return (
      <div
        data-live-focus="true"
        className="flex h-full min-h-0 flex-col space-y-5 overflow-y-auto p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {!liveMode && (
              <button
                type="button"
                onClick={() => setTableDeskFocused(false)}
                className="inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-1.5 text-xs font-medium"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>Back to {terms.sessions}</span>
              </button>
            )}
            <h2
              className="text-xl font-semibold"
              style={{
                fontFamily: "var(--font-display)",
                color: "var(--text-primary)",
              }}
            >
              {detail.title}
            </h2>
          </div>
          <DocumentViewToggle
            showSource={folio.showSource}
            onChange={folio.setShowSource}
          />
        </div>

        <AdventureRailRibbon
          campaignSlug={ctx.campaignSlug}
          previousSessionSlug={detail.slug}
          onOpenGenerateNextSession={() => setGenerateOpen((prev) => !prev)}
          onSessionGenerated={handleSessionGenerated}
        />

        {generatePanel}

        {folio.showSource ? (
          <FolioSourcePre markdown={detail.markdown} />
        ) : (
          <SessionView detail={detail} ctx={ctx} onDetailUpdated={folio.setDetail} />
        )}
      </div>
    );
  }

  const overflowActions = [
    {
      label: `Generate Next ${terms.session}`,
      onClick: () => setGenerateOpen((prev) => !prev),
    },
    ...(folio.detail
      ? [
          {
            label: `Delete ${terms.session}`,
            destructive: true,
            onClick: folio.openConfirmDelete,
          },
        ]
      : []),
  ];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <FolioErrorBanner error={folio.error} />
      {generatePanel}

      <div className="min-h-0 flex-1">
        <SplitLedgerFolio
          title={terms.sessions}
          countLabel={`${folio.items.length} ${folio.items.length === 1 ? terms.session.toLowerCase() : terms.sessions.toLowerCase()}`}
          filterPlaceholder={`Filter ${terms.sessions.toLowerCase()}…`}
          items={folio.items}
          selectedId={folio.selectedSlug}
          onSelect={(slug) => {
            folio.setSelectedSlug(slug);
            setMode("view");
          }}
          getItemKey={(s) => s.slug}
          getItemTitle={(s) => s.title}
          getItemSubline={(s) =>
            `${s.session_number !== null ? `#${s.session_number} · ` : ""}${s.slug}.md`
          }
          getItemBadge={(s) =>
            s.session_number !== null ? (
              <span
                className="border px-1.5 py-0.5 font-mono text-[10px]"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-muted)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                #{s.session_number}
              </span>
            ) : null
          }
          primaryAction={{
            label: `New ${terms.session}`,
            onClick: () => {
              if (rightDrawer) {
                rightDrawer.openCreate("session");
              } else {
                setForm(EMPTY_FORM);
                setMode("create");
              }
            },
          }}
          overflowActions={overflowActions}
          loading={folio.loading}
          emptyListMessage={`No ${terms.sessions.toLowerCase()} yet.`}
          renderFolio={() => {
            if (mode === "create" || mode === "edit") {
              return (
                <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
                  <FolioEditHeader
                    title={
                      mode === "edit"
                        ? `Edit ${folio.detail?.title ?? ""}`
                        : `New ${terms.session}`
                    }
                    saving={saving}
                    saveLabel="Save Markdown"
                    onCancel={() => setMode("view")}
                  />
                  <SessionFields
                    form={form}
                    setField={(k, v) => setForm((prev) => ({ ...prev, [k]: v }))}
                    ctx={ctx}
                  />
                </form>
              );
            }

            if (!folio.detail) {
              return (
                <FolioEmptyState
                  message={`Select a ${terms.session.toLowerCase()} from the ledger or create a new one.`}
                />
              );
            }

            const detail = folio.detail;
            return (
              <div className="space-y-5">
                <header
                  className="flex flex-wrap items-start justify-between gap-3 border-b pb-4"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div>
                    <h3
                      className="text-2xl font-semibold"
                      style={{
                        fontFamily: "var(--font-display)",
                        color: "var(--text-primary)",
                      }}
                    >
                      {detail.title}
                    </h3>
                    <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                      {detail.session_number !== null
                        ? `${terms.session} #${detail.session_number}`
                        : terms.session}
                    </p>
                  </div>

                  <FolioDetailToolbar
                    showSource={folio.showSource}
                    onShowSourceChange={folio.setShowSource}
                    onEdit={() => {
                      setForm(toForm(detail));
                      setMode("edit");
                    }}
                    leading={
                      <button
                        type="button"
                        onClick={() => setTableDeskFocused(true)}
                        className="inline-flex cursor-pointer items-center gap-1.5 border px-3 py-1.5 text-xs font-medium"
                        style={PRIMARY_BUTTON_STYLE}
                      >
                        <LayoutDashboard
                          className="h-3.5 w-3.5"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span>Open Table Desk</span>
                      </button>
                    }
                  />
                </header>

                {folio.showSource ? (
                  <FolioSourcePre markdown={detail.markdown} />
                ) : (
                <SessionView
                  detail={detail}
                  ctx={ctx}
                  onDetailUpdated={folio.setDetail}
                />
              )}
              </div>
            );
          }}
        />
      </div>
      {folio.detail && (
        <FolioDeleteDialog
          {...folio.deleteDialogProps(
            folio.detail.title,
            terms.session.toLowerCase()
          )}
        />
      )}
    </div>
  );
}
