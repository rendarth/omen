import { Keyboard, X } from "lucide-react";
import { useTerms } from "../terminology";
import { buildShortcutEntries } from "./commandPaletteItems";

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function KeyboardShortcutsModal({
  isOpen,
  onClose,
}: KeyboardShortcutsModalProps) {
  const terms = useTerms();
  if (!isOpen) return null;
  const entries = buildShortcutEntries(terms);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <button
        type="button"
        aria-label="Close Keyboard Shortcuts overlay"
        tabIndex={-1}
        onClick={onClose}
        className="fixed inset-0 cursor-default"
        style={{ backgroundColor: "var(--bg-scrim)" }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard Shortcuts"
        className="relative z-10 w-full max-w-lg overflow-hidden border"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-strong)",
          borderRadius: "var(--radius-md)",
          boxShadow: "var(--shadow-elevated)",
        }}
      >
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center gap-2">
            <Keyboard
              className="h-4 w-4"
              strokeWidth={1.5}
              style={{ color: "var(--accent-primary)" }}
              aria-hidden="true"
            />
            <h2
              className="text-sm font-semibold"
              style={{
                color: "var(--text-primary)",
                fontFamily: "var(--font-display)",
              }}
            >
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Keyboard Shortcuts"
            className="cursor-pointer p-1 transition-colors"
            style={{ color: "var(--text-muted)" }}
          >
            <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <div className="divide-y px-5 py-2" style={{ borderColor: "var(--border-subtle)" }}>
          {entries.map((entry) => (
            <div
              key={entry.id}
              className="flex items-start justify-between gap-4 py-3"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="text-sm font-medium"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {entry.label}
                  </span>
                  <span
                    className="border px-1.5 py-0.5 text-[10px] uppercase tracking-wider"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-muted)",
                      fontFamily: "var(--font-mono)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    {entry.scope}
                  </span>
                </div>
                <p
                  className="mt-0.5 text-xs"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {entry.description}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {entry.keys.map((k) => (
                  <kbd
                    key={k}
                    className="border px-1.5 py-0.5 text-[11px]"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-strong)",
                      color: "var(--text-primary)",
                      fontFamily: "var(--font-mono)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div
          className="border-t px-5 py-2.5 text-[11px]"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-muted)",
            fontFamily: "var(--font-mono)",
          }}
        >
          Esc closes one layer at a time · Zero single-key shortcuts
        </div>
      </div>
    </div>
  );
}
