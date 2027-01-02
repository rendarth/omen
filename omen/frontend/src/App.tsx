import { useCallback, useEffect, useMemo, useState } from "react";
import { AdHocPanel } from "./adhoc/AdHocPanel";
import { AdventureRailPanel } from "./AdventureRailPanel";
import { BestiaryFolio } from "./bestiary/BestiaryFolio";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { PageHeader } from "./components/PageHeader";
import { EncounterFolio } from "./encounters/EncounterFolio";
import { AudioDockProvider } from "./audio/AudioDockContext";
import { CampaignEntitiesPanel } from "./CampaignEntitiesPanel";
import { DiceRollerProvider, useDiceRoller } from "./dice/DiceRollerContext";
import { OllamaModelManager } from "./OllamaModelManager";
import { SettingsPanel } from "./SettingsPanel";
import { SourcebookLibraryPanel } from "./SourcebookLibraryPanel";
import { TerminologyContext } from "./terminology";
import { CampaignOverview } from "./workspace/CampaignOverview";
import { CommandPalette } from "./workspace/CommandPalette";
import {
  buildPaletteItems,
  type PaletteItem,
} from "./workspace/commandPaletteItems";
import { FloatingDock } from "./workspace/FloatingDock";
import { KeyboardShortcutsModal } from "./workspace/KeyboardShortcutsModal";
import { NewCampaignForm } from "./workspace/NewCampaignForm";
import { OllamaInstallPrompt } from "./workspace/OllamaInstallPrompt";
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
  const diceRoller = useDiceRoller();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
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

  const paletteItems = useMemo(
    () =>
      buildPaletteItems({
        hasActiveCampaign: Boolean(activeCampaign),
        campaignName: activeCampaign?.name,
        liveMode,
        terms,
        sessions: ws.sessions,
        npcs: ws.npcs,
        pcs: ws.pcs,
        threads: ws.threads,
        quests: ws.quests,
        bestiary: ws.bestiary,
      }),
    [
      activeCampaign,
      liveMode,
      terms,
      ws.sessions,
      ws.npcs,
      ws.pcs,
      ws.threads,
      ws.quests,
      ws.bestiary,
    ]
  );

  const handleSelectPaletteItem = useCallback(
    (item: PaletteItem) => {
      switch (item.action.type) {
        case "toggle-live":
          toggleLiveMode();
          break;
        case "toggle-sidebar":
          toggleSidebar();
          break;
        case "open-synthesis":
          rightDrawer.openSynthesis();
          break;
        case "open-create":
          rightDrawer.openCreate(item.action.kind);
          break;
        case "toggle-dice":
          diceRoller.toggle();
          break;
        case "open-shortcuts":
          setShortcutsOpen(true);
          break;
        case "navigate":
          ws.openSection(
            item.action.section,
            item.action.entitySlug ?? item.action.sessionSlug
          );
          break;
      }
    },
    [toggleLiveMode, toggleSidebar, rightDrawer, diceRoller, ws]
  );

  const handlePaletteRollDice = useCallback(
    async (expression: string) => {
      await diceRoller.roll(expression, {
        label: "Command Palette",
        openDrawer: true,
      });
    },
    [diceRoller]
  );

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey;

      // Layered Esc priority state machine:
      // 1. Command Palette -> 2. Modal/Menu -> 3. Right Drawer -> 4. Blur Inline Prose
      if (e.key === "Escape") {
        if (paletteOpen) {
          e.preventDefault();
          e.stopPropagation();
          setPaletteOpen(false);
          return;
        }
        if (shortcutsOpen) {
          e.preventDefault();
          e.stopPropagation();
          setShortcutsOpen(false);
          return;
        }
        if (pendingCampaign) {
          e.preventDefault();
          e.stopPropagation();
          ws.cancelCampaignSwitch();
          return;
        }
        if (pendingProfile) {
          e.preventDefault();
          e.stopPropagation();
          ws.cancelProfileSwitch();
          return;
        }
        // Defer to any open modal dialog or menu so Esc dismisses only that layer.
        if (
          document.querySelector('[role="dialog"][aria-modal="true"]') ||
          document.querySelector('[role="menu"]')
        ) {
          return;
        }
        if (rightDrawer.isOpen) {
          e.preventDefault();
          e.stopPropagation();
          rightDrawer.close();
          return;
        }
        const active = document.activeElement as HTMLElement | null;
        if (
          active &&
          (active.tagName === "TEXTAREA" ||
            active.tagName === "INPUT" ||
            active.isContentEditable)
        ) {
          e.preventDefault();
          e.stopPropagation();
          active.blur();
        }
        return;
      }

      if (!mod || e.altKey) return;

      const key = e.key.toLowerCase();
      if (!e.shiftKey && key === "k") {
        e.preventDefault();
        setShortcutsOpen(false);
        setPaletteOpen((open) => !open);
      } else if (!e.shiftKey && key === "/") {
        e.preventDefault();
        setPaletteOpen(false);
        setShortcutsOpen((open) => !open);
      } else if (!e.shiftKey && e.key === "\\") {
        e.preventDefault();
        toggleSidebar();
      } else if (e.shiftKey && key === "l") {
        e.preventDefault();
        toggleLiveMode();
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    paletteOpen,
    shortcutsOpen,
    pendingCampaign,
    pendingProfile,
    rightDrawer,
    toggleSidebar,
    toggleLiveMode,
    ws,
  ]);

  function renderMain() {
    if (ws.creating) {
      const defaultProfile = activeProfile ?? ws.systemProfiles[0] ?? null;
      return (
        <NewCampaignForm
          onCreate={ws.create}
          onCreateDraft={ws.createCampaignDraft}
          onCompleteWizard={ws.finishCampaignWizard}
          onCancel={() => ws.setCreating(false)}
          onError={ws.reportError}
          systemProfiles={ws.systemProfiles}
          defaultSystemProfileId={defaultProfile?.id}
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
      return (
        <BestiaryFolio
          key={activeCampaign.slug}
          campaignSlug={activeCampaign.slug}
          initialSelectedSlug={ws.initialEntitySlug}
        />
      );
    }
    if (section === "encounters") {
      return <EncounterFolio key={activeCampaign.slug} campaignSlug={activeCampaign.slug} />;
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
            section === "sessions"
              ? ws.initialSessionSlug
              : ws.initialEntitySlug
          }
          synthesisAgents={activeProfile?.synthesis_agents ?? []}
          campaignDefaultAgents={activeCampaign.synthesis_agents}
          profileDefaultAgents={activeProfile?.default_synthesis_agents}
          defaultSynthesisAgents={activeCampaign.synthesis_agents}
          liveMode={liveMode}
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
      {sidebarOpen && (
        <Sidebar
          ws={ws}
          onOpenPalette={() => {
            setShortcutsOpen(false);
            setPaletteOpen(true);
          }}
          onOpenShortcuts={() => {
            setPaletteOpen(false);
            setShortcutsOpen(true);
          }}
        />
      )}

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
              <OllamaInstallPrompt
                enabled={Boolean(activeCampaign) && !ws.creating && section !== "ollama"}
                onOpenOllama={() => ws.openSection("ollama")}
              />
              {renderMain()}
            </div>
          </main>

          <RightDrawer
            campaignSlug={activeCampaign?.slug}
            campaignName={activeCampaign?.name}
            profileId={activeCampaign?.system_profile}
            profileName={activeProfile?.name}
          />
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

      {paletteOpen && (
        <CommandPalette
          isOpen={paletteOpen}
          items={paletteItems}
          onClose={() => setPaletteOpen(false)}
          onSelectItem={handleSelectPaletteItem}
          onRollDice={handlePaletteRollDice}
        />
      )}

      {shortcutsOpen && (
        <KeyboardShortcutsModal
          isOpen={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
        />
      )}

      <FloatingDock />
    </div>
  );
}
