import { CSSProperties, ReactNode } from "react";
import { Lock } from "lucide-react";
import { MarkdownProse } from "../MarkdownProse";
import { useTerms } from "../terminology";

const VISIBILITY_OPTIONS = ["public", "dm-only"];

export function optionsWithCurrent(defaults: string[], current: string): string[] {
  const cleaned = current.trim();
  if (!cleaned || defaults.includes(cleaned)) return defaults;
  return [cleaned, ...defaults];
}

export const INPUT_STYLE: CSSProperties = {
  backgroundColor: "var(--bg-elevated)",
  borderColor: "var(--border-subtle)",
  color: "var(--text-primary)",
  borderRadius: "var(--radius-sm)",
};

export const PRIMARY_BTN_STYLE: CSSProperties = {
  backgroundColor: "var(--accent-primary)",
  color: "var(--bg-canvas)",
  borderRadius: "var(--radius-sm)",
};

export function DMOnlyPill({ label = "DM Only" }: { label?: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider"
      style={{
        borderColor: "var(--spoiler-dm-border)",
        backgroundColor: "var(--spoiler-dm-bg)",
        color: "var(--text-primary)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <Lock className="h-3 w-3" strokeWidth={1.5} />
      {label}
    </span>
  );
}

export function SpoilerGateCallout({
  pillLabel = "DM Only",
  headerText,
  children,
}: {
  pillLabel?: string;
  headerText: string;
  children: ReactNode;
}) {
  return (
    <div
      className="border-l-2 px-4 py-3"
      style={{
        backgroundColor: "var(--spoiler-dm-bg)",
        borderLeftColor: "var(--spoiler-dm-border)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <div className="mb-2 flex items-center gap-2">
        <DMOnlyPill label={pillLabel} />
        <span className="text-xs" style={{ color: "var(--text-muted)" }}>
          {headerText}
        </span>
      </div>
      {children}
    </div>
  );
}

export function DMOnlyBlock({ content }: { content: string }) {
  const terms = useTerms();
  return (
    <SpoilerGateCallout headerText={`Hidden from AI ${terms.npcs} by Spoiler Gate`}>
      {content.trim() ? (
        <MarkdownProse content={content} />
      ) : (
        <p className="text-sm italic" style={{ color: "var(--text-muted)" }}>
          No restricted DM-only notes.
        </p>
      )}
    </SpoilerGateCallout>
  );
}

export function DMOnlyCard({
  notes,
  children,
}: {
  notes: string;
  children?: ReactNode;
}) {
  const terms = useTerms();
  return (
    <aside
      aria-label="DM-Only Notes and Synthesis"
      className="space-y-4 border border-l-2 p-5 lg:sticky lg:top-6"
      style={{
        backgroundColor: "var(--spoiler-dm-bg)",
        borderColor: "var(--border-subtle)",
        borderLeftColor: "var(--spoiler-dm-border)",
        borderRadius: "var(--radius-md)",
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <DMOnlyPill />
        <span className="text-xs" style={{ color: "var(--text-muted)" }}>
          Hidden from AI {terms.npcs} by Spoiler Gate
        </span>
      </div>
      <div className="space-y-1.5">
        <h4
          className="text-xs font-semibold uppercase tracking-wider"
          style={{ color: "var(--text-secondary)" }}
        >
          DM-Only Notes
        </h4>
        {notes.trim() ? (
          <MarkdownProse content={notes} />
        ) : (
          <p className="text-sm italic" style={{ color: "var(--text-muted)" }}>
            No restricted DM-only notes.
          </p>
        )}
      </div>
      {children}
    </aside>
  );
}

export function EditorialSection({
  heading,
  content,
  emptyLabel,
}: {
  heading: string;
  content: string;
  emptyLabel: string;
}) {
  return (
    <div className="space-y-1.5">
      <h4
        className="text-xs font-semibold uppercase tracking-wider"
        style={{ color: "var(--text-secondary)" }}
      >
        {heading}
      </h4>
      {content.trim() ? (
        <MarkdownProse content={content} />
      ) : (
        <p className="text-sm italic" style={{ color: "var(--text-muted)" }}>
          {emptyLabel}
        </p>
      )}
    </div>
  );
}

export function EntityListItem({
  title,
  subtitle,
  isDmOnly,
  selected,
  onSelect,
}: {
  title: string;
  subtitle: string;
  isDmOnly: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="w-full px-2.5 py-2 text-left transition-colors"
      style={{
        backgroundColor: selected ? "var(--accent-subtle)" : "transparent",
        borderLeft: selected
          ? "2px solid var(--accent-primary)"
          : "2px solid transparent",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="truncate text-sm font-medium">{title}</span>
        {isDmOnly && (
          <Lock
            className="h-3 w-3 shrink-0"
            strokeWidth={1.5}
            style={{ color: "var(--spoiler-dm-border)" }}
          />
        )}
      </div>
      <div
        className="truncate font-mono text-[11px]"
        style={{ color: "var(--text-muted)" }}
      >
        {subtitle}
      </div>
    </button>
  );
}

export function DMOnlyField({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div
      className="border-l-2 p-3"
      style={{
        backgroundColor: "var(--spoiler-dm-bg)",
        borderLeftColor: "var(--spoiler-dm-border)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <label
        htmlFor={id}
        className="mb-1.5 flex items-center gap-1.5 text-xs font-medium"
      >
        <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
        DM-Only Notes (Spoiler Gate protected)
      </label>
      <textarea
        id={id}
        rows={3}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full border px-3 py-2 text-sm outline-none"
        style={INPUT_STYLE}
      />
    </div>
  );
}

export function VisibilityField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <SelectField
      id={id}
      label="Visibility"
      value={value}
      options={VISIBILITY_OPTIONS}
      onChange={onChange}
    />
  );
}

export function FormActions({
  saving,
  onCancel,
}: {
  saving: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="flex items-center gap-2 pt-1">
      <button
        type="submit"
        disabled={saving}
        className="px-4 py-1.5 text-xs font-medium"
        style={{
          ...PRIMARY_BTN_STYLE,
          opacity: saving ? 0.6 : 1,
        }}
      >
        {saving ? "Saving..." : "Save Markdown"}
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="border px-3 py-1.5 text-xs"
        style={{
          borderColor: "var(--border-subtle)",
          color: "var(--text-secondary)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        Cancel
      </button>
    </div>
  );
}

export function TextField({
  id,
  label,
  value,
  onChange,
  placeholder,
  required,
  type = "text",
  min,
  mono,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  type?: "text" | "number";
  min?: number;
  mono?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium">
        {label}
      </label>
      <input
        id={id}
        type={type}
        required={required}
        min={min}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full border px-3 py-1.5 ${mono ? "font-mono " : ""}text-sm outline-none`}
        style={INPUT_STYLE}
      />
    </div>
  );
}

export function TextAreaField({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium">
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full border px-3 py-2 text-sm outline-none"
        style={INPUT_STYLE}
      />
    </div>
  );
}

export function SelectField({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full border px-3 py-1.5 text-sm outline-none"
        style={INPUT_STYLE}
      >
        {optionsWithCurrent(options, value).map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
}


