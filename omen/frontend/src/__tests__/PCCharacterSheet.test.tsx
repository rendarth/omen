import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CampaignEntitiesPanel } from "../CampaignEntitiesPanel";
import type { PCDetail, PCSummary, StatFieldSchema } from "../api";

const mocks = vi.hoisted(() => ({
  listPCs: vi.fn(),
  getPC: vi.fn(),
  createPC: vi.fn(),
  updatePC: vi.fn(),
  deletePC: vi.fn(),
  listTTSProviders: vi.fn(),
}));

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    listPCs: mocks.listPCs,
    getPC: mocks.getPC,
    createPC: mocks.createPC,
    updatePC: mocks.updatePC,
    deletePC: mocks.deletePC,
    listTTSProviders: mocks.listTTSProviders,
  };
});

const STAT_SCHEMA: StatFieldSchema[] = [
  {
    key: "str",
    label: "Strength",
    field_type: "integer",
    category: "ability",
    default: 10,
    roll_expression: "1d20",
    min_value: 1,
    max_value: 30,
  },
  {
    key: "ac",
    label: "Armor Class",
    field_type: "integer",
    category: "combat",
    default: 10,
    roll_expression: null,
    min_value: 0,
    max_value: 40,
  },
];

const PC_SUMMARY: PCSummary = {
  slug: "seren-vale",
  name: "Seren Vale",
  active: true,
  level: 3,
  hp_current: 24,
  hp_max: 28,
  statuses: ["Blessed"],
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const PC_DETAIL: PCDetail = {
  ...PC_SUMMARY,
  stats: { str: 14, ac: 15, omens: 2 },
  resources: { gold: 40 },
  inventory: "- Rapier",
  notes: "Scout",
  dm_only_notes: "Secret debt",
  markdown: "# Seren Vale",
};

describe("PC Character Sheet workspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listTTSProviders.mockResolvedValue(["local"]);
    mocks.listPCs.mockResolvedValue([PC_SUMMARY]);
    mocks.getPC.mockResolvedValue(PC_DETAIL);
    mocks.updatePC.mockImplementation(async (_c, _slug, payload) => ({
      ...PC_DETAIL,
      ...payload,
    }));
  });

  it("renders schema stats, preserves unknown stats, and supports quick HP, status, and active toggle mutations", async () => {
    const user = userEvent.setup();
    render(
      <CampaignEntitiesPanel
        campaignSlug="ironwood"
        controlledTab="pcs"
        statSchema={STAT_SCHEMA}
      />,
    );

    // Displays PC name, schema stats, and unknown/extra stat ("omens")
    expect(await screen.findByRole("heading", { name: "Seren Vale" })).toBeInTheDocument();
    expect(screen.getByText("Strength")).toBeInTheDocument();
    expect(screen.getByText("14")).toBeInTheDocument();
    expect(screen.getByText("Armor Class")).toBeInTheDocument();
    expect(screen.getByText("15")).toBeInTheDocument();
    expect(screen.getByText("omens")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();

    // Quick HP -1
    await user.click(screen.getByRole("button", { name: /HP -1/i }));
    await waitFor(() => {
      expect(mocks.updatePC).toHaveBeenCalledWith(
        "ironwood",
        "seren-vale",
        expect.objectContaining({ hp_current: 23, hp_max: 28 }),
      );
    });

    // Add status tag
    const statusInput = screen.getByPlaceholderText(/add status/i);
    await user.type(statusInput, "Poisoned");
    await user.click(screen.getByRole("button", { name: /add status/i }));
    await waitFor(() => {
      expect(mocks.updatePC).toHaveBeenCalledWith(
        "ironwood",
        "seren-vale",
        expect.objectContaining({ statuses: ["Blessed", "Poisoned"] }),
      );
    });

    // Toggle active party membership
    await user.click(screen.getByRole("button", { name: /active in party/i }));
    await waitFor(() => {
      expect(mocks.updatePC).toHaveBeenCalledWith(
        "ironwood",
        "seren-vale",
        expect.objectContaining({ active: false }),
      );
    });
  });
});
