import { AdHocPanel } from "./adhoc/AdHocPanel";
import { AdventureRailPanel } from "./AdventureRailPanel";
import { BestiaryPanel } from "./bestiary/BestiaryPanel";
import { EncounterPanel } from "./encounters/EncounterPanel";
import { CampaignEntitiesPanel } from "./CampaignEntitiesPanel";
import { DiceRollerProvider } from "./dice/DiceRollerContext";
import { DiceRollerDrawer } from "./dice/DiceRollerDrawer";
import { OllamaModelManager } from "./OllamaModelManager";
import { SettingsPanel } from "./SettingsPanel";
import { SourcebookLibraryPanel } from "./SourcebookLibraryPanel";
import { TerminologyContext } from "./terminology";
import { CampaignLedger } from "./workspace/CampaignLedger";
import { CampaignOverview } from "./workspace/CampaignOverview";
import { NewCampaignForm } from "./workspace/NewCampaignForm";
import { ProfileSection } from "./workspace/ProfileSection";
import { ProfileSwitchDialog } from "./workspace/ProfileSwitchDialog";
import { Sidebar } from "./workspace/Sidebar";
import { useCampaignWorkspace } from "./workspace/useCampaignWorkspace";
import { WelcomeEmpty } from "./workspace/WelcomeEmpty";

export function App() {
  const ws = useCampaignWorkspace();
  const { activeCampaign, activeProfile, pendingProfile, section } = ws;
  const { terms } = ws;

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
    <TerminologyContext.Provider value={terms}>
      <DiceRollerProvider>
      <div
        className="flex min-h-screen"
        style={{
          backgroundColor: "var(--bg-canvas)",
          color: "var(--text-primary)",
          fontFamily: "var(--font-body)",
        }}
      >
        <Sidebar ws={ws} />

        <main className="min-w-0 flex-1 overflow-y-auto workspace-main">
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

        {activeCampaign && (
          <CampaignLedger
            campaign={activeCampaign}
            activeProfile={activeProfile}
            systemProfiles={ws.systemProfiles}
            npcs={ws.npcs}
            threads={ws.threads}
            onRequestSwitch={ws.requestProfileSwitch}
            onOpenSection={ws.setSection}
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

        <DiceRollerDrawer />
      </div>
      </DiceRollerProvider>
    </TerminologyContext.Provider>
  );
}
