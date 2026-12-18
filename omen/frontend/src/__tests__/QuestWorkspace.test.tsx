import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CampaignEntitiesPanel } from "../CampaignEntitiesPanel";
import * as api from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listQuests: vi.fn(),
    getQuest: vi.fn(),
    createQuest: vi.fn(),
    updateQuest: vi.fn(),
    deleteQuest: vi.fn(),
    listTTSProviders: vi.fn(),
  };
});

const QUEST: api.QuestDetail = {
  slug: "recover-the-lantern",
  title: "Recover the Lantern",
  status: "active",
  visibility: "public",
  quest_giver: "Warden Sera",
  objective: "Retrieve the Sunless Lantern from the flooded vault.",
  stakes_rewards: "300 gold and safe passage through the Marsh.",
  dm_only_notes: "The lantern is actually a phylactery.",
  markdown: "# Recover the Lantern",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("Quest entity workspace", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.listTTSProviders).mockResolvedValue(["local"]);
    vi.mocked(api.listQuests).mockResolvedValue([QUEST]);
    vi.mocked(api.getQuest).mockResolvedValue(QUEST);
  });

  it("lists quests and auto-selects the first quest detail view", async () => {
    render(<CampaignEntitiesPanel campaignSlug="ironlands" controlledTab="quests" />);

    expect(
      await screen.findByRole("heading", { name: "Recover the Lantern" })
    ).toBeTruthy();
    expect(api.listQuests).toHaveBeenCalledWith("ironlands");
    expect(api.getQuest).toHaveBeenCalledWith("ironlands", "recover-the-lantern");
    expect(screen.getByText("Warden Sera")).toBeTruthy();
    expect(
      screen.getByText(/Retrieve the Sunless Lantern from the flooded vault\./)
    ).toBeTruthy();
    expect(
      screen.getByText(/300 gold and safe passage through the Marsh\./)
    ).toBeTruthy();
    expect(
      screen.getByText(/The lantern is actually a phylactery\./)
    ).toBeTruthy();
  });

  it("creates a new quest from the form and selects it", async () => {
    const created: api.QuestDetail = {
      ...QUEST,
      slug: "escort-the-caravan",
      title: "Escort the Caravan",
      quest_giver: "Merchant Hal",
      objective: "Guard the salt wagons to Highpass.",
      stakes_rewards: "50 silver per guard.",
      dm_only_notes: "Bandits wait at the bridge.",
    };
    vi.mocked(api.createQuest).mockResolvedValue(created);
    vi.mocked(api.listQuests)
      .mockResolvedValueOnce([QUEST])
      .mockResolvedValueOnce([QUEST, created]);
    vi.mocked(api.getQuest).mockImplementation(async (_c, slug) =>
      slug === "escort-the-caravan" ? created : QUEST
    );

    const user = userEvent.setup();
    render(<CampaignEntitiesPanel campaignSlug="ironlands" controlledTab="quests" />);
    await screen.findByRole("heading", { name: "Recover the Lantern" });

    await user.click(screen.getByRole("button", { name: /new quest/i }));
    await user.type(screen.getByLabelText("Title"), " Escort the Caravan ");
    await user.type(screen.getByLabelText("Quest Giver"), "Merchant Hal");
    await user.type(
      screen.getByLabelText("Objective"),
      "Guard the salt wagons to Highpass."
    );
    await user.type(
      screen.getByLabelText("Stakes & Rewards"),
      "50 silver per guard."
    );
    await user.type(
      screen.getByLabelText(/DM-Only Notes/i),
      "Bandits wait at the bridge."
    );
    await user.click(screen.getByRole("button", { name: /save markdown/i }));

    await waitFor(() =>
      expect(api.createQuest).toHaveBeenCalledWith("ironlands", {
        title: "Escort the Caravan",
        status: "active",
        visibility: "public",
        quest_giver: "Merchant Hal",
        objective: "Guard the salt wagons to Highpass.",
        stakes_rewards: "50 silver per guard.",
        dm_only_notes: "Bandits wait at the bridge.",
      })
    );
    expect(
      await screen.findByRole("heading", { name: "Escort the Caravan" })
    ).toBeTruthy();
  });

  it("edits an existing quest and saves updates", async () => {
    const updated: api.QuestDetail = {
      ...QUEST,
      status: "completed",
      objective: "Lantern returned to the tower.",
    };
    vi.mocked(api.updateQuest).mockResolvedValue(updated);
    vi.mocked(api.listQuests)
      .mockResolvedValueOnce([QUEST])
      .mockResolvedValueOnce([updated]);

    const user = userEvent.setup();
    render(<CampaignEntitiesPanel campaignSlug="ironlands" controlledTab="quests" />);
    await screen.findByRole("heading", { name: "Recover the Lantern" });

    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.selectOptions(screen.getByLabelText("Status"), "completed");
    const objectiveInput = screen.getByLabelText("Objective");
    await user.clear(objectiveInput);
    await user.type(objectiveInput, "Lantern returned to the tower.");
    await user.click(screen.getByRole("button", { name: /save markdown/i }));

    await waitFor(() =>
      expect(api.updateQuest).toHaveBeenCalledWith(
        "ironlands",
        "recover-the-lantern",
        expect.objectContaining({
          title: "Recover the Lantern",
          status: "completed",
          objective: "Lantern returned to the tower.",
        })
      )
    );
  });

  it("deletes a quest after confirmation", async () => {
    vi.mocked(api.deleteQuest).mockResolvedValue(undefined);
    vi.mocked(api.listQuests)
      .mockResolvedValueOnce([QUEST])
      .mockResolvedValueOnce([]);

    const user = userEvent.setup();
    render(<CampaignEntitiesPanel campaignSlug="ironlands" controlledTab="quests" />);
    await screen.findByRole("heading", { name: "Recover the Lantern" });

    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() =>
      expect(api.deleteQuest).toHaveBeenCalledWith(
        "ironlands",
        "recover-the-lantern"
      )
    );
  });
});
