import { useEffect, useRef, useState } from "react";
import { MoreHorizontal, PanelLeftOpen, Radio } from "lucide-react";
import { ConfirmDialog } from "./ConfirmDialog";

export interface PageHeaderAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

export interface PageHeaderOverflowAction {
  label: string;
  onSelect: () => void;
  destructive?: boolean;
  confirmTitle?: string;
  confirmMessage?: string;
  confirmLabel?: string;
}

interface PageHeaderProps {
  title: string;
  titleAs?: "h1" | "div";
  eyebrow?: string;
  liveMode?: boolean;
  sidebarCollapsed?: boolean;
  onExpandSidebar?: () => void;
  primaryAction?: PageHeaderAction;
  secondaryActions?: PageHeaderAction[];
  overflowActions?: PageHeaderOverflowAction[];
}

export function PageHeader({
  title,
  titleAs = "h1",
  eyebrow,
  liveMode = false,
  sidebarCollapsed = false,
  onExpandSidebar,
  primaryAction,
  secondaryActions = [],
  overflowActions = [],
}: PageHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingDestructive, setPendingDestructive] =
    useState<PageHeaderOverflowAction | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  // Enforce strict action budget: max 2 secondary actions
  const cappedSecondary = secondaryActions.slice(0, 2);

  useEffect(() => {
    if (!menuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    }
    function onMouseDown(e: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [menuOpen]);

  return (
    <header
      className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-8"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="flex min-w-0 items-center gap-3">
        {sidebarCollapsed && onExpandSidebar && (
          <button
            type="button"
            aria-label="Expand sidebar"
            title="Expand sidebar (⌘\)"
            onClick={onExpandSidebar}
            className="cursor-pointer border p-1.5 transition-colors hover:bg-white/5"
            style={{
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <PanelLeftOpen className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        )}
        <div className="min-w-0">
          {eyebrow && (
            <div
              className="text-[10px] uppercase tracking-[0.14em]"
              style={{
                color: "var(--text-muted)",
                fontFamily: "var(--font-mono)",
              }}
            >
              {eyebrow}
            </div>
          )}
          <div className="flex items-center gap-2.5">
            {titleAs === "h1" ? (
              <h1
                className="truncate text-lg font-semibold"
                style={{
                  color: "var(--text-primary)",
                  fontFamily: "var(--font-display)",
                }}
              >
                {title}
              </h1>
            ) : (
              <div
                className="truncate text-lg font-semibold"
                style={{
                  color: "var(--text-primary)",
                  fontFamily: "var(--font-display)",
                }}
              >
                {title}
              </div>
            )}
            {liveMode && (
              <span
                className="inline-flex items-center gap-1 border px-2 py-0.5 text-[10px] uppercase tracking-wider"
                style={{
                  borderColor: "var(--accent-primary)",
                  backgroundColor: "var(--accent-subtle)",
                  color: "var(--accent-primary)",
                  fontFamily: "var(--font-mono)",
                  borderRadius: "var(--radius-pill)",
                }}
              >
                <Radio className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                Live
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {cappedSecondary.map((action) => (
          <button
            key={action.label}
            type="button"
            disabled={action.disabled}
            onClick={action.onClick}
            className="cursor-pointer border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-white/5 disabled:opacity-50"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "transparent",
              color: "var(--text-secondary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            {action.label}
          </button>
        ))}

        {primaryAction && (
          <button
            type="button"
            disabled={primaryAction.disabled}
            onClick={primaryAction.onClick}
            className="cursor-pointer px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50"
            style={{
              backgroundColor: "var(--accent-primary)",
              color: "#ffffff", // color-ok: white text on solid accent fill
              borderRadius: "var(--radius-sm)",
            }}
          >
            {primaryAction.label}
          </button>
        )}

        {overflowActions.length > 0 && (
          <div ref={menuContainerRef} className="relative">
            <button
              type="button"
              aria-label="More actions"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="cursor-pointer border p-1.5 transition-colors hover:bg-white/5"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="More actions"
                className="absolute right-0 top-full z-30 mt-1 w-48 border p-1"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-strong)",
                  borderRadius: "var(--radius-md)",
                  boxShadow: "var(--shadow-elevated)",
                }}
              >
                {overflowActions.map((item) => (
                  <button
                    key={item.label}
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      if (item.destructive) {
                        setPendingDestructive(item);
                      } else {
                        item.onSelect();
                      }
                    }}
                    className="w-full cursor-pointer px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-white/5"
                    style={{
                      color: item.destructive
                        ? "var(--danger)"
                        : "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {pendingDestructive && (
        <ConfirmDialog
          title={pendingDestructive.confirmTitle ?? `${pendingDestructive.label}?`}
          message={
            pendingDestructive.confirmMessage ??
            "This action cannot be undone. Are you sure you want to continue?"
          }
          confirmLabel={pendingDestructive.confirmLabel ?? "Confirm"}
          destructive
          onConfirm={() => {
            const action = pendingDestructive;
            setPendingDestructive(null);
            action.onSelect();
          }}
          onCancel={() => setPendingDestructive(null)}
        />
      )}
    </header>
  );
}
