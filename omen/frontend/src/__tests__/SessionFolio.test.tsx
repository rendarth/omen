import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DiceRollerProvider, useDiceRoller } from "../dice/DiceRollerContext";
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

  it("registers active session in DiceRollerContext, hides Back button in Live Mode, and switches on initialSelectedSlug change", async () => {
    const SECOND_SUMMARY: SessionSummary = {
      ...SUMMARY,
      slug: "session-2",
      title: "The Sunken Vault",
      session_number: 2,
    };
    const SECOND_DETAIL: SessionDetail = {
      ...DETAIL,
      ...SECOND_SUMMARY,
      prep: "Vault traps armed.",
    };
    vi.mocked(api.listSessions).mockResolvedValue([SUMMARY, SECOND_SUMMARY]);
    vi.mocked(api.getSession).mockImplementation(async (_c, slug) =>
      slug === "session-2" ? SECOND_DETAIL : DETAIL
    );

    function ActiveSessionProbe() {
      const { activeSession } = useDiceRoller();
      return (
        <div data-testid="active-session-probe">
          {activeSession ? `${activeSession.sessionSlug}:${activeSession.sessionTitle}` : "none"}
        </div>
      );
    }

    const { rerender } = render(
      <DiceRollerProvider>
        <SessionFolioWorkspace
          ctx={{ campaignSlug: "iron-coast", voiceProviders: [] }}
          initialSelectedSlug="session-1"
          liveMode
        />
        <ActiveSessionProbe />
      </DiceRollerProvider>
    );

    expect(await screen.findByRole("heading", { name: "The Drowned Lighthouse" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Back to/i })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId("active-session-probe")).toHaveTextContent(
        "session-1:The Drowned Lighthouse"
      );
    });

    rerender(
      <DiceRollerProvider>
        <SessionFolioWorkspace
          ctx={{ campaignSlug: "iron-coast", voiceProviders: [] }}
          initialSelectedSlug="session-2"
          liveMode
        />
        <ActiveSessionProbe />
      </DiceRollerProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "The Sunken Vault" })).toBeInTheDocument();
      expect(screen.getByTestId("active-session-probe")).toHaveTextContent(
        "session-2:The Sunken Vault"
      );
    });
  });
});
