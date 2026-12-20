import {
  BookOpen,
  Calendar,
  Compass,
  Database,
  FileText,
  GitBranch,
  Map,
  Settings,
  Shield,
  Skull,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Users,
} from "lucide-react";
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
}: {
  item: NavItem;
  isActive: boolean;
  onSelect: (id: WorkspaceSection) => void;
}) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      aria-current={isActive ? "page" : undefined}
      onClick={() => {
        onSelect(item.id);
      }}
      className="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-left text-sm transition-colors"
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

export function Sidebar({ ws }: { ws: CampaignWorkspace }) {
  const terms = useTerms();
  const campaignLabel = terms.campaign;
  const { activeCampaign, creating, section } = ws;

  const navItems: NavItem[] = [
    { id: "overview", label: "Overview", icon: FileText },
    { id: "sessions", label: terms.sessions, icon: Calendar, count: ws.sessions.length },
    { id: "pcs", label: terms.pcs, icon: Shield },
    { id: "npcs", label: terms.npcs, icon: Users, count: ws.npcs.length },
    { id: "threads", label: terms.plot_threads, icon: GitBranch, count: ws.threads.length },
    { id: "quests", label: terms.quests, icon: Compass, count: ws.quests.length },
    { id: "rail", label: terms.adventure_rail, icon: Map },
    { id: "adhoc", label: "Ad-Hoc Rolling", icon: Sparkles },
    { id: "bestiary", label: terms.bestiary, icon: Skull },
    { id: "encounters", label: terms.encounters, icon: Swords },
    {
      id: "profile",
      label: `System Profile & ${terms.rulebooks}`,
      icon: SlidersHorizontal,
    },
  ];

  return (
    <aside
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
        onSelect={(slug) => void ws.selectCampaign(slug)}
        onNew={() => ws.setCreating(true)}
      />

      {/* Active Campaign & Global Navigation Sections */}
      <nav
        aria-label={`${campaignLabel} sections`}
        className="flex-1 space-y-0.5 overflow-y-auto p-3"
      >
        {activeCampaign ? (
          navItems.map((item) => (
            <SidebarNavButton
              key={item.id}
              item={item}
              isActive={!creating && section === item.id}
              onSelect={ws.openSection}
            />
          ))
        ) : (
          <p className="px-2 py-4 text-xs" style={{ color: "var(--text-muted)" }}>
            {ws.loadingList
              ? "Loading workspace..."
              : `No active ${campaignLabel.toLowerCase()}.`}
          </p>
        )}

        <div
          className="my-2 border-t pt-2 space-y-0.5"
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
        className="border-t px-4 py-3 text-[11px]"
        style={{
          borderColor: "var(--border-subtle)",
          color: "var(--text-muted)",
          fontFamily: "var(--font-mono)",
        }}
      >
        OMEN · Local-First {terms.dm} Companion
      </div>
    </aside>
  );
}
