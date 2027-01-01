import type { ReactNode } from "react";

interface SettingsSectionShellProps {
  headingId: string;
  title: string;
  description: string;
  error?: string | null;
  loading?: boolean;
  loadingLabel?: string;
  children: ReactNode;
}

export function SettingsSectionShell({
  headingId,
  title,
  description,
  error,
  loading,
  loadingLabel = "Loading settings…",
  children,
}: SettingsSectionShellProps) {
  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div
        className="border-b pb-3"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <h2
          id={headingId}
          className="text-xl font-medium"
          style={{
            color: "var(--text-primary)",
            fontFamily: "var(--font-display)",
          }}
        >
          {title}
        </h2>
        <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
          {description}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="border px-3 py-2 text-xs"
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

      {loading ? (
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          {loadingLabel}
        </p>
      ) : (
        children
      )}
    </section>
  );
}
