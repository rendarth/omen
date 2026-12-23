import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionFolioWorkspace } from "../entities/SessionFolio";
import * as api from "../api";
import type { SessionDetail, SessionSummary } from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listSessions: vi.fn(),
    getSession: vi.fn(),
    createSession: vi.fn(),
    updateSession: vi.fn(),
    deleteSession: vi.fn(),
    getAdventureRail: vi.fn(),
    listNPCs: vi.fn(),
    listPlotThreads: vi.fn(),
    listQuests: vi.fn(),
    getCampaign: vi.fn(),
  };
});

const SUMMARY: SessionSummary = {
  slug: "session-1",
  title: "The Drowned Lighthouse",
  session_number: 1,
  visibility: "public",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const DETAIL: SessionDetail = {
  ...SUMMARY,
  prep: "Prepare the harbor ambush.",
  play_log: "Party boarded the skiff.",
  recap: "They reached the reef at dusk.",
  dm_only_notes: "The lighthouse keeper is a doppelganger.",
  markdown: "# The Drowned Lighthouse",
};

describe("SessionFolioWorkspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listSessions).mockResolvedValue([SUMMARY]);
    vi.mocked(api.getSession).mockResolvedValue(DETAIL);
    vi.mocked(api.getAdventureRail).mockResolvedValue({
      beats: [],
      active_beat_id: null,
      campaign_slug: "iron-coast",
    } as never);
    vi.mocked(api.listNPCs).mockResolvedValue([]);
    vi.mocked(api.listPlotThreads).mockResolvedValue([]);
    vi.mocked(api.listQuests).mockResolvedValue([]);
  });

  it("renders session on SplitLedgerFolio and navigates into focused Tri-Pane Table Desk", async () => {
    const user = userEvent.setup();
    render(
      <SessionFolioWorkspace
        ctx={{ campaignSlug: "iron-coast", voiceProviders: [] }}
      />
    );

    expect(await screen.findByRole("heading", { name: "The Drowned Lighthouse" })).toBeInTheDocument();
    expect(screen.getByText("Prepare the harbor ambush.")).toBeInTheDocument();

    // Navigate into Tri-Pane Table Desk
    await user.click(screen.getByRole("button", { name: /Open Table Desk/i }));
    expect(await screen.findByRole("button", { name: /Back to/i })).toBeInTheDocument();
    expect(screen.getByText("Prepare the harbor ambush.")).toBeInTheDocument();
  });
});
