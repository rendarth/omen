import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CornerDownLeft, Dices, Search, X } from "lucide-react";
import {
  filterPaletteItems,
  parseDiceQuery,
  type PaletteItem,
} from "./commandPaletteItems";

interface CommandPaletteProps {
  isOpen: boolean;
  items: PaletteItem[];
  onClose: () => void;
  onSelectItem: (item: PaletteItem) => void;
  onRollDice: (expression: string) => Promise<void> | void;
}

export function CommandPalette({
  isOpen,
  items,
  onClose,
  onSelectItem,
  onRollDice,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const diceExpression = useMemo(() => parseDiceQuery(query), [query]);
  const filtered = useMemo(
    () => filterPaletteItems(items, query),
    [items, query]
  );

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  if (!isOpen) return null;

  const activeItem = filtered[selectedIndex] ?? filtered[0] ?? null;
  const activeOptionId = activeItem ? `${listboxId}-${activeItem.id}` : undefined;

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % filtered.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (diceExpression) {
        void onRollDice(diceExpression);
        onClose();
        return;
      }
      if (activeItem) {
        onSelectItem(activeItem);
        onClose();
      }
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
      <button
        type="button"
        aria-label="Close Command Palette overlay"
        tabIndex={-1}
        onClick={onClose}
        className="fixed inset-0 cursor-default"
        style={{ backgroundColor: "var(--bg-scrim)" }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        className="relative z-10 flex w-full max-w-3xl flex-col overflow-hidden border"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-strong)",
          borderRadius: "var(--radius-md)",
          boxShadow: "var(--shadow-elevated)",
        }}
      >
        {/* Search Input Header */}
        <div
          className="flex items-center gap-3 border-b px-4 py-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <Search
            className="h-4 w-4 shrink-0"
            strokeWidth={1.5}
            style={{ color: "var(--text-muted)" }}
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Jump to view, entity, action, or type 'roll 2d6+3'..."
            aria-label="Search command palette"
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: "var(--text-primary)" }}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Command Palette"
            className="cursor-pointer p-1 transition-colors"
            style={{ color: "var(--text-muted)" }}
          >
            <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        {/* Inline Dice Roller Banner */}
        {diceExpression && (
          <button
            type="button"
            data-testid="palette-dice-banner"
            onClick={() => {
              void onRollDice(diceExpression);
              onClose();
            }}
            className="flex w-full cursor-pointer items-center justify-between border-b px-4 py-2.5 text-left text-sm transition-colors"
            style={{
              backgroundColor: "var(--accent-subtle)",
              borderColor: "var(--accent-primary)",
              color: "var(--text-primary)",
            }}
          >
            <span className="flex items-center gap-2.5">
              <Dices
                className="h-4 w-4 shrink-0"
                strokeWidth={1.5}
                style={{ color: "var(--accent-primary)" }}
                aria-hidden="true"
              />
              <span>
                Roll{" "}
                <strong style={{ fontFamily: "var(--font-mono)" }}>
                  {diceExpression}
                </strong>
              </span>
            </span>
            <span
              className="flex items-center gap-1 text-xs"
              style={{
                color: "var(--text-secondary)",
                fontFamily: "var(--font-mono)",
              }}
            >
              <span>Press Enter to roll &amp; log</span>
              <CornerDownLeft className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            </span>
          </button>
        )}

        {/* Two-Column Split-Preview Spotlight */}
        <div className="grid max-h-[55vh] min-h-[300px] grid-cols-1 sm:grid-cols-5">
          {/* Left Column: Filtered Results */}
          <div
            id={listboxId}
            role="listbox"
            aria-label="Command results"
            className="overflow-y-auto border-r p-2 sm:col-span-3"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {filtered.length === 0 ? (
              <p
                className="px-3 py-6 text-center text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                {diceExpression
                  ? `Press Enter to roll ${diceExpression}`
                  : "No matching views, entities, or actions."}
              </p>
            ) : (
              filtered.map((item, idx) => {
                const isSelected = idx === selectedIndex;
                return (
                  <button
                    id={`${listboxId}-${item.id}`}
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      onSelectItem(item);
                      onClose();
                    }}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left transition-colors"
                    style={{
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: isSelected
                        ? "var(--accent-subtle)"
                        : "transparent",
                      color: isSelected
                        ? "var(--text-primary)"
                        : "var(--text-secondary)",
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {item.title}
                      </div>
                      <div
                        className="truncate text-xs"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {item.subtitle}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {item.shortcut && (
                        <kbd
                          className="border px-1.5 py-0.5 text-[10px]"
                          style={{
                            borderColor: "var(--border-strong)",
                            color: "var(--text-muted)",
                            fontFamily: "var(--font-mono)",
                            borderRadius: "var(--radius-sm)",
                          }}
                        >
                          {item.shortcut}
                        </kbd>
                      )}
                      <span
                        className="border px-1.5 py-0.5 text-[10px] uppercase tracking-wider"
                        style={{
                          borderColor: "var(--border-subtle)",
                          color: isSelected
                            ? "var(--accent-primary)"
                            : "var(--text-muted)",
                          fontFamily: "var(--font-mono)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        {item.category}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right Column: Live Preview Pane */}
          <div
            data-testid="palette-preview"
            className="hidden flex-col justify-between overflow-y-auto p-4 sm:col-span-2 sm:flex"
            style={{ backgroundColor: "var(--bg-elevated)" }}
          >
            {activeItem ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[10px] uppercase tracking-[0.14em]"
                    style={{
                      color: "var(--accent-primary)",
                      fontFamily: "var(--font-mono)",
                    }}
                  >
                    {activeItem.category}
                  </span>
                  {activeItem.shortcut && (
                    <kbd
                      className="border px-1.5 py-0.5 text-[10px]"
                      style={{
                        borderColor: "var(--border-strong)",
                        color: "var(--text-muted)",
                        fontFamily: "var(--font-mono)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      {activeItem.shortcut}
                    </kbd>
                  )}
                </div>
                <div>
                  <h3
                    className="text-base font-semibold"
                    style={{
                      color: "var(--text-primary)",
                      fontFamily: "var(--font-display)",
                    }}
                  >
                    {activeItem.title}
                  </h3>
                  <p
                    className="mt-0.5 text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {activeItem.subtitle}
                  </p>
                </div>
                <p
                  className="text-xs leading-relaxed"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {activeItem.previewSummary}
                </p>
                {activeItem.previewMeta && activeItem.previewMeta.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {activeItem.previewMeta.map((meta) => (
                      <span
                        key={meta}
                        className="border px-2 py-0.5 text-[10px]"
                        style={{
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-muted)",
                          fontFamily: "var(--font-mono)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        {meta}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Select an item to preview.
              </p>
            )}
          </div>
        </div>

        {/* Footer Hints */}
        <div
          className="flex items-center justify-between border-t px-4 py-2 text-[11px]"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-muted)",
            fontFamily: "var(--font-mono)",
          }}
        >
          <span>↑↓ Navigate · ↵ Select · Esc Close</span>
          <span>Type roll 2d6+3 for inline dice</span>
        </div>
      </div>
    </div>
  );
}
