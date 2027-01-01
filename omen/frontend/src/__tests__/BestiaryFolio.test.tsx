import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BestiaryFolio } from "../bestiary/BestiaryFolio";
import * as api from "../api";
import type { BestiaryEntryDetail } from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listBestiary: vi.fn(),
    createBestiaryEntry: vi.fn(),
    updateBestiaryEntry: vi.fn(),
    deleteBestiaryEntry: vi.fn(),
    draftBestiaryEntry: vi.fn(),
  };
});

const SYSTEM_GOBLIN: BestiaryEntryDetail = {
  id: "goblin",
  slug: "goblin",
  name: "Goblin",
  source: "system_profile",
  threat_value: 0.25,
  max_hp: 7,
  hp_dice: "2d6",
  defense: "15 (leather)",
  role: "Skirmisher",
  tags: ["humanoid", "goblinoid"],
  attacks: ["Scimitar +4 (1d6+2)", "Shortbow +4 (1d6+2)"],
  stats: { STR: 8, DEX: 14, CON: 10 },
  notes: "Ambushes travelers in narrow corridors.",
  markdown: "# Goblin",
};

const HOMEBREW_WRAITH: BestiaryEntryDetail = {
  id: "ash-wraith",
  slug: "ash-wraith",
  name: "Ash Wraith",
  source: "campaign",
  threat_value: 3,
  max_hp: 42,
  hp_dice: "6d8+15",
  defense: 14,
  role: "Controller",
  tags: ["undead"],
  attacks: ["Cinder Touch +5 (2d6+3)"],
  stats: { STR: 6, DEX: 16 },
  notes: "Weak to running water.",
  markdown: "# Ash Wraith",
};

describe("BestiaryFolio", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listBestiary).mockResolvedValue([SYSTEM_GOBLIN, HOMEBREW_WRAITH]);
  });

  it("renders system profile and homebrew stat blocks on SplitLedgerFolio and switches selection", async () => {
    const user = userEvent.setup();
    render(<BestiaryFolio campaignSlug="iron-coast" />);

    expect(await screen.findByRole("heading", { name: "Goblin" })).toBeInTheDocument();
    expect(screen.getByText("15 (leather)")).toBeInTheDocument();
    expect(screen.getByText("Scimitar +4 (1d6+2)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Ash Wraith/i }));
    expect(await screen.findByRole("heading", { name: "Ash Wraith" })).toBeInTheDocument();
    expect(screen.getByText("Weak to running water.")).toBeInTheDocument();
  });

  it("filters entries by source (System vs Homebrew)", async () => {
    const user = userEvent.setup();
    render(<BestiaryFolio campaignSlug="iron-coast" />);

    await screen.findByRole("heading", { name: "Goblin" });
    await user.click(screen.getByRole("button", { name: /^Homebrew$/i }));

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Goblin/i })).not.toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: "Ash Wraith" })).toBeInTheDocument();
  });

  it("creates a new homebrew bestiary entry", async () => {
    const user = userEvent.setup();
    const created: BestiaryEntryDetail = {
      ...HOMEBREW_WRAITH,
      slug: "mire-stalker",
      name: "Mire Stalker",
    };
    vi.mocked(api.createBestiaryEntry).mockResolvedValue(created);

    render(<BestiaryFolio campaignSlug="iron-coast" />);
    await screen.findByRole("heading", { name: "Goblin" });

    await user.click(screen.getByRole("button", { name: /New Entry/i }));
    const nameInput = screen.getByLabelText(/Name/i);
    await user.clear(nameInput);
    await user.type(nameInput, "Mire Stalker");
    await user.click(screen.getByRole("button", { name: /Save/i }));

    await waitFor(() => {
      expect(api.createBestiaryEntry).toHaveBeenCalledWith(
        "iron-coast",
        expect.objectContaining({ name: "Mire Stalker" })
      );
    });
  });
});
