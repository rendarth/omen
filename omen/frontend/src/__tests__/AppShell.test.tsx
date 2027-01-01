import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";
import * as api from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listCampaigns: vi.fn(),
    getCampaign: vi.fn(),
    createCampaign: vi.fn(),
    listSystemProfiles: vi.fn(),
    switchCampaignSystemProfile: vi.fn(),
    listSessions: vi.fn(),
    getSession: vi.fn(),
    listNPCs: vi.fn(),
    getNPC: vi.fn(),
    listPlotThreads: vi.fn(),
    getPlotThread: vi.fn(),
    listTTSProviders: vi.fn(),
  };
});

const GENERIC_PROFILE: api.SystemProfile = {
  id: "generic",
  name: "Generic (Default)",
  description: "Ruleset-agnostic dark-mode-first workspace.",
  tone: "Neutral, adaptable, and grounded.",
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
  resolved_theme: {
    "--bg-canvas": "#111110",
    "--bg-surface": "#181816",
    "--bg-elevated": "#21201d",
    "--border-subtle": "#2b2925",
    "--border-strong": "#3f3c36",
    "--text-primary": "#ece7dc",
    "--text-secondary": "#b0a99c",
    "--text-muted": "#7a7469",
    "--accent-primary": "#c98a3a",
    "--accent-hover": "#dca052",
    "--accent-subtle": "rgba(201, 138, 58, 0.12)",
    "--danger": "#c45c5c",
    "--spoiler-dm-bg": "rgba(196, 92, 92, 0.08)",
    "--spoiler-dm-border": "#b85454",
    "--spoiler-npc-bg": "rgba(116, 158, 132, 0.08)",
    "--spoiler-npc-border": "#6b947b",
    "--radius-sm": "3px",
    "--radius-md": "4px",
    "--font-display": '"Newsreader", Georgia, serif',
    "--font-body": '"Instrument Sans", system-ui, sans-serif',
    "--font-mono": '"JetBrains Mono", ui-monospace, monospace',
  },
};

const MORK_BORG_PROFILE: api.SystemProfile = {
  id: "mork-borg",
  name: "Mörk Borg",
  description: "Doom-metal OSR apocalypse in pitch black and acid yellow.",
  tone: "Bleak, doomed, grotesque.",
  terminology: {
    dm: "Game Master",
    campaign: "Doomed World",
    npc: "Wretch",
    npcs: "Wretches",
    session: "Doom",
    sessions: "Miseries",
    plot_thread: "Misery",
    plot_threads: "Omens & Doom",
    rulebooks: "Scrolls",
  },
  templates: {},
  polarity: "dark",
  theme_overrides: {
    "--bg-canvas": "#070707",
    "--accent-primary": "#ffe800",
    "--radius-sm": "0px",
    "--radius-md": "0px",
  },
  resolved_theme: {
    ...GENERIC_PROFILE.resolved_theme,
    "--bg-canvas": "#070707",
    "--accent-primary": "#ffe800",
    "--radius-sm": "0px",
    "--radius-md": "0px",
    "--font-display": '"Syne", sans-serif',
  },
};

const CAMPAIGN_ASHEN: api.CampaignDetail = {
  slug: "ashen-vale",
  name: "Ashen Vale",
  description: "A borderland campaign of ruined keeps.",
  system_profile: "generic",
  created_at: "2026-01-01T00:00:00Z",
  markdown: [
    "---",
    "name: Ashen Vale",
    "system_profile: generic",
    "---",
    "# Ashen Vale",
    "",
    "A quiet valley beneath a shattered watchtower.",
    "",
    "<!-- dm-only -->",
    "The baron is secretly an undead revenant.",
    "<!-- /dm-only -->",
    "",
    "<!-- npc:mira-ashford -->",
    "Mira remembers the hidden cellar key.",
    "<!-- /npc:mira-ashford -->",
  ].join("\n"),
};

const CAMPAIGN_DYING_LANDS: api.CampaignDetail = {
  slug: "dying-lands",
  name: "The Dying Lands",
  description: "Seven miseries before the end.",
  system_profile: "mork-borg",
  created_at: "2026-01-02T00:00:00Z",
  markdown: "# The Dying Lands\n\nAsh falls over Galgenbeck.",
};

function campaignSummary(c: api.CampaignDetail): api.CampaignSummary {
  return {
    slug: c.slug,
    name: c.name,
    description: c.description,
    system_profile: c.system_profile,
    created_at: c.created_at,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  document.documentElement.removeAttribute("style");

  vi.mocked(api.listSystemProfiles).mockResolvedValue([
    GENERIC_PROFILE,
    MORK_BORG_PROFILE,
  ]);
  vi.mocked(api.listCampaigns).mockResolvedValue([
    campaignSummary(CAMPAIGN_ASHEN),
    campaignSummary(CAMPAIGN_DYING_LANDS),
  ]);
  vi.mocked(api.getCampaign).mockImplementation(async (slug) =>
    slug === "dying-lands" ? CAMPAIGN_DYING_LANDS : CAMPAIGN_ASHEN
  );
  vi.mocked(api.listSessions).mockResolvedValue([
    {
      slug: "session-1",
      title: "The Sunken Chapel",
      session_number: 1,
      visibility: "public",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  ]);
  vi.mocked(api.listNPCs).mockResolvedValue([
    {
      slug: "mira-ashford",
      name: "Mira Ashford",
      role: "Archivist",
      visibility: "public",
      voice: { provider: "local", voice_id: "default" },
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  ]);
  vi.mocked(api.listPlotThreads).mockResolvedValue([
    {
      slug: "hollow-crown",
      title: "The Hollow Crown",
      status: "active",
      visibility: "public",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  ]);
  vi.mocked(api.getSession).mockResolvedValue({
    slug: "session-1",
    title: "The Sunken Chapel",
    session_number: 1,
    visibility: "public",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    prep: "The bell tower rings beneath the black marsh.",
    play_log: "",
    recap: "",
    dm_only_notes: "The cultists are already inside the crypt.",
    markdown: [
      "---",
      "title: The Sunken Chapel",
      "session_number: 1",
      "---",
      "The bell tower rings beneath the black marsh.",
      "",
      "<!-- dm-only -->",
      "The cultists are already inside the crypt.",
      "<!-- /dm-only -->",
    ].join("\n"),
  });
  vi.mocked(api.getNPC).mockResolvedValue({
    slug: "mira-ashford",
    name: "Mira Ashford",
    role: "Archivist",
    visibility: "public",
    voice: { provider: "local", voice_id: "default" },
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    relationships: [],
    public_knowledge: "Keeps the sealed ledgers of the old keep.",
    dm_only_notes: "Mira copied the cipher key before the fire.",
    markdown: [
      "---",
      "name: Mira Ashford",
      "role: Archivist",
      "---",
      "Keeps the sealed ledgers of the old keep.",
      "",
      "<!-- dm-only -->",
      "Mira copied the cipher key before the fire.",
      "<!-- /dm-only -->",
    ].join("\n"),
  });
  vi.mocked(api.getPlotThread).mockResolvedValue({
    slug: "hollow-crown",
    title: "The Hollow Crown",
    status: "active",
    visibility: "public",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    what_happened: "Three iron fragments must be reunited.",
    active_tensions: "",
    what_might_happen: "",
    dm_only_notes: "The third fragment lies under the throne.",
    markdown: [
      "---",
      "title: The Hollow Crown",
      "status: active",
      "---",
      "Three iron fragments must be reunited.",
      "",
      "<!-- dm-only -->",
      "The third fragment lies under the throne.",
      "<!-- /dm-only -->",
    ].join("\n"),
  });
  vi.mocked(api.listTTSProviders).mockResolvedValue([]);
});

describe("Rendered App Shell Seam", () => {
  it("renders two-column Editorial Ledger shell with workflow-grouped sidebar nav, paired profile header, and no legacy right rail", async () => {
    const user = userEvent.setup();
    render(<App />);

    // Auto-selects first campaign and displays its overview
    const switcherButton = await screen.findByRole("button", {
      name: /switch campaign/i,
    });
    expect(switcherButton).toHaveTextContent("Ashen Vale");

    // Paired System Profile selector in the sidebar header
    const headerProfileSelect = screen.getByRole("combobox", {
      name: /active profile/i,
    });
    expect(headerProfileSelect).toHaveValue("generic");

    // Workflow-grouped left sidebar navigation with quiet counts
    const nav = screen.getByRole("navigation", { name: /campaign sections/i });
    expect(within(nav).getByText(/^play$/i)).toBeInTheDocument();
    expect(within(nav).getByText(/^world$/i)).toBeInTheDocument();
    expect(within(nav).getByText(/^reference$/i)).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /overview/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /sessions/i })).toHaveTextContent("1");
    expect(within(nav).getByRole("button", { name: /npcs/i })).toHaveTextContent("1");
    expect(within(nav).getByRole("button", { name: /plot threads/i })).toHaveTextContent("1");
    expect(
      within(nav).getByRole("button", { name: /^system profile$/i })
    ).toBeInTheDocument();

    // Legacy right-hand CampaignLedger aside is removed (two-column shell)
    expect(
      screen.queryByRole("complementary", { name: /campaign ledger/i })
    ).not.toBeInTheDocument();

    // Switch campaign via sidebar switcher popover -> prompts for confirmation
    await user.click(switcherButton);
    const dyingLandsOption = await screen.findByRole("menuitem", {
      name: /the dying lands/i,
    });
    await user.click(dyingLandsOption);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/switch campaign\?/i)).toBeInTheDocument();

    // Confirm switch -> updates theme tokens, typography, and terminology
    await user.click(
      within(dialog).getByRole("button", { name: /confirm switch/i })
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "The Dying Lands" })
    ).toBeInTheDocument();
    expect(document.documentElement.style.getPropertyValue("--radius-md")).toBe("0px");
    expect(document.documentElement.style.getPropertyValue("--font-display")).toBe('"Syne", sans-serif');
    expect(within(nav).getByRole("button", { name: /wretches/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /omens & doom/i })).toBeInTheDocument();
  });

  it("collapses and expands the left sidebar via toggle button and Cmd/Ctrl+\\", async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "Ashen Vale" });

    expect(
      screen.getByRole("navigation", { name: /campaign sections/i })
    ).toBeInTheDocument();

    // Collapse via button
    await user.click(screen.getByRole("button", { name: /collapse sidebar/i }));
    expect(
      screen.queryByRole("navigation", { name: /campaign sections/i })
    ).not.toBeInTheDocument();

    // Expand via button in header
    await user.click(screen.getByRole("button", { name: /expand sidebar/i }));
    expect(
      screen.getByRole("navigation", { name: /campaign sections/i })
    ).toBeInTheDocument();

    // Collapse via Ctrl+\
    await user.keyboard("{Control>}\\{/Control}");
    expect(
      screen.queryByRole("navigation", { name: /campaign sections/i })
    ).not.toBeInTheDocument();

    // Expand via Meta+\
    await user.keyboard("{Meta>}\\{/Meta}");
    expect(
      screen.getByRole("navigation", { name: /campaign sections/i })
    ).toBeInTheDocument();
  });

  it("toggles Live Mode via sidebar button and Cmd/Ctrl+Shift+L, folding World & Reference", async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "Ashen Vale" });

    const liveToggle = screen.getByRole("button", { name: /live mode/i });
    expect(liveToggle).toHaveAttribute("aria-pressed", "false");

    // Toggle ON via button
    await user.click(liveToggle);
    expect(liveToggle).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: /world & reference/i })
    ).toBeInTheDocument();

    // Toggle OFF via Ctrl+Shift+L
    await user.keyboard("{Control>}{Shift>}L{/Shift}{/Control}");
    expect(liveToggle).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.queryByRole("button", { name: /world & reference/i })
    ).not.toBeInTheDocument();
  });

  it("switches System Profile from the paired sidebar header with confirmation", async () => {
    const user = userEvent.setup();
    vi.mocked(api.switchCampaignSystemProfile).mockResolvedValue({
      ...CAMPAIGN_ASHEN,
      system_profile: "mork-borg",
    });

    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "Ashen Vale" });

    const headerProfileSelect = screen.getByRole("combobox", {
      name: /active profile/i,
    });
    await user.selectOptions(headerProfileSelect, "mork-borg");

    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /confirm switch/i })
    );

    expect(api.switchCampaignSystemProfile).toHaveBeenCalledWith(
      "ashen-vale",
      "mork-borg",
      true
    );
    expect(document.documentElement.style.getPropertyValue("--accent-primary")).toBe(
      "#ffe800"
    );
  });

  it("renders styled editorial prose by default with Spoiler Gate indicators and toggles raw Markdown source", async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole("heading", { level: 1, name: "Ashen Vale" });

    // Prose mode by default: frontmatter hidden, prose & distinct Spoiler Gate blocks visible
    expect(screen.queryByText(/system_profile: generic/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 2, name: "Ashen Vale" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/A quiet valley beneath a shattered watchtower/i)
    ).toBeInTheDocument();

    const dmBlock = screen.getByRole("complementary", {
      name: /dm only spoiler gate/i,
    });
    expect(within(dmBlock).getByText("DM Only")).toBeInTheDocument();
    expect(
      within(dmBlock).getByText(/baron is secretly an undead revenant/i)
    ).toBeInTheDocument();

    const npcBlock = screen.getByRole("complementary", {
      name: /spoiler gate, visible to mira-ashford/i,
    });
    expect(within(npcBlock).getByText("npc:mira-ashford")).toBeInTheDocument();
    expect(
      within(npcBlock).getByText(/Mira remembers the hidden cellar key/i)
    ).toBeInTheDocument();

    // Toggle to Source mode -> raw Markdown including YAML frontmatter is shown
    await user.click(screen.getByRole("button", { name: /^source$/i }));
    expect(screen.getByText(/system_profile: generic/i)).toBeInTheDocument();

    // Toggle back to Prose
    await user.click(screen.getByRole("button", { name: /^prose$/i }));
    expect(screen.queryByText(/system_profile: generic/i)).not.toBeInTheDocument();
  });

  it("requires confirmation dialog to switch System Profile and updates theme tokens and terminology", async () => {
    const user = userEvent.setup();
    vi.mocked(api.switchCampaignSystemProfile).mockResolvedValue({
      ...CAMPAIGN_ASHEN,
      system_profile: "mork-borg",
    });

    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "Ashen Vale" });

    const nav = screen.getByRole("navigation", { name: /campaign sections/i });
    await user.click(
      within(nav).getByRole("button", { name: /^system profile$/i })
    );

    const select = await screen.findByRole("combobox", {
      name: /system profile/i,
    });
    await user.selectOptions(select, "mork-borg");

    // Confirmation dialog opens
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/switch system profile\?/i)).toBeInTheDocument();

    // Escape cancels without calling API
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.switchCampaignSystemProfile).not.toHaveBeenCalled();

    // Select again and confirm
    await user.selectOptions(select, "mork-borg");
    const confirmDialog = await screen.findByRole("dialog");
    await user.click(
      within(confirmDialog).getByRole("button", { name: /confirm switch/i })
    );

    expect(api.switchCampaignSystemProfile).toHaveBeenCalledWith(
      "ashen-vale",
      "mork-borg",
      true
    );
    expect(document.documentElement.style.getPropertyValue("--radius-md")).toBe(
      "0px"
    );
    expect(within(nav).getByRole("button", { name: /wretches/i })).toBeInTheDocument();
  });

  it("closes the campaign switcher popover on Escape and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    render(<App />);

    const switcherButton = await screen.findByRole("button", {
      name: /switch campaign/i,
    });
    await user.click(switcherButton);
    expect(screen.getByRole("menu", { name: /campaign switcher/i })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(switcherButton).toHaveFocus();
  });

  it("falls back to canonical GLOSSARY.md terminology when System Profile keys are missing or empty", async () => {
    const partialProfile: api.SystemProfile = {
      ...GENERIC_PROFILE,
      id: "partial-custom",
      name: "Partial Custom",
      terminology: {
        npcs: "Dramatis Personae",
        sessions: "   ",
        // plot_threads, campaign, rulebooks intentionally omitted
      },
    };
    const partialCampaign: api.CampaignDetail = {
      ...CAMPAIGN_ASHEN,
      slug: "partial-vale",
      name: "Partial Vale",
      system_profile: "partial-custom",
    };

    vi.mocked(api.listSystemProfiles).mockResolvedValue([partialProfile]);
    vi.mocked(api.listCampaigns).mockResolvedValue([campaignSummary(partialCampaign)]);
    vi.mocked(api.getCampaign).mockResolvedValue(partialCampaign);
    vi.mocked(api.listPlotThreads).mockResolvedValue([]);

    render(<App />);

    await screen.findByRole("heading", { level: 1, name: "Partial Vale" });

    const nav = screen.getByRole("navigation", { name: /campaign sections/i });
    // Custom non-empty term is used
    expect(
      within(nav).getByRole("button", { name: /dramatis personae/i })
    ).toBeInTheDocument();
    // Empty/whitespace and omitted keys fall back to canonical GLOSSARY.md terms
    expect(
      within(nav).getByRole("button", { name: /sessions/i })
    ).toBeInTheDocument();
    expect(
      within(nav).getByRole("button", { name: /plot threads/i })
    ).toBeInTheDocument();
    expect(
      within(nav).getByRole("button", { name: /^system profile$/i })
    ).toBeInTheDocument();
  });

  it("falls back to the active profile's Campaign term when opening a campaign fails", async () => {
    const user = userEvent.setup();
    // Start on the Mörk Borg campaign so the active profile's terminology applies
    vi.mocked(api.listCampaigns).mockResolvedValue([
      campaignSummary(CAMPAIGN_DYING_LANDS),
      campaignSummary(CAMPAIGN_ASHEN),
    ]);
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "The Dying Lands" });

    vi.mocked(api.getCampaign).mockImplementation(async (slug) => {
      if (slug === "ashen-vale") throw "the tower has fallen";
      return CAMPAIGN_DYING_LANDS;
    });

    await user.click(
      screen.getByRole("button", { name: /switch doomed world/i })
    );
    await user.click(
      await screen.findByRole("menuitem", { name: /ashen vale/i })
    );
    const confirmDialog = await screen.findByRole("dialog");
    await user.click(
      within(confirmDialog).getByRole("button", { name: /confirm switch/i })
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to open Doomed World"
    );
  });

  it("shows System Profile switch errors inside the confirmation dialog", async () => {
    const user = userEvent.setup();
    vi.mocked(api.switchCampaignSystemProfile).mockRejectedValue(
      new Error("Backend rejected profile switch")
    );

    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "Ashen Vale" });

    await user.click(
      screen.getByRole("button", { name: /^system profile$/i })
    );
    const select = await screen.findByRole("combobox", {
      name: /system profile/i,
    });
    await user.selectOptions(select, "mork-borg");

    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /confirm switch/i })
    );

    expect(
      await within(dialog).findByRole("alert")
    ).toHaveTextContent("Backend rejected profile switch");
  });

  it("switches entity sections via sidebar without rendering redundant in-panel tabs", async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "Ashen Vale" });

    const nav = screen.getByRole("navigation", { name: /campaign sections/i });
    await user.click(within(nav).getByRole("button", { name: /sessions/i }));

    const main = screen.getByRole("main");
    expect(
      await within(main).findByRole("heading", { level: 2, name: "Sessions" })
    ).toBeInTheDocument();
    expect(
      within(main).queryByRole("button", { name: /^npcs$/i })
    ).not.toBeInTheDocument();
    expect(
      within(main).queryByRole("button", { name: /^plot threads$/i })
    ).not.toBeInTheDocument();
  });

  it("navigates across all sidebar sections and swaps main panel content", async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "Ashen Vale" });

    const nav = screen.getByRole("navigation", { name: /campaign sections/i });
    const main = screen.getByRole("main");

    // Sessions
    await user.click(within(nav).getByRole("button", { name: /sessions/i }));
    expect(
      await within(main).findByRole("heading", { level: 2, name: "Sessions" })
    ).toBeInTheDocument();
    expect(
      await within(main).findByRole("heading", { level: 3, name: "The Sunken Chapel" })
    ).toBeInTheDocument();

    // NPCs
    await user.click(within(nav).getByRole("button", { name: /npcs/i }));
    expect(
      await within(main).findByRole("heading", { level: 2, name: "NPCs" })
    ).toBeInTheDocument();
    expect(
      await within(main).findByRole("heading", { level: 3, name: "Mira Ashford" })
    ).toBeInTheDocument();

    // Plot Threads
    await user.click(within(nav).getByRole("button", { name: /plot threads/i }));
    expect(
      await within(main).findByRole("heading", { level: 2, name: "Plot Threads" })
    ).toBeInTheDocument();
    expect(
      await within(main).findByRole("heading", { level: 3, name: "The Hollow Crown" })
    ).toBeInTheDocument();

    // System Profile (separate from Sourcebook Library)
    await user.click(
      within(nav).getByRole("button", { name: /^system profile$/i })
    );
    expect(
      await within(main).findByRole("combobox", { name: /system profile/i })
    ).toBeInTheDocument();
    expect(
      within(main).queryByRole("heading", { name: /sourcebook library/i })
    ).not.toBeInTheDocument();

    // Back to Overview
    await user.click(within(nav).getByRole("button", { name: /overview/i }));
    expect(
      await within(main).findByText(/A quiet valley beneath a shattered watchtower/i)
    ).toBeInTheDocument();
  });

  it("toggles Prose and Source modes on Session, NPC, and Plot Thread entity notes", async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "Ashen Vale" });

    const nav = screen.getByRole("navigation", { name: /campaign sections/i });
    const main = screen.getByRole("main");

    const cases = [
      {
        navName: /sessions/i,
        itemName: "The Sunken Chapel",
        proseText: /bell tower rings beneath the black marsh/i,
        spoilerText: /cultists are already inside the crypt/i,
        frontmatterText: /session_number: 1/i,
      },
      {
        navName: /npcs/i,
        itemName: "Mira Ashford",
        proseText: /Keeps the sealed ledgers of the old keep/i,
        spoilerText: /Mira copied the cipher key before the fire/i,
        frontmatterText: /role: Archivist/i,
      },
      {
        navName: /plot threads/i,
        itemName: "The Hollow Crown",
        proseText: /Three iron fragments must be reunited/i,
        spoilerText: /third fragment lies under the throne/i,
        frontmatterText: /status: active/i,
      },
    ];

    for (const c of cases) {
      await user.click(within(nav).getByRole("button", { name: c.navName }));
      expect(
        await within(main).findByRole("heading", { level: 3, name: c.itemName })
      ).toBeInTheDocument();

      // Prose mode by default: styled prose & Spoiler Gate visible, frontmatter hidden
      expect(await within(main).findByText(c.proseText)).toBeInTheDocument();
      expect(within(main).getByText(c.spoilerText)).toBeInTheDocument();
      expect(within(main).queryByText(c.frontmatterText)).not.toBeInTheDocument();

      // Toggle to Source -> raw Markdown including YAML frontmatter is shown
      await user.click(within(main).getByRole("button", { name: /^source$/i }));
      expect(within(main).getByText(c.frontmatterText)).toBeInTheDocument();

      // Toggle back to Prose -> frontmatter hidden again
      await user.click(within(main).getByRole("button", { name: /^prose$/i }));
      expect(within(main).queryByText(c.frontmatterText)).not.toBeInTheDocument();
      expect(within(main).getByText(c.proseText)).toBeInTheDocument();
    }
  });

  it("renders the main workspace in a fluid full-width layout without narrow centering", async () => {
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "Ashen Vale" });

    const main = screen.getByRole("main");
    const container = main.firstElementChild;
    expect(container).not.toBeNull();
    expect(container).toHaveClass("w-full");
    expect(container).not.toHaveClass("max-w-3xl");
    expect(container).not.toHaveClass("mx-auto");
  });

  it("keeps Local Models in the main sidebar nav and anchors Settings at the bottom", async () => {
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "Ashen Vale" });

    const mainNav = screen.getByRole("navigation", { name: /campaign sections/i });
    const settingsNav = screen.getByRole("navigation", { name: /^settings$/i });
    const localModelsBtn = screen.getByRole("button", { name: /^local models$/i });
    const settingsBtn = screen.getByRole("button", { name: /^settings$/i });

    expect(mainNav).toContainElement(localModelsBtn);
    expect(settingsNav).toContainElement(settingsBtn);
    expect(settingsNav).not.toContainElement(localModelsBtn);
  });

  it("opens the global Sourcebook Library from the sidebar even with no campaigns", async () => {
    vi.mocked(api.listCampaigns).mockResolvedValue([]);
    vi.spyOn(api, "listSourcebooks").mockResolvedValue([]);
    const user = userEvent.setup();
    render(<App />);

    const libraryBtn = await screen.findByRole("button", {
      name: /^sourcebook library$/i,
    });
    await user.click(libraryBtn);

    expect(
      await screen.findByRole("heading", { name: /sourcebook library/i })
    ).toBeInTheDocument();
  });
});
