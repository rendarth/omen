import { useEffect, useRef, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import type { CampaignDetail, CampaignSummary, SystemProfile } from "../api";
import { useTerms } from "../terminology";

interface CampaignSwitcherProps {
  campaigns: CampaignSummary[];
  activeCampaign: CampaignDetail | null;
  activeProfile: SystemProfile | null;
  onSelect: (slug: string) => void;
  onNew: () => void;
}

export function CampaignSwitcher({
  campaigns,
  activeCampaign,
  activeProfile,
  onSelect,
  onNew,
}: CampaignSwitcherProps) {
  const { campaign: campaignLabel } = useTerms();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherContainerRef = useRef<HTMLDivElement | null>(null);
  const switcherButtonRef = useRef<HTMLButtonElement | null>(null);
  const switcherMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!switcherOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSwitcherOpen(false);
        switcherButtonRef.current?.focus();
        return;
      }
      if (
        e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === "Home" ||
        e.key === "End"
      ) {
        const items = Array.from(
          switcherMenuRef.current?.querySelectorAll<HTMLElement>(
            '[role="menuitem"]'
          ) ?? []
        );
        if (items.length === 0) return;
        e.preventDefault();
        const currentIndex = items.indexOf(
          document.activeElement as HTMLElement
        );
        if (e.key === "Home") {
          items[0].focus();
        } else if (e.key === "End") {
          items[items.length - 1].focus();
        } else if (e.key === "ArrowDown") {
          items[(currentIndex + 1) % items.length].focus();
        } else {
          items[
            currentIndex <= 0 ? items.length - 1 : currentIndex - 1
          ].focus();
        }
      }
    }
    function onMouseDown(e: MouseEvent) {
      if (
        switcherContainerRef.current &&
        !switcherContainerRef.current.contains(e.target as Node)
      ) {
        setSwitcherOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [switcherOpen]);

  return (
  <div
    ref={switcherContainerRef}
    className="relative border-b p-3"
    style={{ borderColor: "var(--border-subtle)" }}
  >
    <button
      ref={switcherButtonRef}
      type="button"
      aria-label={`Switch ${campaignLabel.toLowerCase()}: ${activeCampaign?.name ?? "None selected"}`}
      aria-haspopup="menu"
      aria-expanded={switcherOpen}
      onClick={() => setSwitcherOpen((open) => !open)}
      className="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-left transition-colors"
      style={{
        backgroundColor: "var(--bg-elevated)",
        border: "1px solid var(--border-subtle)",
        borderRadius: "var(--radius-md)",
      }}
    >
      <div className="min-w-0">
        <div
          className="text-[10px] uppercase tracking-[0.14em]"
          style={{
            color: "var(--text-muted)",
            fontFamily: "var(--font-mono)",
          }}
        >
          {campaignLabel}
        </div>
        <div className="truncate text-sm font-medium">
          {activeCampaign ? activeCampaign.name : `Select ${campaignLabel}`}
        </div>
        {activeProfile && (
          <div
            className="truncate text-[11px]"
            style={{ color: "var(--text-muted)" }}
          >
            {activeProfile.name}
          </div>
        )}
      </div>
      <ChevronDown
        className="h-4 w-4 shrink-0"
        style={{ color: "var(--text-muted)" }}
        strokeWidth={1.5}
        aria-hidden="true"
      />
    </button>

    {switcherOpen && (
      <div
        ref={switcherMenuRef}
        role="menu"
        aria-label={`${campaignLabel} switcher`}
        className="absolute left-3 right-3 top-[74px] z-20 border p-1.5"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-strong)",
          borderRadius: "var(--radius-md)",
        }}
      >
        {campaigns.map((c) => {
          const isSelected = activeCampaign?.slug === c.slug;
          return (
            <button
              key={c.slug}
              role="menuitem"
              type="button"
              onClick={() => {
                      setSwitcherOpen(false);
                      onSelect(c.slug);
                    }}
              className="w-full cursor-pointer px-2.5 py-1.5 text-left text-sm transition-colors"
              style={{
                borderRadius: "var(--radius-sm)",
                backgroundColor: isSelected
                  ? "var(--accent-subtle)"
                  : "transparent",
                color: isSelected
                  ? "var(--accent-primary)"
                  : "var(--text-primary)",
              }}
            >
              <div className="truncate font-medium">{c.name}</div>
            </button>
          );
        })}

        <div
          className="mt-1 border-t pt-1"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              setSwitcherOpen(false);
              onNew();
            }}
            className="flex w-full cursor-pointer items-center gap-1.5 px-2.5 py-1.5 text-xs transition-colors"
            style={{
              color: "var(--text-secondary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            New {campaignLabel}
          </button>
        </div>
      </div>
    )}
  </div>
  );
}
