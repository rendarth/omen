import { FormEvent, useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { Card } from "../components/Card";
import { DocumentViewToggle } from "../DocumentViewToggle";
import { useOptionalDiceRoller } from "../dice/DiceRollerContext";
import type { EntityKind } from "./entityKinds";
import { GenerateNextSessionPanel } from "./GenerateNextSessionPanel";
import { AdventureRailRibbon } from "../workspace/AdventureRailRibbon";
import { useTerms } from "../terminology";
import { entityLabels } from "./types";
import type { EntityContext } from "./types";
import {
  DMOnlyPill,
  EntityListItem,
  FormActions,
  PRIMARY_BTN_STYLE,
} from "./ui";

type Mode = "view" | "create" | "edit";

interface LoadOptions {
  selectSlug?: string;
  autoSelectFirst?: boolean;
}

interface EntityWorkspaceProps<
  S extends { slug: string },
  D extends { slug: string; visibility?: string; markdown: string },
  F,
> {
  kind: EntityKind<S, D, F>;
  ctx: EntityContext;
  /** Optional callback invoked when a derived entity is generated (e.g. next Session). */
  onGenerateNextSession?: (session: D) => void;
  /** Optional slug to select on initial load (e.g. Session 0 after campaign creation). */
  initialSelectedSlug?: string | null;
  /** When true on Sessions, focuses the Tri-Pane Table Desk by collapsing the session list rail. */
  liveMode?: boolean;
}

/**
 * List + document workspace for one kind of campaign entity. All the
 * select / create / edit / save / delete behaviour lives here; the kind only
 * describes its own fields. Mount with `key` so switching campaign or kind
 * resets the state.
 */
export function EntityWorkspace<
  S extends { slug: string },
  D extends { slug: string; visibility?: string; markdown: string },
  F,
>({ kind, ctx, onGenerateNextSession, initialSelectedSlug, liveMode }: EntityWorkspaceProps<S, D, F>) {
  const terms = useTerms();
  const liveFocused = Boolean(liveMode && kind.tab === "sessions");
  const diceRoller = useOptionalDiceRoller();
  const { campaignSlug } = ctx;
  const tabLabels = entityLabels(terms)[kind.tab];

  const [items, setItems] = useState<S[]>([]);
  const [selected, setSelected] = useState<D | null>(null);
  const [form, setForm] = useState<F | null>(null);
  const [mode, setMode] = useState<Mode>("view");
  const [showSource, setShowSource] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);

  /**
   * Loads the list (and optionally one entry). All state updates happen in
   * async callbacks guarded by `isCancelled`, so the mount effect below stays
   * free of synchronous setState.
   */
  const load = useCallback(
    async (options: LoadOptions = {}, isCancelled: () => boolean = () => false) => {
      try {
        const list = await kind.list(campaignSlug);
        if (isCancelled()) return;
        setItems(list);
        if (options.selectSlug) {
          const detail = await kind.get(campaignSlug, options.selectSlug);
          if (!isCancelled()) setSelected(detail);
        } else if (list.length === 0) {
          setSelected(null);
        } else if (options.autoSelectFirst) {
          const detail = await kind.get(campaignSlug, list[0].slug);
          if (!isCancelled()) setSelected(detail);
        }
      } catch (err) {
        if (isCancelled()) return;
        setError(
          err instanceof Error
            ? err.message
            : `Failed to load ${terms.campaign} entities`
        );
      } finally {
        if (!isCancelled()) setLoading(false);
      }
    },
    [kind, campaignSlug, terms]
  );

  /** Handler-driven reloads announce themselves; the mount load starts silent. */
  const refresh = useCallback(
    async (options: LoadOptions = {}) => {
      setLoading(true);
      setError(null);
      await load(options);
    },
    [load]
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await load(
        initialSelectedSlug
          ? { selectSlug: initialSelectedSlug }
          : { autoSelectFirst: true },
        () => cancelled
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [load, initialSelectedSlug]);

  const setActiveSession = diceRoller?.setActiveSession;
  useEffect(() => {
    if (!setActiveSession) return;
    if (kind.tab !== "sessions") {
      setActiveSession((prev) =>
        prev && prev.campaignSlug !== campaignSlug ? null : prev
      );
      return;
    }
    if (selected) {
      const title =
        "title" in selected && typeof selected.title === "string"
          ? selected.title
          : selected.slug;
      setActiveSession({
        campaignSlug,
        sessionSlug: selected.slug,
        sessionTitle: title,
      });
    } else {
      setActiveSession(null);
    }
  }, [setActiveSession, kind.tab, campaignSlug, selected]);

  function resetTransient() {
    setError(null);
    setShowSource(false);
    setConfirmingDelete(false);
  }

  function openCreateForm() {
    resetTransient();
    setForm(kind.emptyForm(items));
    setMode("create");
  }

  function openEditForm() {
    resetTransient();
    if (!selected) return;
    setForm(kind.toForm(selected));
    setMode("edit");
  }

  async function handleSelectItem(slug: string) {
    resetTransient();
    setMode("view");
    try {
      setSelected(await kind.get(campaignSlug, slug));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load item");
    }
  }

  function handleGenerateNextSession(session: D) {
    resetTransient();
    setGenerateOpen(false);
    setSelected(session);
    setForm(kind.toForm(session));
    setMode("edit");
    void refresh({ selectSlug: session.slug });
    onGenerateNextSession?.(session);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (form === null) return;
    if (mode === "edit" && !selected) {
      setError("Select an entry before saving.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const saved = await kind.save(
        campaignSlug,
        form,
        mode === "edit" && selected ? selected.slug : null
      );
      setSelected(saved);
      setMode("view");
      await refresh({ selectSlug: saved.slug });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to save ${tabLabels.singular}`
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    setError(null);
    setConfirmingDelete(false);
    try {
      if (selected) {
        await kind.remove(campaignSlug, selected.slug);
        setSelected(null);
      }
      setMode("view");
      await refresh({ autoSelectFirst: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete entry");
    }
  }

  function setField<K extends keyof F>(key: K, value: F[K]) {
    setForm((prev) => (prev === null ? prev : { ...prev, [key]: value }));
  }

  const listItems = items.map((s) => ({ slug: s.slug, ...kind.listItem(s) }));
  const previousSessionSlug =
    kind.tab === "sessions" ? (selected?.slug ?? items[0]?.slug ?? null) : null;

  return (
    <Card padding="none">
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <h2
          className="text-lg font-medium tracking-tight"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {tabLabels.plural}
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          {kind.tab === "sessions" && (
            <button
              type="button"
              onClick={() => setGenerateOpen((open) => !open)}
              disabled={!previousSessionSlug}
              title={
                previousSessionSlug
                  ? undefined
                  : `Create a ${tabLabels.singular.toLowerCase()} first to generate the next one`
              }
              className="inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
              style={{
                borderColor: "var(--border-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
              Generate Next {tabLabels.singular}
            </button>
          )}
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
            style={PRIMARY_BTN_STYLE}
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            New {tabLabels.singular}
          </button>
        </div>
      </div>

      {kind.tab === "sessions" && (
        <AdventureRailRibbon
          campaignSlug={campaignSlug}
          previousSessionSlug={previousSessionSlug}
          onOpenGenerateNextSession={() => setGenerateOpen((open) => !open)}
          onSessionGenerated={(created) =>
            handleGenerateNextSession(created as unknown as D)
          }
        />
      )}

      {kind.tab === "sessions" && generateOpen && previousSessionSlug && (
        <GenerateNextSessionPanel
          campaignSlug={campaignSlug}
          previousSessionSlug={previousSessionSlug}
          onGenerated={(created) =>
            handleGenerateNextSession(created as unknown as D)
          }
          onClose={() => setGenerateOpen(false)}
        />
      )}

      {error && (
        <div
          className="border-b px-4 py-2.5 text-xs"
          style={{
            borderColor: "var(--danger)",
            backgroundColor: "var(--danger-subtle)",
            color: "var(--text-primary)",
          }}
        >
          {error}
        </div>
      )}

      <div
        data-live-focus={liveFocused ? "true" : "false"}
        className={
          liveFocused
            ? "grid min-h-[360px] grid-cols-1"
            : "grid min-h-[360px] md:grid-cols-[240px_minmax(0,1fr)]"
        }
      >
        {!liveFocused && (
        <aside
          className="min-w-0 border-b p-3 md:border-r md:border-b-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div
            className="mb-2 px-2 font-mono text-[11px] uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            {campaignSlug}/{kind.tab}/
          </div>
          {loading ? (
            <p className="px-2 py-3 text-xs" style={{ color: "var(--text-muted)" }}>
              Loading...
            </p>
          ) : listItems.length === 0 ? (
            <p className="px-2 py-3 text-xs" style={{ color: "var(--text-muted)" }}>
              No {tabLabels.plural.toLowerCase()} yet.
            </p>
          ) : (
            <div className="space-y-1">
              {listItems.map((item) => (
                <EntityListItem
                  key={item.slug}
                  title={item.title}
                  subtitle={item.subtitle}
                  isDmOnly={item.isDmOnly}
                  selected={mode === "view" && selected?.slug === item.slug}
                  onSelect={() => void handleSelectItem(item.slug)}
                />
              ))}
            </div>
          )}
        </aside>
        )}

        <div className="min-w-0 p-5">
          {mode !== "view" && form !== null ? (
            <form
              onSubmit={(e) => void handleSave(e)}
              className="space-y-4"
            >
              <h3 className="text-base font-semibold">
                {mode === "create" ? "New" : "Edit"} {tabLabels.singular}
              </h3>
              <kind.Fields
                form={form}
                setField={setField}
                ctx={ctx}
                editingSlug={mode === "edit" && selected ? selected.slug : null}
              />
              <FormActions saving={saving} onCancel={() => setMode("view")} />
            </form>
          ) : selected ? (
            <article className="space-y-5">
              <header
                className="flex flex-wrap items-start justify-between gap-3 border-b pb-3"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-semibold">
                      {kind.heading(selected)}
                    </h3>
                    {selected.visibility === "dm-only" && (
                      <DMOnlyPill label="DM Only File" />
                    )}
                  </div>
                  <p
                    className="mt-0.5 font-mono text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {campaignSlug}/{kind.tab}/{selected.slug}.md
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <DocumentViewToggle showSource={showSource} onChange={setShowSource} />
                  <button
                    type="button"
                    onClick={openEditForm}
                    className="inline-flex items-center gap-1 border px-2.5 py-1 text-xs"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Edit
                  </button>
                  {confirmingDelete ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleConfirmDelete()}
                        className="border px-2.5 py-1 text-xs font-medium"
                        style={{
                          borderColor: "var(--danger)",
                          backgroundColor: "var(--danger-subtle)",
                          color: "var(--danger)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(false)}
                        className="border px-2.5 py-1 text-xs"
                        style={{
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-secondary)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(true)}
                      className="inline-flex items-center gap-1 border px-2.5 py-1 text-xs"
                      style={{
                        borderColor: "var(--border-subtle)",
                        color: "var(--danger)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Delete
                    </button>
                  )}
                </div>
              </header>
              {showSource ? (
                <pre
                  className="overflow-x-auto whitespace-pre-wrap border p-4 text-xs leading-relaxed"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-primary)",
                    borderRadius: "var(--radius-sm)",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  {selected.markdown}
                </pre>
              ) : (
                <kind.View
                  detail={selected}
                  ctx={ctx}
                  onDetailUpdated={setSelected}
                />
              )}
            </article>
          ) : (
            <div className="py-12 text-center">
              <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                Select a {tabLabels.singular.toLowerCase()} or create a new one
                to persist it as Markdown.
              </p>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
