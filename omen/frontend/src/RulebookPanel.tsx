import { resolveTerm } from "./terminology";
import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import {
  RulebookSearchResult,
  RulebookSummary,
  deleteRulebook,
  listRulebooks,
  searchRulebooks,
  uploadRulebook,
} from "./api";

interface RulebookPanelProps {
  profileId: string;
  profileName: string;
  terminology?: Record<string, string>;
}

export function RulebookPanel({ profileId, profileName, terminology }: RulebookPanelProps) {
  const rulebooksLabel = resolveTerm(terminology, "rulebooks");
  const [rulebooks, setRulebooks] = useState<RulebookSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<RulebookSearchResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on mount
    setLoading(true);
    setError(null);
    setResults(null);
    setQuery("");

    void listRulebooks(profileId)
      .then((items) => {
        if (!cancelled) {
          setRulebooks(items);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : `Failed to load ${rulebooksLabel}`
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [profileId, rulebooksLabel]);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError(null);
    setUploading(true);
    try {
      const created = await uploadRulebook(profileId, file);
      setRulebooks((prev) => [created, ...prev]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to upload ${rulebooksLabel}`
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(rulebookId: string) {
    setError(null);
    try {
      await deleteRulebook(profileId, rulebookId);
      setRulebooks((prev) => prev.filter((r) => r.id !== rulebookId));
      setResults((prev) =>
        prev ? prev.filter((r) => r.rulebook_id !== rulebookId) : null
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to delete ${rulebooksLabel}`
      );
    }
  }

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setError(null);
    setSearching(true);
    try {
      const matches = await searchRulebooks(profileId, trimmed);
      setResults(matches);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to search ${rulebooksLabel}`
      );
    } finally {
      setSearching(false);
    }
  }

  return (
    <section
      className="mt-6 border p-5"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        borderRadius: "var(--radius-md)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">
            {rulebooksLabel} — {profileName}
          </h3>
          <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
            Attach PDF, Markdown, or text files to {rulebooksLabel} for local hybrid search
            (FTS5 + vector).
          </p>
        </div>

        <label
          className="cursor-pointer px-3 py-1.5 text-xs font-medium"
          style={{
            backgroundColor: "var(--accent-primary)",
            color: "var(--bg-canvas)",
            borderRadius: "var(--radius-sm)",
            opacity: uploading ? 0.6 : 1,
          }}
        >
          {uploading ? "Indexing..." : `+ Attach ${rulebooksLabel}`}
          <input
            type="file"
            accept=".pdf,.md,.markdown,.txt"
            disabled={uploading}
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
        </label>
      </div>

      {error && (
        <div
          className="mt-3 border px-3 py-2 text-xs"
          style={{
            borderColor: "var(--danger)",
            color: "var(--danger)",
            backgroundColor: "var(--danger-subtle)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {error}
        </div>
      )}

      {/* Attached list */}
      <div className="mt-4">
        {loading ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Loading {rulebooksLabel}...
          </p>
        ) : rulebooks.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            No {rulebooksLabel} attached to {profileName} yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {rulebooks.map((rb) => (
              <li
                key={rb.id}
                className="flex items-center justify-between border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <div className="min-w-0 truncate">
                  <span className="font-medium">{rb.filename}</span>
                  <span
                    className="ml-2 font-mono"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {rb.chunk_count} {rb.chunk_count === 1 ? "chunk" : "chunks"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(rb.id)}
                  className="ml-3 text-xs hover:underline"
                  style={{ color: "var(--danger)" }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Hybrid Search */}
      <form onSubmit={(e) => void handleSearch(e)} className="mt-4 flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search attached ${rulebooksLabel} (e.g. grapple, spell components, initiative)...`}
          className="flex-1 border px-3 py-1.5 text-sm outline-none"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        />
        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="border px-4 py-1.5 text-xs font-medium"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-elevated)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
            opacity: searching || !query.trim() ? 0.5 : 1,
          }}
        >
          {searching ? "Searching..." : "Search"}
        </button>
      </form>

      {/* Search Results */}
      {results !== null && (
        <div className="mt-4 space-y-2">
          {results.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              No matching passages found.
            </p>
          ) : (
            results.map((hit) => (
              <article
                key={`${hit.rulebook_id}-${hit.chunk_index}`}
                className="border p-3"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <div className="flex items-center justify-between text-xs">
                  <span
                    className="font-mono font-medium"
                    style={{ color: "var(--accent-hover)" }}
                  >
                    {hit.filename}
                    {hit.page !== null ? ` · p. ${hit.page}` : ""}
                  </span>
                  <span
                    className="font-mono"
                    style={{ color: "var(--text-muted)" }}
                  >
                    score {hit.score.toFixed(4)}
                  </span>
                </div>
                <p
                  className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {hit.content}
                </p>
              </article>
            ))
          )}
        </div>
      )}
    </section>
  );
}
