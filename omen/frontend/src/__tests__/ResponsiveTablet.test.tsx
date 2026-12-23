import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AudioDockProvider } from "../audio/AudioDockContext";
import { SplitLedgerFolio } from "../components/SplitLedgerFolio";
import { DiceRollerProvider } from "../dice/DiceRollerContext";
import { useViewportTier } from "../hooks/useViewportTier";
import { TerminologyContext, resolveTerms } from "../terminology";
import { FloatingDock } from "../workspace/FloatingDock";
import { RightDrawer } from "../workspace/RightDrawer";
import { RightDrawerProvider, useRightDrawer } from "../workspace/RightDrawerContext";
import { Sidebar } from "../workspace/Sidebar";
import type { CampaignWorkspace } from "../workspace/useCampaignWorkspace";

function mockViewportWidth(initialWidth: number) {
  let currentWidth = initialWidth;
  const listeners = new Map<string, Set<(e: MediaQueryListEvent) => void>>();

  function matchesQuery(query: string, width: number): boolean {
    const minMatch = query.match(/min-width:\s*(\d+)px/);
    const maxMatch = query.match(/max-width:\s*(\d+)px/);
    if (minMatch && width < Number(minMatch[1])) return false;
    if (maxMatch && width > Number(maxMatch[1])) return false;
    return true;
  }

  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => {
      if (!listeners.has(query)) {
        listeners.set(query, new Set());
      }
      return {
        get matches() {
          return matchesQuery(query, currentWidth);
        },
        media: query,
        onchange: null,
        addEventListener: (_event: string, cb: (e: MediaQueryListEvent) => void) => {
          listeners.get(query)?.add(cb);
        },
        removeEventListener: (_event: string, cb: (e: MediaQueryListEvent) => void) => {
          listeners.get(query)?.delete(cb);
        },
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      };
    }),
  });

  return {
    setWidth(nextWidth: number) {
      currentWidth = nextWidth;
      for (const [query, cbs] of listeners.entries()) {
        const event = {
          matches: matchesQuery(query, currentWidth),
          media: query,
        } as MediaQueryListEvent;
        for (const cb of cbs) {
          cb(event);
        }
      }
    },
  };
}

describe("useViewportTier", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("classifies desktop (>=1280px), tablet-1 (1024-1279px), and tablet-2 (768-1023px) and reacts to resize", () => {
    const viewport = mockViewportWidth(1440);
    const { result } = renderHook(() => useViewportTier());
    expect(result.current).toBe("desktop");

    act(() => {
      viewport.setWidth(1024);
    });
    expect(result.current).toBe("tablet-1");

    act(() => {
      viewport.setWidth(768);
    });
    expect(result.current).toBe("tablet-2");

    act(() => {
      viewport.setWidth(1280);
    });
    expect(result.current).toBe("desktop");
  });
});

function makeWorkspaceStub(): CampaignWorkspace {
  const terms = resolveTerms(null);
  return {
    campaigns: [
      {
        slug: "curse",
        name: "Curse of Strahd",
        system_profile: "dnd5e",
        description: "",
        rulebook_ids: [],
        synthesis_agents: [],
      },
    ],
    activeCampaign: {
      slug: "curse",
      name: "Curse of Strahd",
      system_profile: "dnd5e",
      description: "",
      rulebook_ids: [],
      synthesis_agents: [],
    },
    systemProfiles: [],
    activeProfile: null,
    pendingProfile: null,
    pendingCampaign: null,
    switchingProfile: false,
    switchProfileError: null,
    loadingList: false,
    creating: false,
    setCreating: vi.fn(),
    section: "overview",
    setSection: vi.fn(),
    openSection: vi.fn(),
    initialSessionSlug: null,
    sidebarOpen: true,
    toggleSidebar: vi.fn(),
    liveMode: false,
    toggleLiveMode: vi.fn(),
    sessions: [],
    npcs: [],
    pcs: [],
    threads: [],
    quests: [],
    bestiary: [],
    error: null,
    reportError: vi.fn(),
    create: vi.fn(),
    updateActiveCampaign: vi.fn(),
    requestCampaignSwitch: vi.fn(),
    confirmCampaignSwitch: vi.fn(),
    cancelCampaignSwitch: vi.fn(),
    requestProfileSwitch: vi.fn(),
    confirmProfileSwitch: vi.fn(),
    cancelProfileSwitch: vi.fn(),
    terms,
  } as unknown as CampaignWorkspace;
}

describe("Tablet Tier 1 (1024-1279px): Sidebar rail & RightDrawer overlay", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders expanded sidebar at desktop (>=1280px) and icon-only rail at 1024px", () => {
    mockViewportWidth(1440);
    const ws = makeWorkspaceStub();
    const { rerender } = render(
      <TerminologyContext.Provider value={ws.terms}>
        <Sidebar ws={ws} />
      </TerminologyContext.Provider>
    );
    expect(screen.getByTestId("workspace-sidebar")).toHaveAttribute(
      "data-sidebar-mode",
      "expanded"
    );

    mockViewportWidth(1024);
    rerender(
      <TerminologyContext.Provider value={ws.terms}>
        <Sidebar key="tablet" ws={ws} />
      </TerminologyContext.Provider>
    );
    const rail = screen.getByTestId("workspace-sidebar");
    expect(rail).toHaveAttribute("data-sidebar-mode", "rail");
    expect(screen.getByRole("button", { name: "Overview" })).toBeInTheDocument();
  });

  it("renders RightDrawer docked at desktop (>=1280px) and as an overlay with backdrop at 1024px", () => {
    function DrawerHarness() {
      const drawer = useRightDrawer();
      return (
        <>
          <button type="button" onClick={() => drawer.openCreate()}>
            Open Drawer
          </button>
          <RightDrawer campaignSlug="curse" campaignName="Curse of Strahd" />
        </>
      );
    }

    mockViewportWidth(1440);
    const { unmount } = render(
      <RightDrawerProvider>
        <DrawerHarness />
      </RightDrawerProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Open Drawer" }));
    expect(screen.getByLabelText("Right Drawer")).toHaveAttribute(
      "data-drawer-mode",
      "docked"
    );
    expect(screen.queryByTestId("right-drawer-backdrop")).not.toBeInTheDocument();
    unmount();

    mockViewportWidth(1024);
    render(
      <RightDrawerProvider>
        <DrawerHarness />
      </RightDrawerProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Open Drawer" }));
    expect(screen.getByLabelText("Right Drawer")).toHaveAttribute(
      "data-drawer-mode",
      "overlay"
    );
    const backdrop = screen.getByTestId("right-drawer-backdrop");
    expect(backdrop).toBeInTheDocument();
    fireEvent.click(backdrop);
    expect(screen.queryByLabelText("Right Drawer")).not.toBeInTheDocument();
  });
});

describe("Tablet Tier 2 (768-1023px): Single-pane Folio & compact FloatingDock pill", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("switches SplitLedgerFolio from side-by-side split at 1280px to single-pane navigation at 768px", () => {
    const items = [
      { id: "strahd", name: "Strahd von Zarovich" },
      { id: "ireena", name: "Ireena Kolyana" },
    ];

    mockViewportWidth(1280);
    const { unmount } = render(
      <SplitLedgerFolio
        title="NPCs"
        items={items}
        selectedId="strahd"
        onSelect={vi.fn()}
        getItemKey={(i) => i.id}
        getItemTitle={(i) => i.name}
        renderFolio={(item) => <div>Folio: {item?.name}</div>}
      />
    );
    expect(screen.getByTestId("split-ledger-folio")).toHaveAttribute(
      "data-layout-mode",
      "split"
    );
    expect(screen.getByLabelText("NPCs index")).toBeInTheDocument();
    expect(screen.getByLabelText("NPCs folio")).toBeInTheDocument();
    unmount();

    mockViewportWidth(768);
    const onSelect = vi.fn();
    render(
      <SplitLedgerFolio
        title="NPCs"
        items={items}
        selectedId="strahd"
        onSelect={onSelect}
        getItemKey={(i) => i.id}
        getItemTitle={(i) => i.name}
        renderFolio={(item) => <div>Folio: {item?.name}</div>}
      />
    );
    expect(screen.getByTestId("split-ledger-folio")).toHaveAttribute(
      "data-layout-mode",
      "single-pane"
    );
    // Starts on index pane in single-pane mode
    expect(screen.getByLabelText("NPCs index")).toBeInTheDocument();
    expect(screen.queryByLabelText("NPCs folio")).not.toBeInTheDocument();

    // Selecting an item opens the folio pane with a Back button
    fireEvent.click(screen.getByRole("button", { name: "Ireena Kolyana" }));
    expect(onSelect).toHaveBeenCalledWith("ireena");
    expect(screen.getByLabelText("NPCs folio")).toBeInTheDocument();
    expect(screen.queryByLabelText("NPCs index")).not.toBeInTheDocument();

    // Clicking Back returns to the index pane
    fireEvent.click(screen.getByRole("button", { name: /Back to NPCs/i }));
    expect(screen.getByLabelText("NPCs index")).toBeInTheDocument();
    expect(screen.queryByLabelText("NPCs folio")).not.toBeInTheDocument();
  });

  it("renders FloatingDock as full bar at 1280px and compact pill at 768px", () => {
    mockViewportWidth(1280);
    const { unmount } = render(
      <AudioDockProvider>
        <DiceRollerProvider>
          <FloatingDock />
        </DiceRollerProvider>
      </AudioDockProvider>
    );
    expect(screen.getByRole("region", { name: "Tabletop Dock" })).toHaveAttribute(
      "data-dock-mode",
      "full"
    );
    expect(screen.getByText("Audio Idle")).toBeInTheDocument();
    unmount();

    mockViewportWidth(768);
    render(
      <AudioDockProvider>
        <DiceRollerProvider>
          <FloatingDock />
        </DiceRollerProvider>
      </AudioDockProvider>
    );
    expect(screen.getByRole("region", { name: "Tabletop Dock" })).toHaveAttribute(
      "data-dock-mode",
      "compact"
    );
    expect(screen.queryByText("Audio Idle")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Open Dice Roller" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Audio Controls" })
    ).toBeInTheDocument();
  });
});
