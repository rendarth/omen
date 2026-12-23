import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CampaignEntitiesPanel } from "../CampaignEntitiesPanel";
import * as api from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listNPCs: vi.fn(),
    getNPC: vi.fn(),
    createNPC: vi.fn(),
    deleteNPC: vi.fn(),
    listSessions: vi.fn(),
    getSession: vi.fn(),
    createSession: vi.fn(),
    getCampaign: vi.fn(),
    getEffectiveLlmConfig: vi.fn(),
    getCredentials: vi.fn(),
    listOllamaModels: vi.fn(),
    generateNextSession: vi.fn(),
    listTTSProviders: vi.fn(),
  };
});

const NPC: api.NPCDetail = {
  slug: "mira",
  name: "Mira",
  role: "Guide",
  visibility: "public",
  voice: { provider: "local", voice_id: "" },
  relationships: [],
  public_knowledge: "",
  dm_only_notes: "",
  markdown: "# Mira",
  created_at: "",
  updated_at: "",
};

describe("entity workspace", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.listTTSProviders).mockResolvedValue(["local"]);
    vi.mocked(api.listNPCs).mockResolvedValue([NPC]);
    vi.mocked(api.getNPC).mockResolvedValue(NPC);
  });

  it("auto-selects the first entry", async () => {
    render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="npcs" />);
    expect(await screen.findByRole("heading", { name: "Mira" })).toBeTruthy();
    expect(api.getNPC).toHaveBeenCalledWith("c", "mira");
  });

  it("creates an entry from the form and selects it", async () => {
    vi.mocked(api.listSessions).mockResolvedValue([SESSION_1]);
    vi.mocked(api.getSession).mockImplementation(async (_c, slug) =>
      slug === "session-2" ? SESSION_2 : SESSION_1
    );
    vi.mocked(api.createSession).mockResolvedValue(SESSION_2);
    const user = userEvent.setup();
    render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="sessions" />);
    await screen.findByRole("heading", { name: "Session 1" });
    await user.click(screen.getByRole("button", { name: /new session/i }));
    await user.type(screen.getByLabelText("Title"), " Session 2 ");
    await user.click(screen.getByRole("button", { name: /save markdown/i }));
    await waitFor(() =>
      expect(api.createSession).toHaveBeenCalledWith(
        "c",
        expect.objectContaining({ title: "Session 2" })
      )
    );
    expect(await screen.findByRole("heading", { name: "Session 2" })).toBeTruthy();
  });

  it("falls back to the resolved Session term when a save fails without an error object", async () => {
    vi.mocked(api.listSessions).mockResolvedValue([]);
    vi.mocked(api.createSession).mockRejectedValue("no backend");
    const user = userEvent.setup();
    render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="sessions" />);
    await user.click(screen.getByRole("button", { name: /new session/i }));
    await user.type(screen.getByLabelText("Title"), "The Sunken Chapel");
    await user.click(screen.getByRole("button", { name: /save markdown/i }));
    expect(await screen.findByText("Failed to save Session")).toBeTruthy();
  });

  it("deletes after confirmation", async () => {
    vi.mocked(api.deleteNPC).mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="npcs" />);
    await screen.findByRole("heading", { name: "Mira" });
    await user.click(screen.getByRole("button", { name: /more actions/i }));
    await user.click(screen.getByRole("menuitem", { name: /delete npc/i }));
    await user.click(screen.getByRole("button", { name: /^delete$/i }));
    await waitFor(() => expect(api.deleteNPC).toHaveBeenCalledWith("c", "mira"));
  });

  it.each(["dm-only", "npc:vex"])(
    "shows a Spoiler Gate notice instead of live dialogue when visibility is %s",
    async (visibility) => {
      const hiddenNpc = { ...NPC, visibility };
      vi.mocked(api.listNPCs).mockResolvedValue([hiddenNpc]);
      vi.mocked(api.getNPC).mockResolvedValue(hiddenNpc);
      render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="npcs" />);
      expect(await screen.findByRole("heading", { name: "Mira" })).toBeTruthy();
      expect(screen.getByText(/live npc dialogue unavailable/i)).toBeTruthy();
      expect(screen.queryByPlaceholderText(/prompt mira in character/i)).toBeNull();
    }
  );

  it.each(["public", "npc:mira"])(
    "renders the active dialogue box when visibility is %s",
    async (visibility) => {
      const visibleNpc = { ...NPC, visibility };
      vi.mocked(api.listNPCs).mockResolvedValue([visibleNpc]);
      vi.mocked(api.getNPC).mockResolvedValue(visibleNpc);
      render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="npcs" />);
      expect(await screen.findByRole("heading", { name: "Mira" })).toBeTruthy();
      expect(screen.getByPlaceholderText(/prompt mira in character/i)).toBeTruthy();
    }
  );
});

const SESSION_1: api.SessionDetail = {
  slug: "session-1",
  title: "Session 1",
  session_number: 1,
  visibility: "public",
  prep: "Start at the tavern.",
  play_log: "Met the patron.",
  recap: "Accepted the quest.",
  dm_only_notes: "",
  markdown: "# Session 1",
  created_at: "",
  updated_at: "",
};

const SESSION_2: api.SessionDetail = {
  slug: "session-2",
  title: "Session 2",
  session_number: 2,
  visibility: "public",
  prep: "Investigate the ruins.",
  play_log: "",
  recap: "",
  dm_only_notes: "",
  markdown: "# Session 2",
  created_at: "",
  updated_at: "",
};

describe("entity workspace (Sessions tab)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.listTTSProviders).mockResolvedValue(["local"]);
    vi.mocked(api.listSessions).mockResolvedValue([SESSION_1]);
    vi.mocked(api.getSession).mockImplementation(async (_c, slug) =>
      slug === "session-2" ? SESSION_2 : SESSION_1
    );
    vi.mocked(api.getCampaign).mockResolvedValue({
      slug: "c",
      name: "Campaign",
      description: "",
      system_profile: "generic",
      created_at: "",
      markdown: "",
    });
    vi.mocked(api.getEffectiveLlmConfig).mockResolvedValue({
      system_profile: "generic",
      mode: "cloud",
      api_base: null,
      npc_dialogue: "anthropic/claude-sonnet-4-20250514",
      synthesis: "anthropic/claude-sonnet-4-20250514",
      embeddings: "text-embedding-3-small",
    });
    vi.mocked(api.getCredentials).mockResolvedValue({ providers: {} });
    vi.mocked(api.listOllamaModels).mockResolvedValue([]);
    vi.mocked(api.generateNextSession).mockResolvedValue(SESSION_2);
  });

  it("opens the newly generated draft session immediately in edit mode", async () => {
    const user = userEvent.setup();
    render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="sessions" />);
    await screen.findByRole("heading", { name: "Session 1" });

    await user.click(
      screen.getByRole("button", { name: /generate next session/i })
    );
    await user.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /save markdown/i })
      ).toBeInTheDocument()
    );
    expect(screen.getByLabelText("Title")).toHaveValue("Session 2");
  });

  it("renders entity detail and edit form without narrow max-w-3xl capping", async () => {
    const user = userEvent.setup();
    render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="sessions" />);
    await screen.findByRole("heading", { name: "Session 1" });

    const article = screen.getByRole("article");
    expect(article).not.toHaveClass("max-w-3xl");

    await user.click(screen.getByRole("button", { name: /^edit$/i }));
    const form = screen.getByLabelText("Title").closest("form");
    expect(form).not.toBeNull();
    expect(form).not.toHaveClass("max-w-3xl");
  });
});
