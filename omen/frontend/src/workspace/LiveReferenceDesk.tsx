import { useCallback, useEffect, useId, useState } from "react";
import { Compass, Eye, GitBranch, ScrollText, Users } from "lucide-react";
import {
  getCampaign,
  getNPC,
  getPlotThread,
  getQuest,
  listNPCs,
  listPlotThreads,
  listQuests,
  type CampaignDetail,
  type NPCSummary,
  type PlotThreadSummary,
  type QuestSummary,
} from "../api";
import { handleRovingTabKeyDown, tabButtonAriaProps } from "../components/tabKeyboard";
import { MarkdownProse } from "../MarkdownProse";
import { useTerms } from "../terminology";
import { useOptionalRightDrawer } from "./RightDrawerContext";

type DeskTab = "cues" | "brief" | "threads";

export interface LiveReferenceDeskProps {
  campaignSlug: string;
}

export function LiveReferenceDesk({ campaignSlug }: LiveReferenceDeskProps) {
  const terms = useTerms();
  const rightDrawer = useOptionalRightDrawer();
  const tabIdPrefix = useId();
  const [activeTab, setActiveTab] = useState<DeskTab>("cues");
  const [npcs, setNpcs] = useState<NPCSummary[]>([]);
  const [quests, setQuests] = useState<QuestSummary[]>([]);
  const [threads, setThreads] = useState<PlotThreadSummary[]>([]);
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [loadedSlug, setLoadedSlug] = useState<string | null>(null);
  const loading = loadedSlug !== campaignSlug;

  useEffect(() => {
    let cancelled = false;
    const canLoad =
      typeof listNPCs === "function" ||
      typeof listQuests === "function" ||
      typeof listPlotThreads === "function" ||
      typeof getCampaign === "function";
    if (!canLoad) return;

    const loadNpcs =
      typeof listNPCs === "function"
        ? Promise.resolve(listNPCs(campaignSlug)).catch(() => [])
        : Promise.resolve<NPCSummary[]>([]);
    const loadQuests =
      typeof listQuests === "function"
        ? Promise.resolve(listQuests(campaignSlug)).catch(() => [])
        : Promise.resolve<QuestSummary[]>([]);
    const loadThreads =
      typeof listPlotThreads === "function"
        ? Promise.resolve(listPlotThreads(campaignSlug)).catch(() => [])
        : Promise.resolve<PlotThreadSummary[]>([]);
    const loadCampaign =
      typeof getCampaign === "function"
        ? Promise.resolve(getCampaign(campaignSlug)).catch(() => null)
        : Promise.resolve<CampaignDetail | null>(null);

    void Promise.all([loadNpcs, loadQuests, loadThreads, loadCampaign]).then(
      ([npcList, questList, threadList, campaignDetail]) => {
        if (cancelled) return;
        setNpcs(Array.isArray(npcList) ? npcList : []);
        setQuests(Array.isArray(questList) ? questList : []);
        setThreads(Array.isArray(threadList) ? threadList : []);
        setCampaign(campaignDetail ?? null);
        setLoadedSlug(campaignSlug);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [campaignSlug]);

  const handlePeekNpc = useCallback(
    (npc: NPCSummary) => {
      if (!rightDrawer) return;
      const subtitle = [npc.role, npc.disposition].filter(Boolean).join(" · ");
      rightDrawer.openPeek({
        name: npc.name,
        kind: terms.npc,
        subtitle: subtitle || undefined,
      });
      if (typeof getNPC !== "function") return;
      void Promise.resolve(getNPC(campaignSlug, npc.slug))
        .then((detail) => {
          if (!detail) return;
          const stats: Array<{ label: string; value: string }> = [];
          if (detail.disposition) {
            stats.push({ label: "Disposition", value: detail.disposition });
          }
          if (detail.resistance) {
            stats.push({ label: "Resistance", value: detail.resistance });
          }
          rightDrawer.openPeek({
            name: detail.name,
            kind: terms.npc,
            subtitle: [detail.role, detail.disposition]
              .filter(Boolean)
              .join(" · ") || undefined,
            summary: detail.public_knowledge || undefined,
            dmOnlyNotes: detail.dm_only_notes || undefined,
            stats: stats.length > 0 ? stats : undefined,
          });
        })
        .catch(() => {
          // Keep summary peek open if detail fetch fails
        });
    },
    [campaignSlug, rightDrawer, terms.npc]
  );

  const handlePeekQuest = useCallback(
    (quest: QuestSummary) => {
      if (!rightDrawer) return;
      rightDrawer.openPeek({
        name: quest.title,
        kind: terms.quest,
        subtitle: [quest.status, quest.quest_giver]
          .filter(Boolean)
          .join(" · ") || undefined,
      });
      if (typeof getQuest !== "function") return;
      void Promise.resolve(getQuest(campaignSlug, quest.slug))
        .then((detail) => {
          if (!detail) return;
          const summaryParts = [
            detail.objective,
            detail.stakes_rewards ? `Stakes: ${detail.stakes_rewards}` : "",
          ].filter(Boolean);
          rightDrawer.openPeek({
            name: detail.title,
            kind: terms.quest,
            subtitle: [detail.status, detail.quest_giver]
              .filter(Boolean)
              .join(" · ") || undefined,
            summary: summaryParts.join("\n\n") || undefined,
            dmOnlyNotes: detail.dm_only_notes || undefined,
            stats: [{ label: "Status", value: detail.status }],
          });
        })
        .catch(() => {
          // Keep summary peek open if detail fetch fails
        });
    },
    [campaignSlug, rightDrawer, terms.quest]
  );

  const handlePeekThread = useCallback(
    (thread: PlotThreadSummary) => {
      if (!rightDrawer) return;
      rightDrawer.openPeek({
        name: thread.title,
        kind: terms.plot_thread,
        subtitle: thread.status,
      });
      if (typeof getPlotThread !== "function") return;
      void Promise.resolve(getPlotThread(campaignSlug, thread.slug))
        .then((detail) => {
          if (!detail) return;
          const summaryParts = [
            detail.what_happened,
            detail.active_tensions
              ? `Active Tensions: ${detail.active_tensions}`
              : "",
            detail.what_might_happen
              ? `What Might Happen: ${detail.what_might_happen}`
              : "",
          ].filter(Boolean);
          rightDrawer.openPeek({
            name: detail.title,
            kind: terms.plot_thread,
            subtitle: detail.status,
            summary: summaryParts.join("\n\n") || undefined,
            dmOnlyNotes: detail.dm_only_notes || undefined,
            stats: [{ label: "Status", value: detail.status }],
          });
        })
        .catch(() => {
          // Keep summary peek open if detail fetch fails
        });
    },
    [campaignSlug, rightDrawer, terms.plot_thread]
  );

  const tabs: Array<{ id: DeskTab; label: string }> = [
    { id: "cues", label: "Live Cues & Cast" },
    { id: "brief", label: `${terms.campaign} Brief` },
    { id: "threads", label: terms.plot_threads },
  ];

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    handleRovingTabKeyDown(
      e,
      tabs.map((t) => t.id),
      activeTab,
      setActiveTab,
      tabIdPrefix
    );
  }

  return (
    <section
      aria-label="Live Reference Desk"
      className="flex flex-col overflow-hidden border"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
        borderRadius: "var(--radius-md)",
      }}
    >
      <div
        role="tablist"
        aria-label="Live Reference Desk tabs"
        className="flex flex-wrap items-center gap-1 border-b px-3 py-2 text-xs"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        {tabs.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              {...tabButtonAriaProps(tabIdPrefix, tab.id, selected)}
              onKeyDown={handleTabKeyDown}
              onClick={() => setActiveTab(tab.id)}
              className="px-2.5 py-1 font-medium transition-colors"
              style={{
                borderRadius: "var(--radius-sm)",
                backgroundColor: selected
                  ? "var(--accent-subtle)"
                  : "transparent",
                color: selected
                  ? "var(--text-primary)"
                  : "var(--text-muted)",
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${tabIdPrefix}-panel-${activeTab}`}
        aria-labelledby={`${tabIdPrefix}-tab-${activeTab}`}
        className="space-y-4 p-4 text-xs"
      >
        {loading ? (
          <p style={{ color: "var(--text-muted)" }}>Loading reference desk...</p>
        ) : activeTab === "cues" ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <div
                className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--text-muted)" }}
              >
                <Users className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>{terms.npcs}</span>
              </div>
              {npcs.length === 0 ? (
                <p style={{ color: "var(--text-muted)" }}>
                  No {terms.npcs.toLowerCase()} recorded yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {npcs.map((npc) => (
                    <button
                      key={npc.slug}
                      type="button"
                      onClick={() => handlePeekNpc(npc)}
                      className="flex w-full items-center justify-between gap-2 border p-2.5 text-left transition-colors hover:opacity-90"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-canvas)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className="truncate font-semibold"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {npc.name}
                        </div>
                        <div
                          className="truncate text-[11px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {[npc.role, npc.disposition]
                            .filter(Boolean)
                            .join(" · ") || terms.npc}
                        </div>
                      </div>
                      <Eye
                        className="h-3.5 w-3.5 shrink-0"
                        strokeWidth={1.5}
                        style={{ color: "var(--text-muted)" }}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div
                className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--text-muted)" }}
              >
                <Compass className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>{terms.quests}</span>
              </div>
              {quests.length === 0 ? (
                <p style={{ color: "var(--text-muted)" }}>
                  No {terms.quests.toLowerCase()} recorded yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {quests.map((quest) => (
                    <button
                      key={quest.slug}
                      type="button"
                      onClick={() => handlePeekQuest(quest)}
                      className="flex w-full items-center justify-between gap-2 border p-2.5 text-left transition-colors hover:opacity-90"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-canvas)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className="truncate font-semibold"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {quest.title}
                        </div>
                        <div
                          className="truncate text-[11px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {[quest.status, quest.quest_giver]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </div>
                      <Eye
                        className="h-3.5 w-3.5 shrink-0"
                        strokeWidth={1.5}
                        style={{ color: "var(--text-muted)" }}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : activeTab === "brief" ? (
          <div className="space-y-3">
            <div
              className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              <ScrollText className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{campaign?.name ?? `${terms.campaign} Brief`}</span>
            </div>
            {campaign?.description ? (
              <p
                className="leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                {campaign.description}
              </p>
            ) : null}
            {campaign?.markdown ? (
              <MarkdownProse content={campaign.markdown} />
            ) : !campaign?.description ? (
              <p style={{ color: "var(--text-muted)" }}>
                No {terms.campaign.toLowerCase()} brief recorded yet.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-2">
            <div
              className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              <GitBranch className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{terms.plot_threads}</span>
            </div>
            {threads.length === 0 ? (
              <p style={{ color: "var(--text-muted)" }}>
                No {terms.plot_threads.toLowerCase()} recorded yet.
              </p>
            ) : (
              <div className="space-y-2">
                {threads.map((thread) => (
                  <button
                    key={thread.slug}
                    type="button"
                    onClick={() => handlePeekThread(thread)}
                    className="flex w-full items-center justify-between gap-2 border p-2.5 text-left transition-colors hover:opacity-90"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-canvas)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div
                        className="truncate font-semibold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {thread.title}
                      </div>
                    </div>
                    <span
                      className="shrink-0 font-mono text-[10px] uppercase"
                      style={{ color: "var(--accent-primary)" }}
                    >
                      {thread.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
