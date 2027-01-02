import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { AdventureRailRibbon } from "../workspace/AdventureRailRibbon";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    getAdventureRail: vi.fn(),
    updateAdventureRail: vi.fn(),
    generateNextSession: vi.fn(),
  };
});

const RAIL: api.AdventureRailDetail = {
  slug: "adventure-rail",
  title: "The Ironlands Arc",
  rail_state: "on-rail",
  beats: [
    { title: "Arrival at the Gate", status: "completed", section_reference: "Ch. 1" },
    { title: "Siege of the Watchtower", status: "pending", section_reference: "Ch. 2" },
    { title: "The Sunken Vault", status: "pending", section_reference: "Ch. 3" },
  ],
  section_references: ["Ch. 1", "Ch. 2", "Ch. 3"],
  visibility: "dm-only",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  markdown: "# The Ironlands Arc",
};

const GENERATED_SESSION: api.SessionDetail = {
  slug: "session-2-tie-back",
  title: "Session 2: Return to the Watchtower",
  session_number: 2,
  visibility: "public",
  created_at: "2026-01-02T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
  prep: "## Tie-Back Hooks\n- A courier arrives from the Watchtower.",
  play_log: "",
  recap: "",
  dm_only_notes: "",
  markdown: "# Session 2: Return to the Watchtower",
};

describe("AdventureRailRibbon", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getAdventureRail).mockResolvedValue(RAIL);
  });

  it("displays beat progress and updates beat status when toggled", async () => {
    const updatedRail: api.AdventureRailDetail = {
      ...RAIL,
      beats: [
        RAIL.beats[0],
        { ...RAIL.beats[1], status: "completed" },
        RAIL.beats[2],
      ],
    };
    vi.mocked(api.updateAdventureRail).mockResolvedValue(updatedRail);

    render(
      <AdventureRailRibbon
        campaignSlug="ironlands"
        previousSessionSlug="winter-watch"
      />
    );

    expect(await screen.findByText("The Ironlands Arc")).toBeInTheDocument();
    expect(screen.getByText(/33% \(1\/3\)/)).toBeInTheDocument();

    const toggleBtn = screen.getByRole("button", {
      name: /mark "siege of the watchtower" complete/i,
    });
    fireEvent.click(toggleBtn);

    await waitFor(() => {
      expect(api.updateAdventureRail).toHaveBeenCalledWith("ironlands", {
        title: "The Ironlands Arc",
        rail_state: "on-rail",
        beats: [
          { title: "Arrival at the Gate", status: "completed", section_reference: "Ch. 1" },
          { title: "Siege of the Watchtower", status: "completed", section_reference: "Ch. 2" },
          { title: "The Sunken Vault", status: "pending", section_reference: "Ch. 3" },
        ],
        section_references: ["Ch. 1", "Ch. 2", "Ch. 3"],
      });
    });

    expect(await screen.findByText(/67% \(2\/3\)/)).toBeInTheDocument();
  });

  it("generates Tie-Back Hooks and notifies onSessionGenerated", async () => {
    vi.mocked(api.generateNextSession).mockResolvedValue(GENERATED_SESSION);
    const onSessionGenerated = vi.fn();

    render(
      <AdventureRailRibbon
        campaignSlug="ironlands"
        previousSessionSlug="winter-watch"
        onSessionGenerated={onSessionGenerated}
      />
    );

    await screen.findByText("The Ironlands Arc");
    fireEvent.click(screen.getByRole("button", { name: /tie-back hooks/i }));

    await waitFor(() => {
      expect(api.generateNextSession).toHaveBeenCalledWith(
        "ironlands",
        expect.objectContaining({
          previous_session_slug: "winter-watch",
          tangent_mode: "confirm_tangent",
        })
      );
    });
    expect(onSessionGenerated).toHaveBeenCalledWith(GENERATED_SESSION);
  });

  it("invokes onOpenGenerateNextSession when Generate Next Session is clicked", async () => {
    const onOpenGenerateNextSession = vi.fn();

    render(
      <AdventureRailRibbon
        campaignSlug="ironlands"
        previousSessionSlug="winter-watch"
        onOpenGenerateNextSession={onOpenGenerateNextSession}
      />
    );

    await screen.findByText("The Ironlands Arc");
    fireEvent.click(
      screen.getByRole("button", { name: /generate next session/i })
    );

    expect(onOpenGenerateNextSession).toHaveBeenCalledTimes(1);
  });
});
