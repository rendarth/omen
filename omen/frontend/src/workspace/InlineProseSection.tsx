import { useEffect, useRef, useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import { MarkdownProse } from "../MarkdownProse";

interface InlineProseSectionProps {
  heading: string;
  content: string;
  emptyLabel: string;
  onSave: (nextContent: string) => Promise<void>;
}

export function InlineProseSection({
  heading,
  content,
  emptyLabel,
  onSave,
}: InlineProseSectionProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(content);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (editing && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [editing]);

  function startEditing() {
    setDraft(content);
    setError(null);
    setEditing(true);
  }

  function cancelEditing() {
    setDraft(content);
    setError(null);
    setEditing(false);
  }

  async function commitSave() {
    if (saving) return;
    if (draft === content) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(draft);
      setEditing(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to save ${heading}.`
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h4
          className="text-xs font-semibold uppercase tracking-wider"
          style={{ color: "var(--text-secondary)" }}
        >
          {heading}
        </h4>
        {!editing && (
          <button
            type="button"
            onClick={startEditing}
            aria-label={`Edit ${heading} inline`}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] opacity-70 transition-opacity hover:opacity-100"
            style={{
              color: "var(--text-muted)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <Pencil className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
            <span>Edit</span>
          </button>
        )}
      </div>

      {editing ? (
        <div className="space-y-2">
          <textarea
            ref={textareaRef}
            aria-label={heading}
            value={draft}
            disabled={saving}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.blur();
              } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void commitSave();
              }
            }}
            rows={Math.max(4, draft.split("\n").length + 1)}
            className="w-full resize-y border p-3 text-sm leading-7 focus:outline-none disabled:opacity-60"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--accent-primary)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
              fontFamily: "var(--font-body)",
            }}
          />
          {error && (
            <div
              role="alert"
              className="border px-2.5 py-1.5 text-xs"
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
          <div className="flex items-center justify-between gap-2">
            <span
              className="font-mono text-[11px]"
              style={{ color: "var(--text-muted)" }}
            >
              Supports Markdown &amp; Spoiler Gates (&lt;!-- dm-only --&gt;, &lt;!-- npc:id --&gt;)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={saving}
                onClick={cancelEditing}
                className="inline-flex items-center gap-1 border px-2.5 py-1 text-xs font-medium disabled:opacity-50"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--text-secondary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <X className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void commitSave()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium disabled:opacity-50"
                style={{
                  backgroundColor: "var(--accent-primary)",
                  color: "var(--bg-canvas)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <Check className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                <span>{saving ? "Saving…" : "Save"}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          onDoubleClick={startEditing}
          className="cursor-text border border-transparent transition-colors hover:border-[var(--border-subtle)]"
          style={{ borderRadius: "var(--radius-sm)" }}
          title="Double-click or click Edit to edit inline"
        >
          {content.trim() ? (
            <MarkdownProse content={content} />
          ) : (
            <p className="text-sm italic" style={{ color: "var(--text-muted)" }}>
              {emptyLabel}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
