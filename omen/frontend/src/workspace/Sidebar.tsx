import {
  Calendar,
  FileText,
  GitBranch,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { useTerms } from "../terminology";
import { CampaignSwitcher } from "./CampaignSwitcher";
import type { CampaignWorkspace, WorkspaceSection } from "./useCampaignWorkspace";

export function Sidebar({ ws }: { ws: CampaignWorkspace }) {
  const terms = useTerms();
  const campaignLabel = terms.campaign;
  const { activeCampaign, creating, section } = ws;

  const navItems: Array<{
    id: WorkspaceSection;
    label: string;
    icon: typeof FileText;
    count?: number;
  }> = [
    { id: "overview", label: "Overview", icon: FileText },
    { id: "sessions", label: terms.sessions, icon: Calendar, count: ws.sessions.length },
    { id: "npcs", label: terms.npcs, icon: Users, count: ws.npcs.length },
    { id: "threads", label: terms.plot_threads, icon: GitBranch, count: ws.threads.length },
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

    {/* Active Campaign Sections */}
    <nav
      aria-label={`${campaignLabel} sections`}
      className="flex-1 space-y-0.5 overflow-y-auto p-3"
    >
      {activeCampaign ? (
        navItems.map((item) => {
          const Icon = item.icon;
          const isActive = !creating && section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? "page" : undefined}
              onClick={() => {
                ws.openSection(item.id);
              }}
              className="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-left text-sm transition-colors"
              style={{
                borderRadius: "var(--radius-sm)",
                backgroundColor: isActive
                  ? "var(--accent-subtle)"
                  : "transparent",
                color: isActive
                  ? "var(--accent-primary)"
                  : "var(--text-secondary)",
                borderLeft: isActive
                  ? "2px solid var(--accent-primary)"
                  : "2px solid transparent",
              }}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Icon
                  className="h-4 w-4 shrink-0"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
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
        })
      ) : (
        <p className="px-2 py-4 text-xs" style={{ color: "var(--text-muted)" }}>
          {ws.loadingList
            ? "Loading workspace..."
            : `No active ${campaignLabel.toLowerCase()}.`}
        </p>
      )}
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
