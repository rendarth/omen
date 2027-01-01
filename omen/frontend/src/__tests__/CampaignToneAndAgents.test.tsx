import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listCampaigns: vi.fn(),
    getCampaign: vi.fn(),
    createCampaign: vi.fn(),
    updateCampaign: vi.fn(),
    listSystemProfiles: vi.fn(),
    listSessions: vi.fn(),
    getSession: vi.fn(),
    createSession: vi.fn(),
    updateSession: vi.fn(),
    listNPCs: vi.fn(),
    listPlotThreads: vi.fn(),
    listQuests: vi.fn(),
    listTTSProviders: vi.fn(),
  };
});

import {
  createCampaign,
  createSession,
  getCampaign,
  getSession,
  listCampaigns,
  listNPCs,
  listPlotThreads,
  listQuests,
  listSessions,
  listSystemProfiles,
  listTTSProviders,
  updateCampaign,
  type CampaignDetail,
  type SessionDetail,
  type SystemProfile,
} from "../api";
import { CampaignEntitiesPanel } from "../CampaignEntitiesPanel";

const PROFILE: SystemProfile = {
  id: "generic-fantasy",
  name: "Generic Fantasy",
  description: "Classic fantasy",
  tone: "Atmospheric",
  terminology: {},
  templates: {},
  theme_overrides: {},
  resolved_theme: {},
  polarity: "dark",
  synthesis_agents: [
    {
      id: "chronicler",
      name: "The Chronicler",
      description: "Narrative prep",
      prompt_style: "Atmospheric",
    },
    {
      id: "tactician",
      name: "The Tactician",
      description: "Tactical prep",
      prompt_style: "Crisp",
    },
  ],
  default_synthesis_agents: {
    session_synthesis: "chronicler",
    hook_synthesis: "chronicler",
    quest_thread_builder: "chronicler",
  },
};

const SESSION_ZERO: SessionDetail = {
  slug: "session-00-session-0",
  title: "Session 0",
  session_number: 0,
  visibility: "dm_only",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  prep: "Align on tone",
  play_log: "",
  recap: "",
  dm_only_notes: "",
  markdown: "# Session 0\n\nAlign on tone",
};

describe("Campaign creation with tone and Session 0 navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listSystemProfiles).mockResolvedValue([PROFILE]);
    vi.mocked(listTTSProviders).mockResolvedValue(["local"]);
    vi.mocked(listNPCs).mockResolvedValue([]);
    vi.mocked(listPlotThreads).mockResolvedValue([]);
    vi.mocked(listQuests).mockResolvedValue([]);
  });

  it("submits default_tone on creation and navigates to Session 0", async () => {
    const user = userEvent.setup();
    const createdCampaign: CampaignDetail = {
      slug: "ashen-vale",
      name: "Ashen Vale",
      description: "Grim borderlands",
      system_profile: "generic-fantasy",
      default_tone: { tags: ["gritty", "mysterious"], vibe_note: "Low magic" },
      created_at: "2026-01-01T00:00:00Z",
      markdown: "# Ashen Vale",
      initial_session_slug: "session-00-session-0",
    };

    vi.mocked(listCampaigns)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([createdCampaign]);
    vi.mocked(createCampaign).mockResolvedValue(createdCampaign);
    vi.mocked(getCampaign).mockResolvedValue(createdCampaign);
    vi.mocked(listSessions).mockResolvedValue([SESSION_ZERO]);
    vi.mocked(getSession).mockResolvedValue(SESSION_ZERO);

    render(<App />);

    await user.click(
      await screen.findByRole("button", { name: /create your first campaign/i })
    );

    await user.type(screen.getByLabelText(/^name$/i), "Ashen Vale");
    await user.type(screen.getByLabelText(/^description$/i), "Grim borderlands");
    await user.click(screen.getByRole("button", { name: /next: tone & vibe/i }));

    await user.click(screen.getByRole("button", { name: "gritty" }));
    await user.click(screen.getByRole("button", { name: "mysterious" }));
    await user.type(screen.getByLabelText(/vibe note/i), "Low magic");

    await user.click(screen.getByRole("button", { name: /create campaign/i }));

    await waitFor(() => {
      expect(createCampaign).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Ashen Vale",
          description: "Grim borderlands",
          default_tone: {
            tags: ["gritty", "mysterious"],
            vibe_note: "Low magic",
          },
        })
      );
    });

    await user.click(
      await screen.findByRole("button", { name: /continue to session 0/i })
    );

    await waitFor(() => {
      expect(getSession).toHaveBeenCalledWith("ashen-vale", "session-00-session-0");
    });
  });

  it("allows editing campaign default_tone and synthesis_agents in CampaignOverview", async () => {
    const user = userEvent.setup();
    const existing: CampaignDetail = {
      slug: "ashen-vale",
      name: "Ashen Vale",
      description: "Grim borderlands",
      system_profile: "generic-fantasy",
      default_tone: { tags: ["gritty"], vibe_note: "Dark" },
      synthesis_agents: { session_synthesis: "chronicler" },
      created_at: "2026-01-01T00:00:00Z",
      markdown: "# Ashen Vale",
    };
    const updated: CampaignDetail = {
      ...existing,
      default_tone: { tags: ["gritty", "heroic"], vibe_note: "Dark" },
      synthesis_agents: { session_synthesis: "tactician" },
    };

    vi.mocked(listCampaigns).mockResolvedValue([existing]);
    vi.mocked(getCampaign).mockResolvedValue(existing);
    vi.mocked(listSessions).mockResolvedValue([]);
    vi.mocked(updateCampaign).mockResolvedValue(updated);

    render(<App />);

    await screen.findByRole("heading", { name: "Ashen Vale" });

    await user.click(screen.getByRole("button", { name: "heroic" }));
    await user.selectOptions(
      screen.getByLabelText(/session synthesis/i),
      "tactician"
    );
    await user.click(
      screen.getByRole("button", { name: /save tone & agents/i })
    );

    await waitFor(() => {
      expect(updateCampaign).toHaveBeenCalledWith("ashen-vale", {
        default_tone: { tags: ["gritty", "heroic"], vibe_note: "Dark" },
        synthesis_agents: expect.objectContaining({
          session_synthesis: "tactician",
        }),
      });
    });
  });

  it("supports optional tone_override on Session form (inherit vs override)", async () => {
    const user = userEvent.setup();
    vi.mocked(listSessions).mockResolvedValue([]);
    vi.mocked(createSession).mockResolvedValue({
      ...SESSION_ZERO,
      slug: "session-01-festival",
      title: "Festival Night",
      session_number: 1,
      tone_override: { tags: ["funny"], vibe_note: "Lighthearted break" },
    });

    render(
      <CampaignEntitiesPanel
        campaignSlug="ashen-vale"
        controlledTab="sessions"
      />
    );

    await user.click(await screen.findByRole("button", { name: /new session/i }));

    await user.type(screen.getByLabelText(/title/i), "Festival Night");
    const overrideToggle = screen.getByLabelText(/override campaign tone/i);
    expect(overrideToggle).not.toBeChecked();

    await user.click(overrideToggle);
    await user.click(screen.getByRole("button", { name: "funny" }));
    await user.type(screen.getByLabelText(/vibe note/i), "Lighthearted break");

    await user.click(screen.getByRole("button", { name: /save markdown/i }));

    await waitFor(() => {
      expect(createSession).toHaveBeenCalledWith(
        "ashen-vale",
        expect.objectContaining({
          title: "Festival Night",
          tone_override: {
            tags: ["funny"],
            vibe_note: "Lighthearted break",
          },
        })
      );
    });
  });
});
