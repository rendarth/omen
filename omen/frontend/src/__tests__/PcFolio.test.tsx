import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { DiceRollerProvider, useDiceRoller } from "../dice/DiceRollerContext";
import { RightDrawerProvider, useRightDrawer } from "../workspace/RightDrawerContext";
import { PcFolioWorkspace } from "../entities/PcFolio";
import type { EntityContext } from "../entities/types";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listPCs: vi.fn(),
    getPC: vi.fn(),
    updatePC: vi.fn(),
    deletePC: vi.fn(),
    rollDice: vi.fn(),
  };
});

const STAT_SCHEMA: api.StatFieldSchema[] = [
  {
    key: "str",
    label: "Strength",
    field_type: "modifier",
    category: "ability",
    default: "+0",
    roll_expression: null,
    min_value: null,
    max_value: null,
  },
  {
    key: "ac",
    label: "Armor Class",
    field_type: "integer",
    category: "combat",
    default: 10,
    roll_expression: null,
    min_value: null,
    max_value: null,
  },
];

const CTX: EntityContext = {
  campaignSlug: "iron-coast",
  voiceProviders: ["kokoro"],
  statSchema: STAT_SCHEMA,
};

const SEREN_SUMMARY: api.PCSummary = {
  slug: "seren-vale",
  name: "Seren Vale",
  active: true,
  level: 4,
  hp_current: 28,
  hp_max: 32,
  statuses: ["Blessed"],
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const SEREN_DETAIL: api.PCDetail = {
  ...SEREN_SUMMARY,
  stats: { str: "+3", ac: 16 },
  resources: { "Spell Slots": 3 },
  inventory: "Lantern, Rope (50ft)",
  notes: "Seeking the drowned bell.",
  dm_only_notes: "Carries a cursed signet.",
  markdown: "# Seren Vale",
};

function Probes() {
  const { isOpen, activeTab, createKind } = useRightDrawer();
  const { history } = useDiceRoller();
  return (
    <>
      <div data-testid="drawer-probe">
        {isOpen ? `${activeTab}:${createKind}` : "closed"}
      </div>
      <div data-testid="dice-probe">
        {history[0] ? `${history[0].result.total}` : "none"}
      </div>
    </>
  );
}

function renderPcFolio() {
  return render(
    <DiceRollerProvider>
      <RightDrawerProvider>
        <PcFolioWorkspace ctx={CTX} />
        <Probes />
      </RightDrawerProvider>
    </DiceRollerProvider>
  );
}

describe("PcFolioWorkspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listPCs).mockResolvedValue([SEREN_SUMMARY]);
    vi.mocked(api.getPC).mockResolvedValue(SEREN_DETAIL);
    vi.mocked(api.updatePC).mockImplementation(async (_slug, _pc, body) => ({
      ...SEREN_DETAIL,
      hp_current: body.hp_current ?? SEREN_DETAIL.hp_current,
    }));
    vi.mocked(api.deletePC).mockResolvedValue(undefined);
    vi.mocked(api.rollDice).mockResolvedValue({
      expression: "1d20+3",
      total: 19,
      rolls: [
        {
          sides: 20,
          value: 16,
          kept: true,
          dropped: false,
          exploded: false,
          is_crit: false,
          is_fumble: false,
        },
      ],
      modifier: 3,
      terms: [],
      label: "Seren Vale — Strength",
      appended_to_session: false,
    });
  });

  it("renders structured Character Sheet matching statSchema with click-to-roll and HP controls", async () => {
    renderPcFolio();

    expect(await screen.findByText("Strength")).toBeInTheDocument();
    expect(screen.getByText("Armor Class")).toBeInTheDocument();
    expect(screen.getByText("Blessed")).toBeInTheDocument();

    // Click-to-roll wired to Dice dock
    fireEvent.click(screen.getByRole("button", { name: /Strength/i }));
    await waitFor(() => {
      expect(api.rollDice).toHaveBeenCalledWith(
        expect.objectContaining({
          expression: "1d20+3",
          label: "Seren Vale — Strength",
        })
      );
    });
    expect(await screen.findByTestId("dice-probe")).toHaveTextContent("19");

    // Inline HP mutation
    fireEvent.click(screen.getByRole("button", { name: "HP -1" }));
    await waitFor(() => {
      expect(api.updatePC).toHaveBeenCalledWith(
        "iron-coast",
        "seren-vale",
        expect.objectContaining({ hp_current: 27 })
      );
    });
  });

  it("routes New PC through the Structured Create right drawer and deletes via overflow modal", async () => {
    renderPcFolio();
    await screen.findByText("Strength");

    fireEvent.click(screen.getByRole("button", { name: /New PC/i }));
    expect(screen.getByTestId("drawer-probe")).toHaveTextContent("create:pc");

    fireEvent.click(screen.getByRole("button", { name: /More actions/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Delete PC/i }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Delete$/i }));

    await waitFor(() => {
      expect(api.deletePC).toHaveBeenCalledWith("iron-coast", "seren-vale");
    });
  });
});
