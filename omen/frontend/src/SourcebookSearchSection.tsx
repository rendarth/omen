import { type CSSProperties, type FormEvent } from "react";
import { Search } from "lucide-react";
import type { SourcebookSearchResult } from "./api/types";
import { DMOnlyPill } from "./entities/ui";
import { useTerms } from "./terminology";

const DM_ONLY_SURFACE_STYLE: CSSProperties = {
  borderColor: "var(--border-subtle)",
  borderLeftColor: "var(--spoiler-dm-border)",
  backgroundColor: "var(--spoiler-dm-bg)",
  borderRadius: "var(--radius-sm)",
};

function scopeButtonStyle(active: boolean): CSSProperties {
  return {
    borderColor: active ? "var(--accent-primary)" : "var(--border-subtle)",
    backgroundColor: active ? "var(--accent-subtle)" : "transparent",
    color: active ? "var(--accent-primary)" : "var(--text-secondary)",
    borderRadius: "var(--radius-sm)",
  };
}

interface SourcebookSearchSectionProps {
  hasCampaignContext: boolean;
  searchScope: "campaign" | "library";
  onSearchScopeChange: (scope: "campaign" | "library") => void;
  query: string;
  onQueryChange: (query: string) => void;
  searching: boolean;
  results: SourcebookSearchResult[] | null;
  onSearch: (e: FormEvent) => void;
}

export function SourcebookSearchSection({
  hasCampaignContext,
  searchScope,
  onSearchScopeChange,
  query,
  onQueryChange,
  searching,
  results,
  onSearch,
}: SourcebookSearchSectionProps) {
  const terms = useTerms();

  return (
    <section
      className="space-y-3 border p-5"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          className="flex items-center gap-1.5 text-sm font-semibold"
          style={{ color: "var(--text-primary)" }}
        >
          <Search className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
          <span>Search Sourcebooks</span>
        </h3>
        {hasCampaignContext && (
          <div className="flex gap-2 text-xs">
            <button
              type="button"
              aria-pressed={searchScope === "campaign"}
              onClick={() => onSearchScopeChange("campaign")}
              className="cursor-pointer border px-2 py-0.5"
              style={scopeButtonStyle(searchScope === "campaign")}
            >
              Active {terms.campaign}
            </button>
            <button
              type="button"
              aria-pressed={searchScope === "library"}
              onClick={() => onSearchScopeChange("library")}
              className="cursor-pointer border px-2 py-0.5"
              style={scopeButtonStyle(searchScope === "library")}
            >
              All Library
            </button>
          </div>
        )}
      </div>

      <form onSubmit={onSearch} className="flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search rules, lore, or adventure details…"
          aria-label="Search Sourcebooks"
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
          className="cursor-pointer border px-3 py-1.5 text-sm disabled:opacity-50"
          style={{
            borderColor: "var(--accent-primary)",
            color: "var(--accent-primary)",
            borderRadius: "var(--radius-sm)",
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
                className="space-y-1 border border-l-2 p-3 text-xs"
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
  );
}
