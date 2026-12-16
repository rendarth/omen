import type { CampaignDetail, NPCSummary, PlotThreadSummary, SystemProfile } from "../api";
import { useTerms } from "../terminology";
import { SystemProfileSelect } from "./ProfileSection";
import type { WorkspaceSection } from "./useCampaignWorkspace";

interface CampaignLedgerProps {
  campaign: CampaignDetail;
  activeProfile: SystemProfile | null;
  systemProfiles: SystemProfile[];
  npcs: NPCSummary[];
  threads: PlotThreadSummary[];
  onRequestSwitch: (profileId: string) => void;
  onOpenSection: (section: WorkspaceSection) => void;
}

export function CampaignLedger({
  campaign,
  activeProfile,
  systemProfiles,
  npcs,
  threads,
  onRequestSwitch,
  onOpenSection,
}: CampaignLedgerProps) {
  const terms = useTerms();
  const campaignLabel = terms.campaign;
  const threadsLabel = terms.plot_threads;
  const npcsLabel = terms.npcs;
  const activeThreads = threads.filter((t) => t.status === "active");
  return (
  <aside
    aria-label={`${campaignLabel} ledger`}
    className="hidden w-64 shrink-0 flex-col gap-6 border-l p-5 xl:flex"
    style={{
      backgroundColor: "var(--bg-surface)",
      borderColor: "var(--border-subtle)",
    }}
  >
    {/* Active System Profile */}
    <div>
      <div
        className="text-[10px] uppercase tracking-[0.14em]"
        style={{
          color: "var(--text-muted)",
          fontFamily: "var(--font-mono)",
        }}
      >
        System Profile
      </div>
      {systemProfiles.length > 0 ? (
        <SystemProfileSelect
          ariaLabel="Quick switch profile"
          value={campaign.system_profile}
          profiles={systemProfiles}
          onChange={onRequestSwitch}
          className="mt-1.5 w-full border px-2 py-1 text-xs font-medium outline-none"
        />
      ) : (
        <div className="mt-1 text-sm font-medium">
          {activeProfile?.name ?? campaign.system_profile}
        </div>
      )}
      {activeProfile?.tone && (
        <p
          className="mt-1 text-xs leading-relaxed"
          style={{ color: "var(--text-secondary)" }}
        >
          {activeProfile.tone}
        </p>
      )}
    </div>

    {/* Active Plot Threads Ledger */}
    <div
      className="border-t pt-4"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      <div
        className="text-[10px] uppercase tracking-[0.14em]"
        style={{
          color: "var(--text-muted)",
          fontFamily: "var(--font-mono)",
        }}
      >
        Active {threadsLabel}
      </div>
      {activeThreads.length === 0 ? (
        <p
          className="mt-2 text-xs"
          style={{ color: "var(--text-muted)" }}
        >
          No active {threadsLabel.toLowerCase()}.
        </p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {activeThreads.slice(0, 5).map((thread) => (
            <li key={thread.slug}>
              <button
                type="button"
                onClick={() => onOpenSection("threads")}
                className="w-full cursor-pointer truncate text-left text-xs transition-colors hover:underline"
                style={{ color: "var(--text-primary)" }}
              >
                {thread.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>

    {/* Key NPCs Ledger */}
    <div
      className="border-t pt-4"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      <div
        className="text-[10px] uppercase tracking-[0.14em]"
        style={{
          color: "var(--text-muted)",
          fontFamily: "var(--font-mono)",
        }}
      >
        Key {npcsLabel}
      </div>
      {npcs.length === 0 ? (
        <p
          className="mt-2 text-xs"
          style={{ color: "var(--text-muted)" }}
        >
          No {npcsLabel.toLowerCase()} yet.
        </p>
      ) : (
        <ul className="mt-2 space-y-2">
          {npcs.slice(0, 5).map((npc) => (
            <li key={npc.slug}>
              <button
                type="button"
                onClick={() => onOpenSection("npcs")}
                className="w-full cursor-pointer text-left transition-colors"
              >
                <div
                  className="truncate text-xs font-medium"
                  style={{ color: "var(--text-primary)" }}
                >
                  {npc.name}
                </div>
                {npc.role && (
                  <div
                    className="truncate text-[11px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {npc.role}
                  </div>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  </aside>
  );
}
