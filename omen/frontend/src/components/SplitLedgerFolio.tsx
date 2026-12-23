import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, MoreHorizontal, Plus, Search } from "lucide-react";
import { useViewportTier } from "../hooks/useViewportTier";

export interface SplitLedgerOverflowAction {
  label: string;
  onClick: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

export interface SplitLedgerPrimaryAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

export interface SplitLedgerFolioProps<T> {
  title: string;
  countLabel?: string;
  filterPlaceholder?: string;
  items: T[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  getItemKey: (item: T) => string;
  getItemTitle: (item: T) => string;
  getItemSubline?: (item: T) => string | undefined;
  getItemSearchText?: (item: T) => string;
  getItemBadge?: (item: T) => ReactNode;
  primaryAction?: SplitLedgerPrimaryAction;
  overflowActions?: SplitLedgerOverflowAction[];
  loading?: boolean;
  emptyListMessage?: string;
  renderFolio: (selectedItem: T | null) => ReactNode;
}

export function SplitLedgerFolio<T>({
  title,
  countLabel,
  filterPlaceholder,
  items,
  selectedId,
  onSelect,
  getItemKey,
  getItemTitle,
  getItemSubline,
  getItemSearchText,
  getItemBadge,
  primaryAction,
  overflowActions = [],
  loading = false,
  emptyListMessage = "No entries yet.",
  renderFolio,
}: SplitLedgerFolioProps<T>) {
  const tier = useViewportTier();
  const isSinglePane = tier === "tablet-2";
  const [singlePaneView, setSinglePaneView] = useState<"index" | "folio">("index");
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const normalized = query.trim().toLowerCase();
  const filtered = normalized
    ? items.filter((item) => {
        const text = getItemSearchText
          ? getItemSearchText(item)
          : `${getItemTitle(item)} ${getItemSubline?.(item) ?? ""}`;
        return text.toLowerCase().includes(normalized);
      })
    : items;

  const activeItem =
    items.find((item) => getItemKey(item) === selectedId) ??
    filtered[0] ??
    null;

  return (
    <div
      data-testid="split-ledger-folio"
      data-layout-mode={isSinglePane ? "single-pane" : "split"}
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Restrained Header: Title + 1 Primary Action + Overflow */}
      <div
        className="flex shrink-0 items-center justify-between gap-4 border-b px-5 py-3"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="min-w-0">
          <h2
            className="truncate text-lg font-semibold"
            style={{
              fontFamily: "var(--font-display)",
              color: "var(--text-primary)",
            }}
          >
            {title}
          </h2>
          {countLabel && (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {countLabel}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {primaryAction && (
            <button
              type="button"
              disabled={primaryAction.disabled}
              onClick={primaryAction.onClick}
              className="inline-flex cursor-pointer items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{
                backgroundColor: "var(--accent-primary)",
                borderColor: "var(--accent-hover)",
                color: "#ffffff", // color-ok: white text on solid accent fill
                borderRadius: "var(--radius-sm)",
              }}
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>{primaryAction.label}</span>
            </button>
          )}

          {overflowActions.length > 0 && (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                aria-label="More actions"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((prev) => !prev)}
                className="inline-flex cursor-pointer items-center justify-center border p-1.5 transition-colors hover:opacity-90"
                style={{
                  backgroundColor: "var(--bg-elevated)",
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
                  className="absolute right-0 z-30 mt-1.5 min-w-[180px] border py-1"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-strong)",
                    borderRadius: "var(--radius-sm)",
                    boxShadow: "var(--shadow-elevated)",
                  }}
                >
                  {overflowActions.map((action) => (
                    <button
                      key={action.label}
                      type="button"
                      role="menuitem"
                      disabled={action.disabled}
                      onClick={() => {
                        setMenuOpen(false);
                        action.onClick();
                      }}
                      className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs font-medium transition-colors hover:opacity-90 disabled:opacity-40"
                      style={{
                        color: action.destructive
                          ? "var(--danger)"
                          : "var(--text-primary)",
                      }}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Master-Detail Split: 272px Index Rail + Full-Height Folio Canvas (single-pane on Tablet Tier 2) */}
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {(!isSinglePane || singlePaneView === "index") && (
        <aside
          aria-label={`${title} index`}
          className={
            isSinglePane
              ? "flex w-full min-h-0 flex-1 flex-col"
              : "flex w-[272px] shrink-0 flex-col min-h-0 border-r"
          }
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div
            className="shrink-0 border-b p-2.5"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div
              className="flex items-center gap-2 border px-2.5 py-1.5 text-xs"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <Search
                className="h-3.5 w-3.5 shrink-0"
                strokeWidth={1.5}
                style={{ color: "var(--text-muted)" }}
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={filterPlaceholder ?? `Filter ${title.toLowerCase()}...`}
                className="w-full min-w-0 bg-transparent text-xs outline-none"
                style={{ color: "var(--text-primary)" }}
              />
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {loading ? (
              <p className="px-3.5 py-4 text-xs" style={{ color: "var(--text-muted)" }}>
                Loading…
              </p>
            ) : filtered.length === 0 ? (
              <p className="px-3.5 py-4 text-xs italic" style={{ color: "var(--text-muted)" }}>
                {normalized ? "No matching entries." : emptyListMessage}
              </p>
            ) : (
              <ul className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                {filtered.map((item) => {
                  const key = getItemKey(item);
                  const isSelected = activeItem !== null && getItemKey(activeItem) === key;
                  const subline = getItemSubline?.(item);
                  const badge = getItemBadge?.(item);
                  return (
                    <li key={key} style={{ borderColor: "var(--border-subtle)" }}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelect(key);
                          if (isSinglePane) {
                            setSinglePaneView("folio");
                          }
                        }}
                        aria-current={isSelected ? "true" : undefined}
                        className="w-full cursor-pointer border-l-2 px-3.5 py-2.5 text-left transition-colors"
                        style={{
                          borderLeftColor: isSelected
                            ? "var(--accent-primary)"
                            : "transparent",
                          backgroundColor: isSelected
                            ? "var(--bg-elevated)"
                            : "transparent",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="truncate text-sm font-medium"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {getItemTitle(item)}
                          </span>
                          {badge && <span className="shrink-0">{badge}</span>}
                        </div>
                        {subline && (
                          <div
                            className="mt-0.5 truncate text-xs"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {subline}
                          </div>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
        )}

        {(!isSinglePane || singlePaneView === "folio") && (
        <section
          aria-label={`${title} folio`}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto"
          style={{
            padding: "var(--sheet-pad)",
            backgroundColor: "var(--bg-canvas)",
          }}
        >
          {isSinglePane && (
            <div className="mb-3">
              <button
                type="button"
                onClick={() => setSinglePaneView("index")}
                className="inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-1.5 text-xs font-medium transition-colors"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-secondary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>Back to {title}</span>
              </button>
            </div>
          )}
          {renderFolio(activeItem)}
        </section>
        )}
      </div>
    </div>
  );
}
