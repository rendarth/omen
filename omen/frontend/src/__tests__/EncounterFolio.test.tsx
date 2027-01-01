import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EncounterFolio } from "../encounters/EncounterFolio";
import * as api from "../api";
import type { EncounterDetail, EncounterSummary } from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listEncounters: vi.fn(),
    getEncounter: vi.fn(),
    createEncounter: vi.fn(),
    updateEncounter: vi.fn(),
    deleteEncounter: vi.fn(),
    generateEncounter: vi.fn(),
    listSessions: vi.fn(),
    listPCs: vi.fn(),
  };
});

const SUMMARY: EncounterSummary = {
  slug: "bridge-ambush",
  name: "Bridge Ambush",
  difficulty: "medium",
  session_slug: "session-1",
  theme: "goblins",
  combatant_count: 1,
  budget_target: 400,
  budget_used: 350,
};

const DETAIL: EncounterDetail = {
  ...SUMMARY,
  party_summary: "4 PCs (Level 3)",
  notes: "Goblins hide under the stone arch.",
  combatants: [
    {
      instance_id: "c1",
      template_slug: "goblin",
      label: "Goblin Scout",
      role: "Skirmisher",
      threat_value: 0.25,
      hp_current: 7,
      hp_max: 7,
      defense: 15,
      attacks: ["Shortbow +4 (1d6+2)"],
      statuses: [],
      initiative: 14,
      stats: { DEX: 14 },
      notes: "",
    },
  ],
};

describe("EncounterFolio", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listEncounters).mockResolvedValue([SUMMARY]);
    vi.mocked(api.getEncounter).mockResolvedValue(DETAIL);
    vi.mocked(api.listSessions).mockResolvedValue([
      {
        slug: "session-1",
        title: "Session 1",
        session_number: 1,
        visibility: "public",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.mocked(api.listPCs).mockResolvedValue([
      {
        slug: "kaelen",
        name: "Kaelen",
        active: true,
        level: 3,
        hp_current: 24,
        hp_max: 24,
        statuses: [],
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ]);
  });

  it("loads saved encounter on SplitLedgerFolio and updates combatant HP and statuses", async () => {
    const user = userEvent.setup();
    render(<EncounterFolio campaignSlug="iron-coast" />);

    expect(await screen.findByText("Goblin Scout")).toBeInTheDocument();
    expect(screen.getByText("7 / 7 HP")).toBeInTheDocument();

    // Adjust HP down by 5
    await user.click(screen.getByRole("button", { name: "-5" }));
    expect(screen.getByText("2 / 7 HP")).toBeInTheDocument();

    // Add a status tag
    const statusInput = screen.getByPlaceholderText(/Add status/i);
    fireEvent.change(statusInput, { target: { value: "poisoned" } });
    fireEvent.keyDown(statusInput, { key: "Enter" });
    expect(screen.getByText("poisoned")).toBeInTheDocument();
  });

  it("generates a party-balanced encounter", async () => {
    const user = userEvent.setup();
    vi.mocked(api.generateEncounter).mockResolvedValue({
      name: "Crypt Guardians",
      difficulty: "hard",
      difficulty_label: "Hard",
      theme: "undead",
      budget_target: 600,
      budget_used: 550,
      party_summary: "4 PCs (Level 3)",
      active_pc_count: 4,
      used_ai_fallback: false,
      notes: "Skeletons rise from alcoves.",
      combatants: [
        {
          instance_id: "s1",
          template_slug: "skeleton",
          label: "Skeleton Guard",
          role: "Bruiser",
          threat_value: 0.5,
          hp_current: 13,
          hp_max: 13,
          defense: 13,
          attacks: ["Shortsword +4 (1d6+2)"],
          statuses: [],
          initiative: null,
          stats: {},
          notes: "",
        },
      ],
    });

    render(<EncounterFolio campaignSlug="iron-coast" />);
    await screen.findByText("Goblin Scout");

    await user.click(screen.getByRole("button", { name: /Generate/i }));

    await waitFor(() => {
      expect(api.generateEncounter).toHaveBeenCalledWith(
        "iron-coast",
        expect.objectContaining({ difficulty: "medium" })
      );
    });
    expect(await screen.findByText("Skeleton Guard")).toBeInTheDocument();
  });
});
