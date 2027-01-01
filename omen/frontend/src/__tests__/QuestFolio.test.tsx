import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuestFolioWorkspace } from "../entities/QuestFolio";
import * as api from "../api";
import type { QuestDetail, QuestSummary } from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listQuests: vi.fn(),
    getQuest: vi.fn(),
    createQuest: vi.fn(),
    updateQuest: vi.fn(),
    deleteQuest: vi.fn(),
  };
});

const SUMMARY: QuestSummary = {
  slug: "recover-lantern",
  title: "Recover the Beacon Lantern",
  status: "active",
  visibility: "public",
  quest_giver: "Captain Sera",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const DETAIL: QuestDetail = {
  ...SUMMARY,
  objective: "Retrieve the brass lantern from the drowned lighthouse.",
  stakes_rewards: "250 gp and safe passage through the reef.",
  dm_only_notes: "A sea hag lurks in the lantern room.",
  markdown: "# Recover the Beacon Lantern",
};

describe("QuestFolioWorkspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listQuests).mockResolvedValue([SUMMARY]);
    vi.mocked(api.getQuest).mockResolvedValue(DETAIL);
  });

  it("renders player-facing objective, quest giver, rewards, and status on SplitLedgerFolio", async () => {
    render(<QuestFolioWorkspace ctx={{ campaignSlug: "iron-coast", voiceProviders: [] }} />);

    expect(await screen.findByRole("heading", { name: "Recover the Beacon Lantern" })).toBeInTheDocument();
    expect(screen.getByText("Player-Facing Quest")).toBeInTheDocument();
    expect(screen.getByText(/Patron: Captain Sera/)).toBeInTheDocument();
    expect(screen.getByText("Retrieve the brass lantern from the drowned lighthouse.")).toBeInTheDocument();
    expect(screen.getByText("250 gp and safe passage through the reef.")).toBeInTheDocument();
  });

  it("creates a new quest", async () => {
    const user = userEvent.setup();
    vi.mocked(api.createQuest).mockResolvedValue({
      ...DETAIL,
      slug: "escort-barge",
      title: "Escort the Salt Barge",
    });

    render(<QuestFolioWorkspace ctx={{ campaignSlug: "iron-coast", voiceProviders: [] }} />);
    await screen.findByRole("heading", { name: "Recover the Beacon Lantern" });

    await user.click(screen.getByRole("button", { name: /New Quest/i }));
    const titleInput = screen.getByLabelText(/Title/i);
    await user.type(titleInput, "Escort the Salt Barge");
    await user.click(screen.getByRole("button", { name: /Save/i }));

    await waitFor(() => {
      expect(api.createQuest).toHaveBeenCalledWith(
        "iron-coast",
        expect.objectContaining({ title: "Escort the Salt Barge" })
      );
    });
  });
});
