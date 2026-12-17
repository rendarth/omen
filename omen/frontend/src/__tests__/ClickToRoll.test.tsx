import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as api from "../api";
import { DiceRollerProvider } from "../dice/DiceRollerContext";
import { formatStatRollExpression } from "../dice/RollTriggerButton";
import { PCView } from "../entities/PCCharacterSheet";
import { NpcView } from "../entities/EntityDetails";
import { BestiaryPanel } from "../bestiary/BestiaryPanel";
import { EncounterPanel } from "../encounters/EncounterPanel";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    rollDice: vi.fn(),
    listBestiary: vi.fn(),
    listEncounters: vi.fn(),
    getEncounter: vi.fn(),
    listPCs: vi.fn().mockResolvedValue([]),
    listSessions: vi.fn().mockResolvedValue([]),
    updatePC: vi.fn(),
  };
});

const mockRollDice = vi.mocked(api.rollDice);

const SAMPLE_ROLL_RESPONSE: api.DiceRollResponse = {
  expression: "1d20+3",
  total: 15,
  rolls: [
    {
      sides: 20,
      value: 12,
      kept: true,
      dropped: false,
      exploded: false,
      is_crit: false,
      is_fumble: false,
    },
  ],
  modifier: 3,
  terms: [],
  label: "Aria — Athletics",
  appended_to_session: false,
};

describe("formatStatRollExpression", () => {
  it("formats numeric modifiers, dice expressions, and plain values", () => {
    expect(formatStatRollExpression("+3")).toBe("1d20+3");
    expect(formatStatRollExpression("-1")).toBe("1d20-1");
    expect(formatStatRollExpression(4)).toBe("1d20+4");
    expect(formatStatRollExpression(0)).toBe("1d20");
    expect(formatStatRollExpression("2d6+2")).toBe("2d6+2");
    expect(formatStatRollExpression("Claw: +4 to hit, 1d6+2 slashing")).toBe(
      "1d6+2"
    );
    expect(formatStatRollExpression("Bite +5")).toBe("1d20+5");
    expect(formatStatRollExpression(null)).toBe("1d20");
  });
});

describe("Click-to-Roll Sheet Integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRollDice.mockResolvedValue(SAMPLE_ROLL_RESPONSE);
  });

  it("rolls a PC stat from PCCharacterSheet with '<PC Name> — <Stat Label>'", async () => {
    const user = userEvent.setup();
    const detail: api.PCDetail = {
      slug: "aria",
      name: "Aria",
      active: true,
      level: 3,
      hp_current: 24,
      hp_max: 28,
      statuses: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      stats: { athletics: "+3", stealth: "2d6+1" },
      resources: {},
      inventory: "",
      notes: "",
      dm_only_notes: "",
      markdown: "# Aria",
    };
    const ctx = {
      campaignSlug: "camp-1",
      voiceProviders: [],
      statSchema: [
        {
          key: "athletics",
          label: "Athletics",
          field_type: "modifier" as const,
          category: "ability" as const,
          default: "+0",
          roll_expression: null,
          min_value: null,
          max_value: null,
        },
      ],
    };

    render(
      <DiceRollerProvider>
        <PCView detail={detail} ctx={ctx} onDetailUpdated={vi.fn()} />
      </DiceRollerProvider>
    );

    await user.click(
      screen.getByRole("button", { name: /Roll Aria — Athletics/i })
    );

    await waitFor(() => {
      expect(mockRollDice).toHaveBeenCalledWith(
        expect.objectContaining({
          expression: "1d20+3",
          label: "Aria — Athletics",
        })
      );
    });

    await user.click(
      screen.getByRole("button", { name: /Roll Aria — stealth/i })
    );

    await waitFor(() => {
      expect(mockRollDice).toHaveBeenCalledWith(
        expect.objectContaining({
          expression: "2d6+1",
          label: "Aria — stealth",
        })
      );
    });
  });

  it("rolls an NPC social stat from EntityDetails with '<NPC Name> — <Stat>'", async () => {
    const user = userEvent.setup();
    const npc: api.NPCDetail = {
      slug: "mira",
      name: "Mira the Fence",
      role: "Informant",
      disposition: "wary",
      resistance: "moderate",
      visibility: "dm_only",
      relationships: [],
      social_stats: { persuasion_dc: 14, insight: 4 },
      roleplay_posture: "",
      public_knowledge: "",
      dm_only_notes: "",
      voice: { provider: "none", voice_id: "" },
      markdown: "",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };

    render(
      <DiceRollerProvider>
        <NpcView
          detail={npc}
          ctx={{
            campaignSlug: "camp-1",
            voiceProviders: [],
            statSchema: [],
          }}
        />
      </DiceRollerProvider>
    );

    await user.click(
      screen.getByRole("button", { name: /Roll Mira the Fence — insight/i })
    );

    await waitFor(() => {
      expect(mockRollDice).toHaveBeenCalledWith(
        expect.objectContaining({
          expression: "1d20+4",
          label: "Mira the Fence — insight",
        })
      );
    });
  });

  it("rolls a monster stat and attack from BestiaryPanel with '<Monster Name> — <Stat/Attack>'", async () => {
    const user = userEvent.setup();
    vi.mocked(api.listBestiary).mockResolvedValue([
      {
        id: "goblin",
        slug: "goblin",
        name: "Goblin Scout",
        role: "Skirmisher",
        threat_value: 1,
        max_hp: 7,
        hp_dice: "2d6",
        defense: 15,
        attacks: ["Scimitar +4 (1d6+2)"],
        stats: {},
        tags: ["humanoid"],
        notes: "",
        markdown: "",
        source: "system_profile",
      },
    ]);

    render(
      <DiceRollerProvider>
        <BestiaryPanel campaignSlug="camp-1" />
      </DiceRollerProvider>
    );

    const hpBtn = await screen.findByRole("button", {
      name: /Roll Goblin Scout — HP/i,
    });
    await user.click(hpBtn);

    await waitFor(() => {
      expect(mockRollDice).toHaveBeenCalledWith(
        expect.objectContaining({
          expression: "2d6",
          label: "Goblin Scout — HP",
        })
      );
    });

    await user.click(
      screen.getByRole("button", {
        name: /Roll Goblin Scout — Scimitar \+4 \(1d6\+2\)/i,
      })
    );

    await waitFor(() => {
      expect(mockRollDice).toHaveBeenCalledWith(
        expect.objectContaining({
          expression: "1d6+2",
          label: "Goblin Scout — Scimitar +4 (1d6+2)",
        })
      );
    });
  });

  it("rolls combatant initiative and attack from EncounterPanel", async () => {
    const user = userEvent.setup();
    const encounterDetail: api.EncounterDetail = {
      slug: "ambush",
      name: "Road Ambush",
      session_slug: null,
      theme: "",
      difficulty: "medium",
      budget_target: 4,
      budget_used: 2,
      party_summary: "",
      combatant_count: 1,
      combatants: [
        {
          instance_id: "c-1",
          template_slug: "goblin",
          label: "Goblin 1",
          role: "Skirmisher",
          threat_value: 1,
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
      notes: "",
    };
    vi.mocked(api.listEncounters).mockResolvedValue([
      {
        slug: "ambush",
        name: "Road Ambush",
        session_slug: null,
        theme: "",
        difficulty: "medium",
        budget_target: 4,
        budget_used: 2,
        combatant_count: 1,
      },
    ]);
    vi.mocked(api.getEncounter).mockResolvedValue(encounterDetail);

    render(
      <DiceRollerProvider>
        <EncounterPanel campaignSlug="camp-1" />
      </DiceRollerProvider>
    );

    const ambushButtons = await screen.findAllByRole("button", {
      name: /Road Ambush/i,
    });
    await user.click(ambushButtons[0]);

    await user.click(
      screen.getByRole("button", { name: /Roll Goblin 1 — Initiative/i })
    );

    await waitFor(() => {
      expect(mockRollDice).toHaveBeenCalledWith(
        expect.objectContaining({
          expression: "1d20",
          label: "Goblin 1 — Initiative",
        })
      );
    });

    await user.click(
      screen.getByRole("button", {
        name: /Roll Goblin 1 — Shortbow \+4 \(1d6\+2\)/i,
      })
    );

    await waitFor(() => {
      expect(mockRollDice).toHaveBeenCalledWith(
        expect.objectContaining({
          expression: "1d6+2",
          label: "Goblin 1 — Shortbow +4 (1d6+2)",
        })
      );
    });
  });
});
