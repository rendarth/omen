import { useEffect, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";

export interface OverflowMenuItem {
  label: string;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

interface OverflowMenuProps {
  items: OverflowMenuItem[];
  ariaLabel?: string;
  menuWidthClass?: string;
}

export function OverflowMenu({
  items,
  ariaLabel = "More actions",
  menuWidthClass = "min-w-[180px]",
}: OverflowMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const firstEnabled = menuRef.current?.querySelector<HTMLElement>(
      '[role="menuitem"]:not([disabled])'
    );
    firstEnabled?.focus();

    function onMouseDown(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (
        e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === "Home" ||
        e.key === "End"
      ) {
        const menuItems = Array.from(
          menuRef.current?.querySelectorAll<HTMLElement>(
            '[role="menuitem"]:not([disabled])'
          ) ?? []
        );
        if (menuItems.length === 0) return;
        e.preventDefault();
        const currentIndex = menuItems.indexOf(
          document.activeElement as HTMLElement
        );
        if (e.key === "Home") {
          menuItems[0].focus();
        } else if (e.key === "End") {
          menuItems[menuItems.length - 1].focus();
        } else if (e.key === "ArrowDown") {
          menuItems[(currentIndex + 1) % menuItems.length].focus();
        } else {
          menuItems[
            currentIndex <= 0 ? menuItems.length - 1 : currentIndex - 1
          ].focus();
        }
      }
    }

    document.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex cursor-pointer items-center justify-center border p-1.5 transition-colors hover:bg-[var(--bg-elevated)]"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-secondary)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={ariaLabel}
          className={`absolute right-0 top-full z-30 mt-1.5 ${menuWidthClass} border p-1`}
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-strong)",
            borderRadius: "var(--radius-sm)",
            boxShadow: "var(--shadow-elevated)",
          }}
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className="flex w-full cursor-pointer items-center px-2.5 py-1.5 text-left text-xs font-medium transition-colors hover:bg-[var(--bg-surface)] disabled:opacity-40"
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
  );
}
