import { useEffect } from "react";
import { AdHocPanel } from "./adhoc/AdHocPanel";
import { AdventureRailPanel } from "./AdventureRailPanel";
import { BestiaryPanel } from "./bestiary/BestiaryPanel";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { PageHeader } from "./components/PageHeader";
import { EncounterPanel } from "./encounters/EncounterPanel";
import { AudioDockProvider } from "./audio/AudioDockContext";
import { CampaignEntitiesPanel } from "./CampaignEntitiesPanel";
import { DiceRollerProvider } from "./dice/DiceRollerContext";
import { OllamaModelManager } from "./OllamaModelManager";
import { SettingsPanel } from "./SettingsPanel";
import { SourcebookLibraryPanel } from "./SourcebookLibraryPanel";
import { TerminologyContext } from "./terminology";
import { CampaignOverview } from "./workspace/CampaignOverview";
import { FloatingDock } from "./workspace/FloatingDock";
import { NewCampaignForm } from "./workspace/NewCampaignForm";
import { ProfileSection } from "./workspace/ProfileSection";
import { ProfileSwitchDialog } from "./workspace/ProfileSwitchDialog";
import { RightDrawer } from "./workspace/RightDrawer";
import {
  RightDrawerProvider,
  useRightDrawer,
} from "./workspace/RightDrawerContext";
import { Sidebar } from "./workspace/Sidebar";
import {
  useCampaignWorkspace,
  type WorkspaceSection,
} from "./workspace/useCampaignWorkspace";
import { WelcomeEmpty } from "./workspace/WelcomeEmpty";

function sectionHeading(
  section: WorkspaceSection,
  terms: ReturnType<typeof useCampaignWorkspace>["terms"]
): string {
  switch (section) {
    case "overview":
      return "Overview";
    case "sessions":
      return terms.sessions;
    case "pcs":
      return terms.pcs;
    case "npcs":
      return terms.npcs;
    case "threads":
      return terms.plot_threads;
    case "quests":
      return terms.quests;
    case "rail":
      return terms.adventure_rail;
    case "adhoc":
      return "Ad-Hoc Rolling";
    case "bestiary":
      return terms.bestiary;
    case "encounters":
      return terms.encounters;
    case "profile":
      return "System Profile";
    case "sourcebooks":
      return "Sourcebook Library";
    case "ollama":
      return "Local Models";
    case "settings":
      return "Settings";
  }
}

export function App() {
  const ws = useCampaignWorkspace();
  return (
    <TerminologyContext.Provider value={ws.terms}>
      <AudioDockProvider>
        <DiceRollerProvider>
          <RightDrawerProvider>
            <AppShell ws={ws} />
          </RightDrawerProvider>
        </DiceRollerProvider>
      </AudioDockProvider>
    </TerminologyContext.Provider>
  );
}

function AppShell({ ws }: { ws: ReturnType<typeof useCampaignWorkspace> }) {
  const rightDrawer = useRightDrawer();
  const {
    activeCampaign,
    activeProfile,
    pendingProfile,
    pendingCampaign,
    section,
    sidebarOpen,
    liveMode,
    toggleSidebar,
    toggleLiveMode,
    terms,
  } = ws;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === "\\") {
        e.preventDefault();
        toggleSidebar();
      } else if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "l"
      ) {
        e.preventDefault();
        toggleLiveMode();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar, toggleLiveMode]);

  function renderMain() {
    if (ws.creating) {
      const defaultProfile = activeProfile ?? ws.systemProfiles[0] ?? null;
      return (
        <NewCampaignForm
          onCreate={ws.create}
          onCancel={() => ws.setCreating(false)}
          onError={ws.reportError}
          agents={defaultProfile?.synthesis_agents ?? []}
          profileDefaults={defaultProfile?.default_synthesis_agents}
        />
      );
    }
    if (section === "sourcebooks") {
      return (
        <SourcebookLibraryPanel
          key={`sourcebooks-${activeCampaign?.slug ?? "global"}-${activeCampaign?.system_profile ?? "none"}`}
          profileId={activeCampaign?.system_profile}
          profileName={activeProfile?.name}
          campaignSlug={activeCampaign?.slug}
          campaignName={activeCampaign?.name}
        />
      );
    }
    if (section === "settings") {
      return <SettingsPanel key="settings" />;
    }
    if (section === "ollama") {
      return <OllamaModelManager key="ollama" />;
    }
    if (!activeCampaign) {
      return <WelcomeEmpty onCreate={() => ws.setCreating(true)} />;
    }
    if (section === "overview") {
      return (
        <CampaignOverview
          key={activeCampaign.slug}
          campaign={activeCampaign}
          agents={activeProfile?.synthesis_agents ?? []}
          profileDefaults={activeProfile?.default_synthesis_agents}
          onUpdateCampaign={ws.updateActiveCampaign}
        />
      );
    }
    if (section === "bestiary") {
      return <BestiaryPanel key={activeCampaign.slug} campaignSlug={activeCampaign.slug} />;
    }
    if (section === "encounters") {
      return <EncounterPanel key={activeCampaign.slug} campaignSlug={activeCampaign.slug} />;
    }
    if (section === "rail") {
      return (
        <AdventureRailPanel
          key={activeCampaign.slug}
          campaignSlug={activeCampaign.slug}
          attachedRulebookIds={activeCampaign.rulebook_ids ?? []}
        />
      );
    }
    if (
      section === "sessions" ||
      section === "pcs" ||
      section === "npcs" ||
      section === "threads" ||
      section === "quests"
    ) {
      return (
        <CampaignEntitiesPanel
          campaignSlug={activeCampaign.slug}
          controlledTab={section === "threads" ? "plot-threads" : section}
          statSchema={activeProfile?.stat_schema ?? []}
          initialSelectedSlug={
            section === "sessions" ? ws.initialSessionSlug : null
          }
          synthesisAgents={activeProfile?.synthesis_agents ?? []}
          campaignDefaultAgents={activeCampaign.synthesis_agents}
          profileDefaultAgents={activeProfile?.default_synthesis_agents}
          defaultSynthesisAgents={activeCampaign.synthesis_agents}
        />
      );
    }
    if (section === "adhoc") {
      return (
        <AdHocPanel
          key={activeCampaign.slug}
          campaignSlug={activeCampaign.slug}
          rollTables={activeProfile?.roll_tables ?? []}
          onNavigateToSection={ws.setSection}
        />
      );
    }
    return (
      <ProfileSection
        campaign={activeCampaign}
        activeProfile={activeProfile}
        systemProfiles={ws.systemProfiles}
        onRequestSwitch={ws.requestProfileSwitch}
      />
    );
  }

  return (
    <div
      data-live-mode={liveMode ? "true" : "false"}
      className="flex min-h-screen"
      style={{
        backgroundColor: "var(--bg-canvas)",
        color: "var(--text-primary)",
        fontFamily: "var(--font-body)",
      }}
    >
      {sidebarOpen && <Sidebar ws={ws} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader
          title={
            ws.creating
              ? `New ${terms.campaign}`
              : sectionHeading(section, terms)
          }
          titleAs="div"
          eyebrow={activeCampaign?.name}
          liveMode={liveMode}
          sidebarCollapsed={!sidebarOpen}
          onExpandSidebar={toggleSidebar}
          secondaryActions={
            activeCampaign
              ? [
                  {
                    label: `${terms.dm} Synthesis`,
                    onClick: () => rightDrawer.openSynthesis(),
                  },
                  ...(section !== "sessions"
                    ? [
                        {
                          label: terms.sessions,
                          onClick: () => ws.openSection("sessions"),
                        },
                      ]
                    : []),
                ]
              : []
          }
          primaryAction={
            !ws.creating
              ? activeCampaign
                ? {
                    label: "New Entry",
                    onClick: () => rightDrawer.openCreate(),
                  }
                : {
                    label: `New ${terms.campaign}`,
                    onClick: () => ws.setCreating(true),
                  }
              : undefined
          }
          overflowActions={
            activeCampaign
              ? [
                  {
                    label: `New ${terms.campaign}`,
                    onSelect: () => ws.setCreating(true),
                  },
                  {
                    label: "System Profile",
                    onSelect: () => ws.openSection("profile"),
                  },
                  {
                    label: "Settings",
                    onSelect: () => ws.openSection("settings"),
                  },
                ]
              : []
          }
        />

        <div className="flex min-h-0 min-w-0 flex-1">
          <main className="min-w-0 flex-1 overflow-y-auto">
            <div className="min-w-0 w-full px-4 py-6 sm:px-8 sm:py-8">
              {ws.error && (
                <div
                  role="alert"
                  className="mb-6 border px-4 py-3 text-sm"
                  style={{
                    borderColor: "var(--danger)",
                    backgroundColor: "var(--danger-subtle)",
                    color: "var(--text-primary)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  {ws.error}
                </div>
              )}
              {renderMain()}
            </div>
          </main>

          <RightDrawer campaignSlug={activeCampaign?.slug} />
        </div>
      </div>

      {pendingCampaign && activeCampaign && (
        <ConfirmDialog
          title={`Switch ${terms.campaign}?`}
          message={`Switch from "${activeCampaign.name}" to "${pendingCampaign.name}"? Your active System Profile theme and terminology will update immediately.`}
          confirmLabel="Confirm Switch"
          onConfirm={() => void ws.confirmCampaignSwitch()}
          onCancel={ws.cancelCampaignSwitch}
        />
      )}

      {pendingProfile && activeCampaign && (
        <ProfileSwitchDialog
          campaignName={activeCampaign.name}
          fromName={activeProfile?.name ?? activeCampaign.system_profile}
          toName={pendingProfile.name}
          switching={ws.switchingProfile}
          error={ws.switchProfileError}
          onConfirm={() => void ws.confirmProfileSwitch()}
          onCancel={ws.cancelProfileSwitch}
        />
      )}

      <FloatingDock />
    </div>
  );
}
