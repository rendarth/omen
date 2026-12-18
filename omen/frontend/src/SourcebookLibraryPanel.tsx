import { useEffect, useRef, useState } from "react";
import {
  attachSourcebookToCampaign,
  attachSourcebookToProfile,
  deleteSourcebook,
  detachSourcebookFromCampaign,
  detachSourcebookFromProfile,
  listCampaignSourcebooks,
  listSourcebooks,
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
import { useTerms } from "./terminology";

interface SourcebookLibraryPanelProps {
  profileId: string;
  profileName: string;
  campaignSlug: string;
  campaignName: string;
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
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [searchScope, setSearchScope] = useState<"campaign" | "library">(
    "campaign"
  );
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SourcebookSearchResult[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listSourcebooks(), listCampaignSourcebooks(campaignSlug)])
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
    try {
      const created = await uploadSourcebook(file, uploadTags);
      setLibrary((prev) => [created, ...prev]);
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

  const handleToggleProfileAttach = async (
    book: SourcebookSummary,
    attached: boolean
  ) => {
    setBusyId(book.id);
    setError(null);
    try {
      if (attached) {
        await detachSourcebookFromProfile(profileId, book.id);
      } else {
        await attachSourcebookToProfile(profileId, book.id);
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

  const handleToggleCampaignAttach = async (
    book: SourcebookSummary,
    attached: boolean
  ) => {
    setBusyId(book.id);
    setError(null);
    try {
      if (attached) {
        await detachSourcebookFromCampaign(campaignSlug, book.id);
      } else {
        await attachSourcebookToCampaign(campaignSlug, book.id);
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
        searchScope === "campaign"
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
              Upload PDF, Markdown, or text once, tag roles, and attach to{" "}
              {profileName} or {campaignName}. All Sourcebooks are DM-only.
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
                style={{
                  borderColor: active
                    ? "var(--accent-primary)"
                    : "var(--border-subtle)",
                  color: active ? "var(--accent-primary)" : "var(--text-secondary)",
                }}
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
          <ul className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
            {library.map((book) => {
              const scoped = campaignBookMap.get(book.id);
              const onProfile = scoped?.inherited_from_profile ?? false;
              const onCampaign = scoped?.attached_directly ?? false;
              const disabled = busyId === book.id;

              return (
                <li
                  key={book.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div
                      className="text-sm font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {book.filename}
                      <span
                        className="ml-2 text-xs font-normal"
                        style={{ color: "var(--text-muted)" }}
                      >
                        ({book.chunk_count} chunks)
                      </span>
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
                            style={{
                              borderColor: hasTag
                                ? "var(--accent-primary)"
                                : "var(--border-subtle)",
                              color: hasTag
                                ? "var(--accent-primary)"
                                : "var(--text-muted)",
                            }}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        void handleToggleProfileAttach(book, onProfile)
                      }
                      className="border px-2 py-1"
                      style={{
                        borderColor: onProfile
                          ? "var(--accent-primary)"
                          : "var(--border-subtle)",
                        color: onProfile
                          ? "var(--accent-primary)"
                          : "var(--text-secondary)",
                      }}
                    >
                      {onProfile ? `Detach Profile` : `Attach to Profile`}
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        void handleToggleCampaignAttach(book, onCampaign)
                      }
                      className="border px-2 py-1"
                      style={{
                        borderColor: onCampaign
                          ? "var(--accent-primary)"
                          : "var(--border-subtle)",
                        color: onCampaign
                          ? "var(--accent-primary)"
                          : "var(--text-secondary)",
                      }}
                    >
                      {onCampaign
                        ? `Detach ${terms.campaign}`
                        : `Attach to ${terms.campaign}`}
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
          <div className="flex gap-2 text-xs">
            <button
              type="button"
              aria-pressed={searchScope === "campaign"}
              onClick={() => setSearchScope("campaign")}
              className="border px-2 py-0.5"
              style={{
                borderColor:
                  searchScope === "campaign"
                    ? "var(--accent-primary)"
                    : "var(--border-subtle)",
                color:
                  searchScope === "campaign"
                    ? "var(--accent-primary)"
                    : "var(--text-secondary)",
              }}
            >
              Active {terms.campaign}
            </button>
            <button
              type="button"
              aria-pressed={searchScope === "library"}
              onClick={() => setSearchScope("library")}
              className="border px-2 py-0.5"
              style={{
                borderColor:
                  searchScope === "library"
                    ? "var(--accent-primary)"
                    : "var(--border-subtle)",
                color:
                  searchScope === "library"
                    ? "var(--accent-primary)"
                    : "var(--text-secondary)",
              }}
            >
              All Library
            </button>
          </div>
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
                  className="border p-3 text-xs space-y-1"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-surface)",
                  }}
                >
                  <div
                    className="font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {hit.filename}
                    {hit.page !== null ? ` · p.${hit.page}` : ""}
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
