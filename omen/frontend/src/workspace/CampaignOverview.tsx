import { useState } from "react";
import type { CampaignDetail } from "../api";
import { DocumentViewToggle } from "../DocumentViewToggle";
import { MarkdownProse } from "../MarkdownProse";

/** Mount with `key={campaign.slug}` so the Prose/Source toggle resets. */
export function CampaignOverview({ campaign }: { campaign: CampaignDetail }) {
  const [showSource, setShowSource] = useState(false);
  return (
  <article>
    {/* Editorial Masthead */}
    <header
      className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b pb-4"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      <div>
        <div
          className="text-xs uppercase tracking-[0.14em]"
          style={{
            color: "var(--text-muted)",
            fontFamily: "var(--font-mono)",
          }}
        >
          {campaign.slug}/campaign.md
        </div>
        <h1
          className="mt-1 text-3xl font-medium tracking-tight"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {campaign.name}
        </h1>
        {campaign.description && (
          <p
            className="mt-1 text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            {campaign.description}
          </p>
        )}
      </div>

      <DocumentViewToggle showSource={showSource} onChange={setShowSource} />
    </header>

    {showSource ? (
      <pre
        className="overflow-x-auto border p-4 text-xs leading-relaxed"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
          borderRadius: "var(--radius-sm)",
          fontFamily: "var(--font-mono)",
          color: "var(--text-secondary)",
        }}
      >
        {campaign.markdown}
      </pre>
    ) : (
      <MarkdownProse content={campaign.markdown} stripLeadingHeading />
    )}
  </article>
  );
}
