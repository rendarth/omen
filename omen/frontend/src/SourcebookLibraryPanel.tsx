import { type CSSProperties, useEffect, useRef, useState } from "react";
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
  uploadSourcebook,
} from "./api";
import {
  SOURCEBOOK_TAGS,
  type CampaignSourcebookSummary,
  type SourcebookSearchResult,
  type SourcebookSummary,
} from "./api/types";
import { DMOnlyPill } from "./entities/ui";
import { useTerms } from "./terminology";

const DM_ONLY_SURFACE_STYLE: CSSProperties = {
  borderColor: "var(--border-subtle)",
  borderLeftColor: "var(--spoiler-dm-border)",
  backgroundColor: "var(--spoiler-dm-bg)",
};

function toggleButtonStyle(
  active: boolean,
  inactiveColor = "var(--text-secondary)"
): CSSProperties {
  return {
    borderColor: active ? "var(--accent-primary)" : "var(--border-subtle)",
    color: active ? "var(--accent-primary)" : inactiveColor,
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
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [library, setLibrary] = useState<SourcebookSummary[]>([]);
  const [campaignBooks, setCampaignBooks] = useState<
    CampaignSourcebookSummary[]
  >([]);
  const [uploadTags, setUploadTags] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resyncingId, setResyncingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const hasCampaignContext = Boolean(campaignSlug && profileId);
  const [query, setQuery] = useState("");
  const [searchScope, setSearchScope] = useState<"campaign" | "library">(
    hasCampaignContext ? "campaign" : "library"
  );
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SourcebookSearchResult[] | null>(null);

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
  }, [campaignSlug, profileId]);

  const campaignBookMap = new Map(campaignBooks.map((b) => [b.id, b]));

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setStatusMessage(null);
    try {
      const created = campaignSlug
        ? await uploadSourcebook(file, uploadTags, campaignSlug)
        : await uploadSourcebook(file, uploadTags);
      setLibrary((prev) => [created, ...prev]);
      if (campaignSlug) {
        setCampaignBooks(await listCampaignSourcebooks(campaignSlug));
      }
      if (created.parse_warning) {
        setError(created.parse_warning);
      } else if (created.bestiary_entries_synced && created.bestiary_entries_synced > 0) {
        setStatusMessage(
          `Indexed ${created.filename} and populated ${created.bestiary_entries_synced} ${terms.bestiary} ${created.bestiary_entries_synced === 1 ? "entry" : "entries"}.`
        );
      }
      setUploadTags([]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to upload Sourcebook."
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const toggleUploadTag = (tag: string) => {
    setUploadTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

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
        } else if (synced.bestiary_entries_synced && synced.bestiary_entries_synced > 0) {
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

  const handleDelete = async (bookId: string) => {
    setBusyId(bookId);
    setError(null);
    try {
      await deleteSourcebook(bookId);
      setLibrary((prev) => prev.filter((b) => b.id !== bookId));
      setCampaignBooks((prev) => prev.filter((b) => b.id !== bookId));
      setResults((prev) =>
        prev ? prev.filter((r) => r.sourcebook_id !== bookId) : null
      );
    } catch (err) {
      setError(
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

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="border px-3 py-2 text-sm"
          style={{
            borderColor: "var(--danger)",
            color: "var(--danger)",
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
          }}
        >
          {statusMessage}
        </div>
      )}

      <section
        className="border p-5 space-y-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2
              className="text-base font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              Sourcebook Library ({terms.rulebooks})
            </h2>
            <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
              {hasCampaignContext
                ? `Upload PDF, Markdown, or text once, tag roles, and attach to ${profileName ?? profileId} or ${campaignName ?? campaignSlug}. All Sourcebooks are DM-only.`
                : "Upload PDF, Markdown, or text once, tag roles, and organize your global library. All Sourcebooks are DM-only."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.md,.markdown,.txt"
              aria-label="Upload Sourcebook"
              onChange={handleUpload}
              disabled={uploading}
              className="text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span style={{ color: "var(--text-muted)" }}>Tags for upload:</span>
          {SOURCEBOOK_TAGS.map((tag) => {
            const active = uploadTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={active}
                onClick={() => toggleUploadTag(tag)}
                className="border px-2 py-0.5 text-xs"
                style={toggleButtonStyle(active)}
              >
                {tag}
              </button>
            );
          })}
        </div>

        {loading ? (
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            Loading library…
          </p>
        ) : library.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            No Sourcebooks uploaded yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {library.map((book) => {
              const scoped = campaignBookMap.get(book.id);
              const onProfile = scoped?.inherited_from_profile ?? false;
              const onCampaign = scoped?.attached_directly ?? false;
              const disabled = busyId === book.id;

              return (
                <li
                  key={book.id}
                  className="border border-l-2 px-3 py-3 flex flex-wrap items-center justify-between gap-3"
                  style={DM_ONLY_SURFACE_STYLE}
                >
                  <div className="space-y-1">
                    <div
                      className="flex flex-wrap items-center gap-2 text-sm font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      <span>{book.filename}</span>
                      <span
                        className="text-xs font-normal"
                        style={{ color: "var(--text-muted)" }}
                      >
                        ({book.chunk_count} chunks)
                      </span>
                      <DMOnlyPill />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {SOURCEBOOK_TAGS.map((tag) => {
                        const hasTag = book.tags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            disabled={disabled}
                            aria-pressed={hasTag}
                            onClick={() => void handleToggleBookTag(book, tag)}
                            className="border px-1.5 py-0.5 text-[11px]"
                            style={toggleButtonStyle(hasTag, "var(--text-muted)")}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {hasCampaignContext && (
                      <>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            void handleToggleAttachment(
                              book,
                              "profile",
                              onProfile
                            )
                          }
                          className="border px-2 py-1"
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
                              book,
                              "campaign",
                              onCampaign
                            )
                          }
                          className="border px-2 py-1"
                          style={toggleButtonStyle(onCampaign)}
                        >
                          {onCampaign
                            ? `Detach ${terms.campaign}`
                            : `Attach to ${terms.campaign}`}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => void handleResync(book)}
                      className="border px-2 py-1 disabled:opacity-50"
                      style={{
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                      }}
                    >
                      {resyncingId === book.id ? "Resyncing..." : "Force Resync"}
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => void handleDelete(book.id)}
                      className="border px-2 py-1"
                      style={{
                        borderColor: "var(--danger)",
                        color: "var(--danger)",
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section
        className="border p-5 space-y-3"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3
            className="text-sm font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            Search Sourcebooks
          </h3>
          {hasCampaignContext && (
            <div className="flex gap-2 text-xs">
              <button
                type="button"
                aria-pressed={searchScope === "campaign"}
                onClick={() => setSearchScope("campaign")}
                className="border px-2 py-0.5"
                style={toggleButtonStyle(searchScope === "campaign")}
              >
                Active {terms.campaign}
              </button>
              <button
                type="button"
                aria-pressed={searchScope === "library"}
                onClick={() => setSearchScope("library")}
                className="border px-2 py-0.5"
                style={toggleButtonStyle(searchScope === "library")}
              >
                All Library
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleSearch} className="flex gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search rules, lore, or adventure details…"
            aria-label="Search Sourcebooks"
            className="flex-1 border px-3 py-1.5 text-sm outline-none"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          />
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="border px-3 py-1.5 text-sm"
            style={{
              borderColor: "var(--accent-primary)",
              color: "var(--accent-primary)",
            }}
          >
            {searching ? "Searching…" : "Search"}
          </button>
        </form>

        {results !== null && (
          <div className="space-y-2">
            {results.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                No matching excerpts found.
              </p>
            ) : (
              results.map((hit) => (
                <article
                  key={`${hit.sourcebook_id}-${hit.chunk_index}`}
                  className="border border-l-2 p-3 text-xs space-y-1"
                  style={DM_ONLY_SURFACE_STYLE}
                >
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <span>
                      {hit.filename}
                      {hit.page !== null ? ` · p.${hit.page}` : ""}
                    </span>
                    <DMOnlyPill />
                  </div>
                  <p style={{ color: "var(--text-primary)" }}>{hit.content}</p>
                </article>
              ))
            )}
          </div>
        )}
      </section>
    </div>
  );
}
