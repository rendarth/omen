import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";
import * as api from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listCampaigns: vi.fn(),
    getCampaign: vi.fn(),
    listSystemProfiles: vi.fn(),
    listSessions: vi.fn(),
    listNPCs: vi.fn(),
    listPCs: vi.fn(),
    listPlotThreads: vi.fn(),
    listQuests: vi.fn(),
    listBestiary: vi.fn(),
    listTTSProviders: vi.fn(),
    rollDice: vi.fn(),
  };
});

const GENERIC_PROFILE: api.SystemProfile = {
  id: "generic",
  name: "Generic (Default)",
  description: "Default workspace.",
  tone: "Neutral",
  terminology: {
    dm: "Dungeon Master",
    campaign: "Campaign",
    npc: "NPC",
    npcs: "NPCs",
    session: "Session",
    sessions: "Sessions",
    plot_thread: "Plot Thread",
    plot_threads: "Plot Threads",
    rulebooks: "Rulebooks",
  },
  templates: {},
  theme_overrides: {},
  polarity: "dark",
  resolved_theme: {},
};

const CAMPAIGN: api.CampaignDetail = {
  slug: "ashes-of-vaelen",
  name: "Ashes of Vaelen",
  description: "A drowned cathedral campaign.",
  markdown: "# Ashes of Vaelen\n\nA drowned cathedral campaign.",
  system_profile: "generic",
  created_at: "2026-01-01T00:00:00Z",
  rulebook_ids: [],
};

function setupDefaultMocks() {
  vi.mocked(api.listCampaigns).mockResolvedValue([CAMPAIGN]);
  vi.mocked(api.getCampaign).mockResolvedValue(CAMPAIGN);
  vi.mocked(api.listSystemProfiles).mockResolvedValue([GENERIC_PROFILE]);
  vi.mocked(api.listSessions).mockResolvedValue([
    {
      slug: "session-14",
      title: "Session 14: The Sunken Bell",
      session_number: 14,
      visibility: "dm_only",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  ]);
  vi.mocked(api.listNPCs).mockResolvedValue([
    {
      slug: "brother-caldus",
      name: "Brother Caldus",
      role: "Bell-Keeper",
      visibility: "player_safe",
      voice: { provider: "", voice_id: "" },
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  ]);
  vi.mocked(api.listPCs).mockResolvedValue([
    {
      slug: "ser-rowan",
      name: "Ser Rowan",
      active: true,
      level: 5,
      hp_current: 42,
      hp_max: 48,
      statuses: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  ]);
  vi.mocked(api.listPlotThreads).mockResolvedValue([
    {
      slug: "iron-choir",
      title: "The Iron Choir",
      status: "active",
      visibility: "dm_only",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  ]);
  vi.mocked(api.listQuests).mockResolvedValue([
    {
      slug: "bronze-clapper",
      title: "Recover the Bronze Clapper",
      status: "active",
      visibility: "player_safe",
      quest_giver: "",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  ]);
  vi.mocked(api.listBestiary).mockResolvedValue([
    {
      id: "barnacle-choir",
      slug: "barnacle-choir",
      name: "Barnacle Choir",
      role: "Undead Swarm",
      threat_value: 5,
      max_hp: 92,
      hp_dice: "12d8+38",
      defense: 14,
      attacks: [],
      stats: {},
      tags: [],
      notes: "",
      source: "campaign",
      markdown: "",
    },
  ]);
  vi.mocked(api.listTTSProviders).mockResolvedValue([]);
  vi.mocked(api.rollDice).mockResolvedValue({
    expression: "2d6+3",
    terms: [],
    rolls: [
      { sides: 6, value: 4, kept: true, dropped: false, exploded: false, is_crit: false, is_fumble: false },
      { sides: 6, value: 5, kept: true, dropped: false, exploded: false, is_crit: false, is_fumble: false },
    ],
    modifier: 3,
    total: 12,
    appended_to_session: false,
  });
}

describe("Command Palette & Global Keyboard Shortcuts (#135)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.documentElement.removeAttribute("style");
    setupDefaultMocks();
  });

  it("opens the Command Palette via Cmd/Ctrl+K and the sidebar ⌘K pill", async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole("heading", { name: "Ashes of Vaelen" });

    // Open via Ctrl+K
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const dialog = screen.getByRole("dialog", { name: /command palette/i });
    expect(dialog).toBeInTheDocument();

    // Close via Ctrl+K toggle
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog", { name: /command palette/i })).not.toBeInTheDocument();

    // Open via sidebar ⌘K pill
    const pill = screen.getByRole("button", { name: /command palette/i });
    await user.click(pill);
    expect(screen.getByRole("dialog", { name: /command palette/i })).toBeInTheDocument();
  });

  it("opens the Keyboard Shortcuts modal via Cmd/Ctrl+/ and the sidebar ? icon", async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole("heading", { name: "Ashes of Vaelen" });

    // Open via Ctrl+/
    fireEvent.keyDown(window, { key: "/", ctrlKey: true });
    const modal = screen.getByRole("dialog", { name: /keyboard shortcuts/i });
    expect(modal).toBeInTheDocument();
    expect(within(modal).getByText("Command Palette")).toBeInTheDocument();

    // Close via Ctrl+/
    fireEvent.keyDown(window, { key: "/", ctrlKey: true });
    expect(screen.queryByRole("dialog", { name: /keyboard shortcuts/i })).not.toBeInTheDocument();

    // Open via sidebar ? icon
    const helpBtn = screen.getByRole("button", { name: /keyboard shortcuts/i });
    await user.click(helpBtn);
    expect(screen.getByRole("dialog", { name: /keyboard shortcuts/i })).toBeInTheDocument();
  });

  it("filters views, all 6 campaign entity types, and actions, updating the preview pane on arrow navigation", async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole("heading", { name: "Ashes of Vaelen" });

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const dialog = screen.getByRole("dialog", { name: /command palette/i });
    const searchInput = within(dialog).getByRole("combobox", {
      name: /search command palette/i,
    });
    const preview = within(dialog).getByTestId("palette-preview");

    // Initial item preview is Toggle Live Mode
    expect(within(preview).getByText("Toggle Live Mode")).toBeInTheDocument();

    // ArrowDown updates the right-hand preview pane
    await user.keyboard("{ArrowDown}");
    expect(within(preview).getByText("Toggle Sidebar")).toBeInTheDocument();

    // Verify all 6 entity categories are indexed & filterable
    const entityQueries = [
      "Sunken Bell", // Session
      "Brother Caldus", // NPC
      "Ser Rowan", // PC
      "Iron Choir", // Plot Thread
      "Bronze Clapper", // Quest
      "Barnacle Choir", // Bestiary
    ];

    for (const q of entityQueries) {
      await user.clear(searchInput);
      await user.type(searchInput, q);
      expect(
        within(preview).getByRole("heading", { name: new RegExp(q, "i") })
      ).toBeInTheDocument();
    }
  });

  it("rolls and logs an inline dice expression on Enter", async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole("heading", { name: "Ashes of Vaelen" });

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const dialog = screen.getByRole("dialog", { name: /command palette/i });
    const searchInput = within(dialog).getByRole("combobox", {
      name: /search command palette/i,
    });

    await user.type(searchInput, "roll 2d6+3");
    const banner = within(dialog).getByTestId("palette-dice-banner");
    expect(banner).toHaveTextContent("2d6+3");

    await user.keyboard("{Enter}");

    expect(api.rollDice).toHaveBeenCalledWith(
      expect.objectContaining({
        expression: "2d6+3",
        label: "Command Palette",
      })
    );
    // Palette closes after rolling
    expect(screen.queryByRole("dialog", { name: /command palette/i })).not.toBeInTheDocument();
  });

  it("never hijacks native text-editing combos or single-key typing in inline prose editors", async () => {
    render(<App />);
    await screen.findByRole("heading", { name: "Ashes of Vaelen" });

    // Mount a textarea to simulate an inline prose editor
    const textarea = document.createElement("textarea");
    document.body.appendChild(textarea);
    textarea.focus();

    const nativeCombos = ["b", "i", "z", "c", "v", "a"];
    for (const key of nativeCombos) {
      const event = new KeyboardEvent("keydown", {
        key,
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      textarea.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }

    // Single-key typing is never hijacked
    for (const key of ["k", "l", "/", "\\", "?"]) {
      const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
      });
      textarea.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }

    expect(screen.queryByRole("dialog", { name: /command palette/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: /keyboard shortcuts/i })).not.toBeInTheDocument();

    document.body.removeChild(textarea);
  });

  it("dismisses exactly one layer at a time on Esc in the 4-tier priority order", async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("heading", { name: "Ashes of Vaelen" });

    // Create an inline prose textarea and focus it
    const textarea = document.createElement("textarea");
    document.body.appendChild(textarea);
    textarea.focus();
    expect(document.activeElement).toBe(textarea);

    // Open Right Drawer (tier 3)
    const synthBtn = screen.getByRole("button", { name: /synthesis/i });
    await user.click(synthBtn);
    expect(screen.getByRole("complementary", { name: /right drawer/i })).toBeInTheDocument();

    // Open Command Palette (tier 1)
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog", { name: /command palette/i })).toBeInTheDocument();

    // Esc 1 -> closes Command Palette only, Right Drawer stays open
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: /command palette/i })).not.toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: /right drawer/i })).toBeInTheDocument();

    // Open Keyboard Shortcuts modal (tier 2)
    fireEvent.keyDown(window, { key: "/", ctrlKey: true });
    expect(screen.getByRole("dialog", { name: /keyboard shortcuts/i })).toBeInTheDocument();

    // Esc 2 -> closes Keyboard Shortcuts modal only, Right Drawer stays open
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: /keyboard shortcuts/i })).not.toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: /right drawer/i })).toBeInTheDocument();

    // Esc 3 -> closes Right Drawer
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("complementary", { name: /right drawer/i })).not.toBeInTheDocument();

    // Focus textarea again; Esc 4 -> blurs inline prose editor
    textarea.focus();
    expect(document.activeElement).toBe(textarea);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.activeElement).not.toBe(textarea);

    document.body.removeChild(textarea);
  });
});
