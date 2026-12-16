import { BookOpen, Code2 } from "lucide-react";

interface DocumentViewToggleProps {
  showSource: boolean;
  onChange: (showSource: boolean) => void;
}

export function DocumentViewToggle({
  showSource,
  onChange,
}: DocumentViewToggleProps) {
  return (
    <div
      role="group"
      aria-label="Document view mode"
      className="inline-flex border p-0.5"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <button
        type="button"
        aria-pressed={!showSource}
        onClick={() => onChange(false)}
        className="inline-flex cursor-pointer items-center gap-1.5 px-2.5 py-1 text-xs font-medium"
        style={{
          borderRadius: "var(--radius-sm)",
          backgroundColor: !showSource ? "var(--bg-elevated)" : "transparent",
          color: !showSource ? "var(--text-primary)" : "var(--text-muted)",
        }}
      >
        <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
        Prose
      </button>
      <button
        type="button"
        aria-pressed={showSource}
        onClick={() => onChange(true)}
        className="inline-flex cursor-pointer items-center gap-1.5 px-2.5 py-1 text-xs font-medium"
        style={{
          borderRadius: "var(--radius-sm)",
          backgroundColor: showSource ? "var(--bg-elevated)" : "transparent",
          color: showSource ? "var(--text-primary)" : "var(--text-muted)",
        }}
      >
        <Code2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
        Source
      </button>
    </div>
  );
}
