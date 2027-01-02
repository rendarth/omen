import type { CSSProperties, ReactNode } from "react";
import { Pencil } from "lucide-react";
import { DocumentViewToggle } from "../DocumentViewToggle";
import { ConfirmDialog } from "./ConfirmDialog";

export const PRIMARY_BUTTON_STYLE: CSSProperties = {
  backgroundColor: "var(--accent-primary)",
  borderColor: "var(--accent-hover)",
  color: "var(--bg-canvas)",
  borderRadius: "var(--radius-sm)",
};

export function FolioErrorBanner({
  error,
  variant = "strip",
}: {
  error: string | null;
  variant?: "strip" | "box";
}) {
  if (!error) return null;
  if (variant === "box") {
    return (
      <div
        role="alert"
        className="mb-3 border px-3 py-2 text-xs"
        style={{
          borderColor: "var(--danger)",
          backgroundColor: "var(--danger-subtle)",
          color: "var(--text-primary)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        {error}
      </div>
    );
  }
  return (
    <div
      role="alert"
      className="border-b px-5 py-2 text-xs"
      style={{
        backgroundColor: "var(--danger-subtle)",
        borderColor: "var(--danger)",
        color: "var(--text-primary)",
      }}
    >
      {error}
    </div>
  );
}

export function FolioLoadingState({ label }: { label: string }) {
  return (
    <p className="text-sm" style={{ color: "var(--text-muted)" }}>
      {label}
    </p>
  );
}

export function FolioEmptyState({
  message,
  centered = false,
}: {
  message: string;
  centered?: boolean;
}) {
  if (centered) {
    return (
      <div className="py-12 text-center">
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          {message}
        </p>
      </div>
    );
  }
  return (
    <p className="text-sm" style={{ color: "var(--text-muted)" }}>
      {message}
    </p>
  );
}

export function FolioSourcePre({ markdown }: { markdown: string }) {
  return (
    <pre
      className="overflow-x-auto border p-4 font-mono text-xs"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        color: "var(--text-secondary)",
        borderRadius: "var(--radius-md)",
      }}
    >
      {markdown}
    </pre>
  );
}

export function FolioFormActions({
  saving,
  saveLabel,
  onCancel,
  align = "end",
}: {
  saving: boolean;
  saveLabel: string;
  onCancel: () => void;
  align?: "end" | "inline";
}) {
  return (
    <div
      className={
        align === "end"
          ? "flex items-center justify-end gap-2 pt-2"
          : "flex items-center gap-2"
      }
    >
      <button
        type="button"
        onClick={onCancel}
        className="cursor-pointer border px-3 py-1.5 text-xs font-medium"
        style={{
          borderColor: "var(--border-subtle)",
          color: "var(--text-secondary)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={saving}
        className="cursor-pointer border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
        style={PRIMARY_BUTTON_STYLE}
      >
        {saving ? "Saving…" : saveLabel}
      </button>
    </div>
  );
}

export function FolioEditHeader({
  title,
  saving,
  saveLabel = "Save",
  onCancel,
}: {
  title: string;
  saving: boolean;
  saveLabel?: string;
  onCancel: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h3
        className="text-lg font-semibold"
        style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
      >
        {title}
      </h3>
      <FolioFormActions
        saving={saving}
        saveLabel={saveLabel}
        onCancel={onCancel}
        align="inline"
      />
    </div>
  );
}

export function FolioDetailToolbar({
  showSource,
  onShowSourceChange,
  onEdit,
  editLabel = "Edit",
  leading,
}: {
  showSource: boolean;
  onShowSourceChange: (next: boolean) => void;
  onEdit: () => void;
  editLabel?: string;
  leading?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {leading}
      <DocumentViewToggle showSource={showSource} onChange={onShowSourceChange} />
      <button
        type="button"
        onClick={onEdit}
        className="inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-1.5 text-xs font-medium"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-primary)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
        <span>{editLabel}</span>
      </button>
    </div>
  );
}

export function FolioDeleteDialog({
  open,
  title,
  entityLabel,
  deleting,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  entityLabel: string;
  deleting: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <ConfirmDialog
      title={`Delete ${title}?`}
      message={`This permanently removes the ${entityLabel}.`}
      confirmLabel="Delete"
      destructive
      busy={deleting}
      error={error}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

export function FolioDetailShell({
  eyebrow,
  title,
  meta,
  markdown,
  showSource,
  onShowSourceChange,
  onEdit,
  leading,
  children,
}: {
  eyebrow?: ReactNode;
  title: string;
  meta?: ReactNode;
  markdown: string;
  showSource: boolean;
  onShowSourceChange: (next: boolean) => void;
  onEdit: () => void;
  leading?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-5">
      <header
        className="flex flex-wrap items-start justify-between gap-3 border-b pb-4"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div>
          {eyebrow}
          <h3
            className="mt-1 text-2xl font-semibold"
            style={{
              fontFamily: "var(--font-display)",
              color: "var(--text-primary)",
            }}
          >
            {title}
          </h3>
          {meta}
        </div>
        <FolioDetailToolbar
          showSource={showSource}
          onShowSourceChange={onShowSourceChange}
          onEdit={onEdit}
          leading={leading}
        />
      </header>
      {showSource ? <FolioSourcePre markdown={markdown} /> : children}
    </div>
  );
}
