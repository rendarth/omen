import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdHocPanel } from "../adhoc/AdHocPanel";
import * as api from "../api";
import type { RollTableDefinition } from "../api/types";
import { DiceRollerProvider } from "../dice/DiceRollerContext";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    rollAdHocCharacter: vi.fn(),
    rollAdHocTable: vi.fn(),
    promoteAdHocCharacter: vi.fn(),
    rollDice: vi.fn(),
  };
});

const SAMPLE_TABLES: RollTableDefinition[] = [
  {
    id: "reaction",
    name: "NPC Reaction",
    category: "outcome",
    dice: "2d6",
    entries: [
      { min_roll: 2, max_roll: 6, result: "Hostile", effect: "Attacks." },
      { min_roll: 7, max_roll: 12, result: "Friendly", effect: "Offers aid." },
    ],
  },
  {
    id: "morale",
    name: "Enemy Morale",
    category: "status",
    dice: "2d6",
    entries: [{ min_roll: 2, max_roll: 12, result: "Holds", effect: null }],
  },
];

describe("AdHocPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rolls an ephemeral NPC scratch card, edits name and HP, and promotes to campaign", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    vi.mocked(api.rollAdHocCharacter).mockResolvedValue({
      scratch_id: "sc-1",
      kind: "npc",
      name: "Ad-Hoc NPC",
      system_profile_id: "generic",
      stats: { body: 12, mind: 9, spirit: 14, hp_max: 10, defense: 10 },
      hp_current: 10,
      hp_max: 10,
      traits: ["Soft-spoken and calculating"],
      statuses: [],
      stat_rolls: {},
      table_rolls: [],
    });
    vi.mocked(api.promoteAdHocCharacter).mockResolvedValue({
      kind: "npc",
      slug: "dockhand-mirek",
      name: "Dockhand Mirek",
      pc: null,
      npc: null,
    });

    render(
      <AdHocPanel
        campaignSlug="test-campaign"
        rollTables={SAMPLE_TABLES}
        onNavigateToSection={onNavigate}
      />
    );

    await user.click(screen.getByRole("button", { name: /roll npc/i }));

    expect(api.rollAdHocCharacter).toHaveBeenCalledWith("test-campaign", {
      kind: "npc",
    });

    const nameInput = await screen.findByDisplayValue("Ad-Hoc NPC");
    expect(screen.getByText("Soft-spoken and calculating")).toBeInTheDocument();
    expect(screen.getByText("10 / 10")).toBeInTheDocument();

    // Edit name inline and decrement HP
    await user.clear(nameInput);
    await user.type(nameInput, "Dockhand Mirek");
    await user.click(screen.getByRole("button", { name: /decrease hp/i }));
    expect(screen.getByText("9 / 10")).toBeInTheDocument();

    // Promote to campaign
    await user.click(
      screen.getByRole("button", { name: /promote to campaign/i })
    );

    await waitFor(() => {
      expect(api.promoteAdHocCharacter).toHaveBeenCalledWith(
        "test-campaign",
        expect.objectContaining({
          kind: "npc",
          name: "Dockhand Mirek",
          hp_current: 9,
          hp_max: 10,
          traits: ["Soft-spoken and calculating"],
        })
      );
    });

    expect(
      await screen.findByText(/promoted to campaign/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /view in npcs/i }));
    expect(onNavigate).toHaveBeenCalledWith("npcs");
  });

  it("rolls a mid-session table and displays the result and effect", async () => {
    const user = userEvent.setup();
    vi.mocked(api.rollAdHocTable).mockResolvedValue({
      table_id: "reaction",
      table_name: "NPC Reaction",
      category: "outcome",
      dice: "2d6",
      total: 11,
      result: "Friendly",
      effect: "Offers aid.",
      roll: {
        expression: "2d6",
        label: "NPC Reaction",
        terms: [],
        rolls: [],
        modifier: 0,
        total: 11,
        appended_to_session: false,
      },
    });

    render(
      <AdHocPanel
        campaignSlug="test-campaign"
        rollTables={SAMPLE_TABLES}
        onNavigateToSection={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: /npc reaction/i }));

    expect(api.rollAdHocTable).toHaveBeenCalledWith(
      "test-campaign",
      "reaction"
    );
    expect(await screen.findByText("Friendly")).toBeInTheDocument();
    expect(screen.getByText("Offers aid.")).toBeInTheDocument();
  });

  it("triggers click-to-roll on scratch card rolled stats via DiceRollerProvider", async () => {
    const user = userEvent.setup();
    vi.mocked(api.rollAdHocCharacter).mockResolvedValue({
      scratch_id: "sc-2",
      kind: "npc",
      name: "Vaelen",
      system_profile_id: "knave",
      stats: { str: 3, dex: -1 },
      hp_current: 6,
      hp_max: 6,
      traits: [],
      statuses: [],
      stat_rolls: {},
      table_rolls: [],
    });
    vi.mocked(api.rollDice).mockResolvedValue({
      expression: "1d20+3",
      total: 17,
      terms: [],
      rolls: [
        {
          sides: 20,
          value: 14,
          kept: true,
          dropped: false,
          exploded: false,
          is_crit: false,
          is_fumble: false,
        },
      ],
      modifier: 3,
      label: "Vaelen — str",
      appended_to_session: false,
    });

    render(
      <DiceRollerProvider>
        <AdHocPanel
          campaignSlug="test-campaign"
          rollTables={SAMPLE_TABLES}
          onNavigateToSection={vi.fn()}
        />
      </DiceRollerProvider>
    );

    await user.click(screen.getByRole("button", { name: /^roll npc$/i }));

    const statButton = await screen.findByRole("button", {
      name: "Roll Vaelen — str",
    });
    await user.click(statButton);

    await waitFor(() => {
      expect(api.rollDice).toHaveBeenCalledWith(
        expect.objectContaining({
          expression: "1d20+3",
          label: "Vaelen — str",
        })
      );
    });
  });
});
