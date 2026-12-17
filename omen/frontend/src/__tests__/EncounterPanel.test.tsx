import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "../api";
import { EncounterPanel } from "../encounters/EncounterPanel";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    listEncounters: vi.fn(),
    listSessions: vi.fn(),
    listPCs: vi.fn(),
    generateEncounter: vi.fn(),
    createEncounter: vi.fn(),
    updateEncounter: vi.fn(),
    deleteEncounter: vi.fn(),
    getEncounter: vi.fn(),
  };
});

describe("EncounterPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listEncounters).mockResolvedValue([]);
    vi.mocked(api.listSessions).mockResolvedValue([
      {
        slug: "session-1",
        title: "Session 1: Goblin Ambush",
        session_number: 1,
        visibility: "dm-only",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.mocked(api.listPCs).mockResolvedValue([
      {
        slug: "bryn",
        name: "Bryn",
        active: true,
        level: 2,
        hp_current: 12,
        hp_max: 12,
        statuses: [],
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      {
        slug: "kael",
        name: "Kael",
        active: true,
        level: 2,
        hp_current: 10,
        hp_max: 10,
        statuses: [],
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ]);
  });

  it("generates an encounter, adjusts combatant HP/statuses/initiative, duplicates, and saves to a session", async () => {
    const user = userEvent.setup();

    vi.mocked(api.generateEncounter).mockResolvedValue({
      name: "Goblin Encounter",
      difficulty: "hard",
      difficulty_label: "Hard",
      theme: "goblin",
      budget_target: 150,
      budget_used: 100,
      party_summary: "2 active PC(s)",
      active_pc_count: 2,
      used_ai_fallback: false,
      notes: "Dangerous fight.",
      combatants: [
        {
          instance_id: "goblin-1",
          template_slug: "goblin",
          label: "Goblin #1",
          role: "skirmisher",
          threat_value: 50,
          hp_current: 7,
          hp_max: 7,
          defense: 15,
          attacks: ["Scimitar +4 (1d6+2)"],
          statuses: [],
          initiative: null,
          stats: {},
          notes: "",
        },
        {
          instance_id: "goblin-2",
          template_slug: "goblin",
          label: "Goblin #2",
          role: "skirmisher",
          threat_value: 50,
          hp_current: 7,
          hp_max: 7,
          defense: 15,
          attacks: ["Shortbow +4 (1d6+2)"],
          statuses: [],
          initiative: null,
          stats: {},
          notes: "",
        },
      ],
    });

    vi.mocked(api.createEncounter).mockResolvedValue({
      slug: "goblin-encounter",
      name: "Goblin Encounter",
      difficulty: "hard",
      session_slug: "session-1",
      theme: "goblin",
      combatant_count: 3,
      budget_target: 150,
      budget_used: 100,
      party_summary: "2 active PC(s)",
      combatants: [],
      notes: "Dangerous fight.",
    });

    render(<EncounterPanel campaignSlug="sunless-citadel" />);

    // Party summary loads
    await waitFor(() => {
      expect(screen.getByText(/2 active PCs/i)).toBeInTheDocument();
    });

    // Configure generator and generate
    await user.selectOptions(screen.getByLabelText(/difficulty/i), "hard");
    await user.type(screen.getByLabelText(/theme/i), "goblin");
    await user.click(screen.getByRole("button", { name: /generate encounter/i }));

    await waitFor(() => {
      expect(api.generateEncounter).toHaveBeenCalledWith("sunless-citadel", {
        difficulty: "hard",
        theme: "goblin",
        allow_ai_fallback: false,
      });
    });

    expect(screen.getByText("Goblin #1")).toBeInTheDocument();
    expect(screen.getByText("Goblin #2")).toBeInTheDocument();

    // Adjust Goblin #1 HP (-5 -> 2/7)
    const minus5Buttons = screen.getAllByRole("button", { name: "-5" });
    await user.click(minus5Buttons[0]);
    expect(screen.getByText("2 / 7 HP")).toBeInTheDocument();

    // Add a status tag to Goblin #1
    const statusInputs = screen.getAllByPlaceholderText(/add status/i);
    await user.type(statusInputs[0], "poisoned{enter}");
    expect(screen.getByText("poisoned")).toBeInTheDocument();

    // Duplicate Goblin #1
    const dupButtons = screen.getAllByRole("button", { name: /duplicate/i });
    await user.click(dupButtons[0]);
    expect(screen.getByText(/Goblin #1 \(copy\)/i)).toBeInTheDocument();

    // Attach to session and save
    await user.selectOptions(
      screen.getByLabelText(/attach to session/i),
      "session-1"
    );
    await user.click(screen.getByRole("button", { name: /save encounter/i }));

    await waitFor(() => {
      expect(api.createEncounter).toHaveBeenCalledWith(
        "sunless-citadel",
        expect.objectContaining({
          name: "Goblin Encounter",
          difficulty: "hard",
          session_slug: "session-1",
        })
      );
    });
  });
});
