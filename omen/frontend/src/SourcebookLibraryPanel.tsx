import { type CSSProperties, useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import {
  attachSourcebookToCampaign,
  attachSourcebookToProfile,
  deleteSourcebook,
  detachSourcebookFromCampaign,
  detachSourcebookFromProfile,
  listCampaignSourcebooks,
  listSourcebooks,
  resyncSourcebook,
  searchCampaignSourcebooks,
  searchSourcebooks,
  updateSourcebookTags,
} from "./api";
import {
  SOURCEBOOK_TAGS,
  type CampaignSourcebookSummary,
  type SourcebookSearchResult,
  type SourcebookSummary,
} from "./api/types";
import { ConfirmDialog } from "./components/ConfirmDialog";
import {
  SplitLedgerFolio,
  type SplitLedgerOverflowAction,
} from "./components/SplitLedgerFolio";
import { DMOnlyPill } from "./entities/ui";
import { SourcebookSearchSection } from "./SourcebookSearchSection";
import { useTerms } from "./terminology";
import { useOptionalRightDrawer } from "./workspace/RightDrawerContext";

const DM_ONLY_SURFACE_STYLE: CSSProperties = {
  borderColor: "var(--border-subtle)",
  borderLeftColor: "var(--spoiler-dm-border)",
  backgroundColor: "var(--spoiler-dm-bg)",
  borderRadius: "var(--radius-sm)",
};

function toggleButtonStyle(
  active: boolean,
  inactiveColor = "var(--text-secondary)"
): CSSProperties {
  return {
    borderColor: active ? "var(--accent-primary)" : "var(--border-subtle)",
    backgroundColor: active ? "var(--accent-subtle)" : "transparent",
    color: active ? "var(--accent-primary)" : inactiveColor,
    borderRadius: "var(--radius-sm)",
  };
}

interface SourcebookLibraryPanelProps {
  profileId?: string;
  profileName?: string;
  campaignSlug?: string;
  campaignName?: string;
}

export function SourcebookLibraryPanel({
  profileId,
  profileName,
  campaignSlug,
  campaignName,
}: SourcebookLibraryPanelProps) {
  const terms = useTerms();
  const rightDrawer = useOptionalRightDrawer();

  const [library, setLibrary] = useState<SourcebookSummary[]>([]);
  const [campaignBooks, setCampaignBooks] = useState<
    CampaignSourcebookSummary[]
  >([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resyncingId, setResyncingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmDeleteBook, setConfirmDeleteBook] =
    useState<SourcebookSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const hasCampaignContext = Boolean(campaignSlug && profileId);
  const [query, setQuery] = useState("");
  const [searchScope, setSearchScope] = useState<"campaign" | "library">(
    hasCampaignContext ? "campaign" : "library"
  );
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SourcebookSearchResult[] | null>(null);

  const lastCreatedVersion =
    rightDrawer?.lastCreated?.kind === "sourcebook"
      ? rightDrawer.lastCreated.version
      : 0;

  useEffect(() => {
    let cancelled = false;
    const load = campaignSlug
      ? Promise.all([listSourcebooks(), listCampaignSourcebooks(campaignSlug)])
      : listSourcebooks().then(
          (allBooks) => [allBooks, [] as CampaignSourcebookSummary[]] as const
        );
    load
      .then(([allBooks, scopedBooks]) => {
        if (cancelled) return;
        setLibrary(allBooks);
        setCampaignBooks(scopedBooks);
        setSelectedId((prev) =>
          prev && allBooks.some((b) => b.id === prev)
            ? prev
            : allBooks[0]?.id ?? null
        );
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Failed to load Sourcebooks."
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [campaignSlug, profileId, lastCreatedVersion]);

  const campaignBookMap = new Map(campaignBooks.map((b) => [b.id, b]));
  const selectedBook =
    library.find((b) => b.id === selectedId) ?? library[0] ?? null;

  const handleToggleBookTag = async (book: SourcebookSummary, tag: string) => {
    const nextTags = book.tags.includes(tag)
      ? book.tags.filter((t) => t !== tag)
      : [...book.tags, tag];
    setBusyId(book.id);
    setError(null);
    try {
      const updated = await updateSourcebookTags(book.id, nextTags);
      setLibrary((prev) => prev.map((b) => (b.id === book.id ? updated : b)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update tags.");
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleAttachment = async (
    book: SourcebookSummary,
    scope: "profile" | "campaign",
    attached: boolean
  ) => {
    if (!profileId || !campaignSlug) return;
    setBusyId(book.id);
    setError(null);
    try {
      if (scope === "profile") {
        if (attached) {
          await detachSourcebookFromProfile(profileId, book.id);
        } else {
          await attachSourcebookToProfile(profileId, book.id);
        }
      } else if (attached) {
        await detachSourcebookFromCampaign(campaignSlug, book.id);
      } else {
        const synced = await attachSourcebookToCampaign(campaignSlug, book.id);
        if (synced.parse_warning) {
          setError(synced.parse_warning);
        } else if (
          synced.bestiary_entries_synced &&
          synced.bestiary_entries_synced > 0
        ) {
          setStatusMessage(
            `Attached ${book.filename} and populated ${synced.bestiary_entries_synced} ${terms.bestiary} ${synced.bestiary_entries_synced === 1 ? "entry" : "entries"}.`
          );
        }
      }
      setCampaignBooks(await listCampaignSourcebooks(campaignSlug));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update attachment."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleResync = async (book: SourcebookSummary) => {
    setBusyId(book.id);
    setResyncingId(book.id);
    setError(null);
    setStatusMessage(null);
    try {
      const updated = await resyncSourcebook(book.id, campaignSlug);
      setLibrary((prev) => prev.map((b) => (b.id === book.id ? updated : b)));
      if (updated.parse_warning) {
        setError(updated.parse_warning);
      } else {
        const bestiaryNote =
          updated.bestiary_entries_synced && updated.bestiary_entries_synced > 0
            ? `, ${updated.bestiary_entries_synced} ${terms.bestiary} ${updated.bestiary_entries_synced === 1 ? "entry" : "entries"}`
            : "";
        setStatusMessage(
          `Resynced ${updated.filename} (${updated.chunk_count} ${updated.chunk_count === 1 ? "chunk" : "chunks"}${bestiaryNote}).`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to resync Sourcebook."
      );
    } finally {
      setBusyId(null);
      setResyncingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteBook) return;
    const bookId = confirmDeleteBook.id;
    setBusyId(bookId);
    setDeleteError(null);
    try {
      await deleteSourcebook(bookId);
      setLibrary((prev) => {
        const next = prev.filter((b) => b.id !== bookId);
        setSelectedId((curr) =>
          curr === bookId ? next[0]?.id ?? null : curr
        );
        return next;
      });
      setCampaignBooks((prev) => prev.filter((b) => b.id !== bookId));
      setResults((prev) =>
        prev ? prev.filter((r) => r.sourcebook_id !== bookId) : null
      );
      setConfirmDeleteBook(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Failed to delete Sourcebook."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearching(true);
    setError(null);
    try {
      const hits =
        searchScope === "campaign" && campaignSlug
          ? await searchCampaignSourcebooks(campaignSlug, trimmed, 8)
          : await searchSourcebooks(trimmed, 8);
      setResults(hits);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setSearching(false);
    }
  };

  const overflowActions: SplitLedgerOverflowAction[] = selectedBook
    ? [
        {
          label:
            resyncingId === selectedBook.id ? "Resyncing..." : "Force Resync",
          disabled: busyId === selectedBook.id,
          onClick: () => void handleResync(selectedBook),
        },
        {
          label: "Delete Sourcebook",
          destructive: true,
          disabled: busyId === selectedBook.id,
          onClick: () => {
            setDeleteError(null);
            setConfirmDeleteBook(selectedBook);
          },
        },
      ]
    : [];

  return (
    <>
      <SplitLedgerFolio
        title="Sourcebook Library"
        countLabel={`${library.length} ${library.length === 1 ? "entry" : "entries"} · ${terms.rulebooks}`}
        filterPlaceholder="Filter sourcebooks..."
        items={library}
        selectedId={selectedBook?.id ?? null}
        onSelect={setSelectedId}
        getItemKey={(book) => book.id}
        getItemTitle={(book) => book.filename}
        getItemSubline={(book) => {
          const chunks = `${book.chunk_count} ${book.chunk_count === 1 ? "chunk" : "chunks"}`;
          return book.tags.length > 0
            ? `${chunks} · ${book.tags.join(", ")}`
            : chunks;
        }}
        getItemSearchText={(book) =>
          `${book.filename} ${book.tags.join(" ")}`
        }
        getItemBadge={(book) => {
          const scoped = campaignBookMap.get(book.id);
          if (!scoped) return null;
          const badgeLabel = scoped.attached_directly
            ? terms.campaign
            : scoped.inherited_from_profile
              ? "Profile"
              : null;
          if (!badgeLabel) return null;
          return (
            <span
              className="border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider"
              style={{
                borderColor: "var(--accent-primary)",
                backgroundColor: "var(--accent-subtle)",
                color: "var(--accent-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {badgeLabel}
            </span>
          );
        }}
        primaryAction={{
          label: "Add Sourcebook",
          onClick: () => rightDrawer?.openCreate("sourcebook"),
        }}
        overflowActions={overflowActions}
        loading={loading}
        emptyListMessage="No Sourcebooks uploaded yet."
        renderFolio={(activeBook) => {
          const scoped = activeBook
            ? campaignBookMap.get(activeBook.id)
            : undefined;
          const onProfile = scoped?.inherited_from_profile ?? false;
          const onCampaign = scoped?.attached_directly ?? false;
          const disabled = activeBook ? busyId === activeBook.id : false;

          return (
            <div className="mx-auto max-w-3xl space-y-6">
              {error && (
                <div
                  role="alert"
                  className="border px-3 py-2 text-sm"
                  style={{
                    borderColor: "var(--danger)",
                    backgroundColor: "var(--danger-subtle)",
                    color: "var(--text-primary)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  {error}
                </div>
              )}

              {statusMessage && (
                <div
                  role="status"
                  className="border px-3 py-2 text-sm"
                  style={{
                    borderColor: "var(--accent-primary)",
                    backgroundColor: "var(--accent-subtle)",
                    color: "var(--text-primary)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  {statusMessage}
                </div>
              )}

              {activeBook ? (
                <article
                  className="space-y-5 border border-l-2 p-5"
                  style={DM_ONLY_SURFACE_STYLE}
                >
                  <header className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <BookOpen
                          className="h-4 w-4 shrink-0"
                          strokeWidth={1.5}
                          style={{ color: "var(--accent-primary)" }}
                          aria-hidden="true"
                        />
                        <h3
                          className="truncate text-lg font-semibold"
                          style={{
                            fontFamily: "var(--font-display)",
                            color: "var(--text-primary)",
                          }}
                        >
                          {activeBook.filename}
                        </h3>
                        <DMOnlyPill />
                      </div>
                      <p
                        className="text-xs"
                        style={{
                          color: "var(--text-muted)",
                          fontFamily: "var(--font-mono)",
                        }}
                      >
                        {activeBook.chunk_count}{" "}
                        {activeBook.chunk_count === 1 ? "chunk" : "chunks"} ·{" "}
                        {activeBook.content_type}
                      </p>
                    </div>
                  </header>

                  <div className="space-y-2">
                    <div
                      className="text-xs font-medium uppercase tracking-wider"
                      style={{
                        color: "var(--text-muted)",
                        fontFamily: "var(--font-mono)",
                      }}
                    >
                      Tags
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {SOURCEBOOK_TAGS.map((tag) => {
                        const hasTag = activeBook.tags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            disabled={disabled}
                            aria-pressed={hasTag}
                            onClick={() =>
                              void handleToggleBookTag(activeBook, tag)
                            }
                            className="cursor-pointer border px-2 py-0.5 text-xs transition-colors disabled:opacity-50"
                            style={toggleButtonStyle(
                              hasTag,
                              "var(--text-muted)"
                            )}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {hasCampaignContext && (
                    <div className="space-y-2">
                      <div
                        className="text-xs font-medium uppercase tracking-wider"
                        style={{
                          color: "var(--text-muted)",
                          fontFamily: "var(--font-mono)",
                        }}
                      >
                        Attachments
                      </div>
                      <p
                        className="text-xs"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Attach to {profileName ?? profileId} or{" "}
                        {campaignName ?? campaignSlug}.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            void handleToggleAttachment(
                              activeBook,
                              "profile",
                              onProfile
                            )
                          }
                          className="cursor-pointer border px-2.5 py-1 transition-colors disabled:opacity-50"
                          style={toggleButtonStyle(onProfile)}
                        >
                          {onProfile
                            ? "Detach System Profile"
                            : "Attach to System Profile"}
                        </button>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            void handleToggleAttachment(
                              activeBook,
                              "campaign",
                              onCampaign
                            )
                          }
                          className="cursor-pointer border px-2.5 py-1 transition-colors disabled:opacity-50"
                          style={toggleButtonStyle(onCampaign)}
                        >
                          {onCampaign
                            ? `Detach ${terms.campaign}`
                            : `Attach to ${terms.campaign}`}
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              ) : (
                <div
                  className="border p-8 text-center"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-subtle)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                    Select a Sourcebook from the ledger or click Add Sourcebook
                    to upload one.
                  </p>
                </div>
              )}

              <SourcebookSearchSection
                hasCampaignContext={hasCampaignContext}
                searchScope={searchScope}
                onSearchScopeChange={setSearchScope}
                query={query}
                onQueryChange={setQuery}
                searching={searching}
                results={results}
                onSearch={(e) => void handleSearch(e)}
              />
            </div>
          );
        }}
      />

      {confirmDeleteBook && (
        <ConfirmDialog
          title="Delete Sourcebook?"
          message={`Delete "${confirmDeleteBook.filename}" from the library? This removes its indexed chunks and detaches it from all profiles and campaigns.`}
          confirmLabel="Delete Sourcebook"
          destructive
          busy={busyId === confirmDeleteBook.id}
          error={deleteError}
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setConfirmDeleteBook(null)}
        />
      )}
    </>
  );
}
