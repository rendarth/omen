import { useState } from "react";
import {
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  Compass,
  Database,
  FileText,
  GitBranch,
  HelpCircle,
  Map,
  PanelLeftClose,
  Radio,
  Settings,
  Shield,
  Skull,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Users,
} from "lucide-react";
import { useViewportTier } from "../hooks/useViewportTier";
import { useTerms } from "../terminology";
import { CampaignSwitcher } from "./CampaignSwitcher";
import type { CampaignWorkspace, WorkspaceSection } from "./useCampaignWorkspace";

interface NavItem {
  id: WorkspaceSection;
  label: string;
  icon: typeof FileText;
  count?: number;
}

function SidebarNavButton({
  item,
  isActive,
  onSelect,
  compact = false,
}: {
  item: NavItem;
  isActive: boolean;
  onSelect: (id: WorkspaceSection) => void;
  compact?: boolean;
}) {
  const Icon = item.icon;
  if (compact) {
    return (
      <button
        type="button"
        aria-label={item.label}
        title={item.label}
        aria-current={isActive ? "page" : undefined}
        onClick={() => {
          onSelect(item.id);
        }}
        className="flex h-10 w-10 cursor-pointer items-center justify-center transition-colors"
        style={{
          borderRadius: "var(--radius-sm)",
          backgroundColor: isActive ? "var(--accent-subtle)" : "transparent",
          color: isActive ? "var(--accent-primary)" : "var(--text-secondary)",
          borderLeft: isActive
            ? "2px solid var(--accent-primary)"
            : "2px solid transparent",
        }}
      >
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-current={isActive ? "page" : undefined}
      onClick={() => {
        onSelect(item.id);
      }}
      className="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 text-left text-sm transition-colors"
      style={{
        borderRadius: "var(--radius-sm)",
        backgroundColor: isActive ? "var(--accent-subtle)" : "transparent",
        color: isActive ? "var(--accent-primary)" : "var(--text-secondary)",
        borderLeft: isActive
          ? "2px solid var(--accent-primary)"
          : "2px solid transparent",
      }}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <span className="truncate">{item.label}</span>
      </span>
      {item.count !== undefined && (
        <span
          className="text-xs tabular-nums"
          style={{
            color: "var(--text-muted)",
            fontFamily: "var(--font-mono)",
          }}
        >
          {item.count}
        </span>
      )}
    </button>
  );
}

const SIDEBAR_GLOBAL_ITEMS: NavItem[] = [
  { id: "sourcebooks", label: "Sourcebook Library", icon: BookOpen },
  { id: "ollama", label: "Local Models", icon: Database },
];

const SETTINGS_NAV_ITEM: NavItem = {
  id: "settings",
  label: "Settings",
  icon: Settings,
};

export function Sidebar({
  ws,
  onOpenPalette,
  onOpenShortcuts,
}: {
  ws: CampaignWorkspace;
  onOpenPalette?: () => void;
  onOpenShortcuts?: () => void;
}) {
  const terms = useTerms();
  const tier = useViewportTier();
  const isRail = tier !== "desktop";
  const campaignLabel = terms.campaign;
  const { activeCampaign, creating, section, liveMode } = ws;
  const [worldExpanded, setWorldExpanded] = useState(false);

  const playItems: NavItem[] = [
    { id: "overview", label: "Overview", icon: FileText },
    { id: "sessions", label: terms.sessions, icon: Calendar, count: ws.sessions.length },
    { id: "encounters", label: terms.encounters, icon: Swords },
    { id: "rail", label: terms.adventure_rail, icon: Map },
    { id: "adhoc", label: "Ad-Hoc Rolling", icon: Sparkles },
  ];

  const worldItems: NavItem[] = [
    { id: "npcs", label: terms.npcs, icon: Users, count: ws.npcs.length },
    { id: "pcs", label: terms.pcs, icon: Shield },
    { id: "threads", label: terms.plot_threads, icon: GitBranch, count: ws.threads.length },
    { id: "quests", label: terms.quests, icon: Compass, count: ws.quests.length },
  ];

  const referenceItems: NavItem[] = [
    { id: "bestiary", label: terms.bestiary, icon: Skull },
    ...SIDEBAR_GLOBAL_ITEMS,
    { id: "profile", label: "System Profile", icon: SlidersHorizontal },
  ];

  if (isRail) {
    const railNavItems: NavItem[] = activeCampaign
      ? [...playItems, ...worldItems, ...referenceItems]
      : SIDEBAR_GLOBAL_ITEMS;

    return (
      <aside
        data-testid="workspace-sidebar"
        data-sidebar-mode="rail"
        aria-label={`${campaignLabel} rail`}
        className="flex w-14 shrink-0 flex-col items-center border-r"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div
          className="flex w-full flex-col items-center gap-2 border-b py-2.5"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <button
            type="button"
            onClick={ws.toggleSidebar}
            aria-label="Collapse sidebar"
            title="Collapse sidebar (⌘\\)"
            className="flex h-9 w-9 cursor-pointer items-center justify-center transition-colors hover:bg-[var(--bg-elevated)]"
            style={{
              color: "var(--text-muted)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <PanelLeftClose className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
          <CampaignSwitcher
            compact
            campaigns={ws.campaigns}
            activeCampaign={activeCampaign}
            activeProfile={ws.activeProfile}
            systemProfiles={ws.systemProfiles}
            onSelect={ws.requestCampaignSwitch}
            onSelectProfile={ws.requestProfileSwitch}
            onNew={() => ws.setCreating(true)}
            onCollapseSidebar={ws.toggleSidebar}
          />
          <button
            type="button"
            aria-label="Toggle Live Mode"
            aria-pressed={liveMode}
            title={`Live Mode: ${liveMode ? "ON" : "PREP"} (⌘⇧L)`}
            onClick={ws.toggleLiveMode}
            className="flex h-9 w-9 cursor-pointer items-center justify-center border transition-colors"
            style={{
              backgroundColor: liveMode
                ? "var(--accent-subtle)"
                : "var(--bg-elevated)",
              borderColor: liveMode
                ? "var(--accent-primary)"
                : "var(--border-subtle)",
              color: liveMode ? "var(--accent-primary)" : "var(--text-muted)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <Radio className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <nav
          aria-label={`${campaignLabel} sections`}
          className="flex flex-1 flex-col items-center gap-1 overflow-y-auto py-2"
        >
          {railNavItems.map((item) => (
            <SidebarNavButton
              key={item.id}
              item={item}
              isActive={!creating && section === item.id}
              onSelect={ws.openSection}
              compact
            />
          ))}
        </nav>

        <nav
          aria-label="Settings"
          className="flex w-full flex-col items-center gap-1 border-t py-2"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <SidebarNavButton
            item={SETTINGS_NAV_ITEM}
            isActive={!creating && section === SETTINGS_NAV_ITEM.id}
            onSelect={ws.openSection}
            compact
          />
          {onOpenPalette && (
            <button
              type="button"
              onClick={onOpenPalette}
              aria-label="Open Command Palette"
              title="Command Palette (⌘K)"
              className="flex h-9 w-9 cursor-pointer items-center justify-center border text-[10px] transition-colors"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-strong)",
                color: "var(--text-secondary)",
                borderRadius: "var(--radius-sm)",
                fontFamily: "var(--font-mono)",
              }}
            >
              ⌘K
            </button>
          )}
          {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              aria-label="Keyboard Shortcuts"
              title="Keyboard Shortcuts (⌘/)"
              className="flex h-9 w-9 cursor-pointer items-center justify-center border transition-colors"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-strong)",
                color: "var(--text-secondary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
        </nav>
      </aside>
    );
  }

  return (
    <aside
      data-testid="workspace-sidebar"
      data-sidebar-mode="expanded"
      className="flex w-60 shrink-0 flex-col border-r"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <CampaignSwitcher
        campaigns={ws.campaigns}
        activeCampaign={activeCampaign}
        activeProfile={ws.activeProfile}
        systemProfiles={ws.systemProfiles}
        onSelect={ws.requestCampaignSwitch}
        onSelectProfile={ws.requestProfileSwitch}
        onNew={() => ws.setCreating(true)}
        onCollapseSidebar={ws.toggleSidebar}
      />

      {/* Prominent Live Mode Toggle */}
      <div className="px-3 pt-3">
        <button
          type="button"
          aria-pressed={liveMode}
          title="Toggle Live Mode (⌘⇧L)"
          onClick={ws.toggleLiveMode}
          className="flex w-full cursor-pointer items-center justify-between border px-2.5 py-2 text-xs font-medium transition-colors"
          style={{
            backgroundColor: liveMode
              ? "var(--accent-subtle)"
              : "var(--bg-elevated)",
            borderColor: liveMode
              ? "var(--accent-primary)"
              : "var(--border-subtle)",
            color: liveMode ? "var(--text-primary)" : "var(--text-secondary)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <span className="flex items-center gap-2">
            <Radio
              className="h-3.5 w-3.5"
              strokeWidth={1.5}
              style={{
                color: liveMode ? "var(--accent-primary)" : "var(--text-muted)",
              }}
              aria-hidden="true"
            />
            Live Mode
          </span>
          <span
            className="text-[10px] uppercase tracking-wider"
            style={{
              color: liveMode ? "var(--accent-hover)" : "var(--text-muted)",
              fontFamily: "var(--font-mono)",
            }}
          >
            {liveMode ? "ON" : "PREP"}
          </span>
        </button>
      </div>

      {/* Workflow-Grouped Navigation Sections */}
      <nav
        aria-label={`${campaignLabel} sections`}
        className="flex-1 space-y-4 overflow-y-auto p-3"
      >
        {activeCampaign ? (
          <>
            <div className="space-y-0.5">
              <div
                className="px-2 pb-1 text-[10px] uppercase tracking-[0.14em]"
                style={{
                  color: "var(--text-muted)",
                  fontFamily: "var(--font-mono)",
                }}
              >
                Play
              </div>
              {playItems.map((item) => (
                <SidebarNavButton
                  key={item.id}
                  item={item}
                  isActive={!creating && section === item.id}
                  onSelect={ws.openSection}
                />
              ))}
              {liveMode && (
                <SidebarNavButton
                  item={worldItems[0]}
                  isActive={!creating && section === "npcs"}
                  onSelect={ws.openSection}
                />
              )}
            </div>

            {liveMode ? (
              <div
                className="border-t pt-2"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <button
                  type="button"
                  aria-expanded={worldExpanded}
                  onClick={() => setWorldExpanded((v) => !v)}
                  className="flex w-full cursor-pointer items-center justify-between px-2 py-1.5 text-[10px] uppercase tracking-[0.14em]"
                  style={{
                    color: "var(--text-muted)",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  <span>World &amp; Reference</span>
                  {worldExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  )}
                </button>
                {worldExpanded && (
                  <div className="mt-1 space-y-0.5">
                    {[...worldItems.slice(1), ...referenceItems].map((item) => (
                      <SidebarNavButton
                        key={item.id}
                        item={item}
                        isActive={!creating && section === item.id}
                        onSelect={ws.openSection}
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="space-y-0.5">
                  <div
                    className="px-2 pb-1 text-[10px] uppercase tracking-[0.14em]"
                    style={{
                      color: "var(--text-muted)",
                      fontFamily: "var(--font-mono)",
                    }}
                  >
                    World
                  </div>
                  {worldItems.map((item) => (
                    <SidebarNavButton
                      key={item.id}
                      item={item}
                      isActive={!creating && section === item.id}
                      onSelect={ws.openSection}
                    />
                  ))}
                </div>

                <div className="space-y-0.5">
                  <div
                    className="px-2 pb-1 text-[10px] uppercase tracking-[0.14em]"
                    style={{
                      color: "var(--text-muted)",
                      fontFamily: "var(--font-mono)",
                    }}
                  >
                    Reference
                  </div>
                  {referenceItems.map((item) => (
                    <SidebarNavButton
                      key={item.id}
                      item={item}
                      isActive={!creating && section === item.id}
                      onSelect={ws.openSection}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <p className="px-2 py-2 text-xs" style={{ color: "var(--text-muted)" }}>
              {ws.loadingList
                ? "Loading workspace..."
                : `No active ${campaignLabel.toLowerCase()}.`}
            </p>
            <div
              className="border-t pt-2 space-y-0.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              {SIDEBAR_GLOBAL_ITEMS.map((item) => (
                <SidebarNavButton
                  key={item.id}
                  item={item}
                  isActive={!creating && section === item.id}
                  onSelect={ws.openSection}
                />
              ))}
            </div>
          </>
        )}
      </nav>

      {/* Settings anchored at the very bottom of the sidebar */}
      <nav
        aria-label="Settings"
        className="border-t p-3"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <SidebarNavButton
          item={SETTINGS_NAV_ITEM}
          isActive={!creating && section === SETTINGS_NAV_ITEM.id}
          onSelect={ws.openSection}
        />
      </nav>

      <div
        className="flex items-center justify-between gap-2 border-t px-3 py-2.5 text-[11px]"
        style={{
          borderColor: "var(--border-subtle)",
          color: "var(--text-muted)",
          fontFamily: "var(--font-mono)",
        }}
      >
        <span className="truncate">OMEN · {terms.dm}</span>
        <div className="flex shrink-0 items-center gap-1.5">
          {onOpenPalette && (
            <button
              type="button"
              onClick={onOpenPalette}
              aria-label="Open Command Palette"
              title="Command Palette (⌘K)"
              className="cursor-pointer border px-1.5 py-0.5 text-[10px] transition-colors"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-strong)",
                color: "var(--text-secondary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              ⌘K
            </button>
          )}
          {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              aria-label="Keyboard Shortcuts"
              title="Keyboard Shortcuts (⌘/)"
              className="flex cursor-pointer items-center justify-center border p-1 transition-colors"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-strong)",
                color: "var(--text-secondary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <HelpCircle className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
