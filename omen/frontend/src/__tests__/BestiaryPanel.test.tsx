import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import type { BestiaryEntryDetail } from "../api";
import { BestiaryPanel } from "../bestiary/BestiaryPanel";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    listBestiary: vi.fn(),
    createBestiaryEntry: vi.fn(),
    updateBestiaryEntry: vi.fn(),
    deleteBestiaryEntry: vi.fn(),
    draftBestiaryEntry: vi.fn(),
  };
});

const SAMPLE_ENTRIES: BestiaryEntryDetail[] = [
  {
    id: "goblin",
    slug: "goblin",
    name: "Goblin",
    role: "Skirmisher",
    threat_value: 50,
    max_hp: 7,
    hp_dice: "2d6",
    defense: 15,
    attacks: ["Scimitar (+4, 1d6+2)"],
    stats: { cr: "1/4" },
    tags: ["goblinoid"],
    notes: "Nimble Escape.",
    source: "system_profile",
    markdown: "",
  },
  {
    id: "ash-stalker",
    slug: "ash-stalker",
    name: "Ash Stalker",
    role: "Ambusher",
    threat_value: 200,
    max_hp: 24,
    hp_dice: "4d8+6",
    defense: 14,
    attacks: ["Cinder Claw (+5, 1d8+3)"],
    stats: {},
    tags: ["fire", "stealth"],
    notes: "Hunts near volcanic vents.",
    source: "campaign",
    markdown: "",
  },
];

describe("BestiaryPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listBestiary).mockResolvedValue(SAMPLE_ENTRIES);
  });

  it("renders bestiary entries with source badges and stat block details", async () => {
    render(<BestiaryPanel campaignSlug="shadowmarch" />);

    expect(await screen.findByRole("heading", { name: "Goblin" })).toBeInTheDocument();
    expect(screen.getByText("Ash Stalker")).toBeInTheDocument();
    expect(screen.getAllByText("System").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Homebrew").length).toBeGreaterThanOrEqual(2);
  });

  it("creates a new homebrew entry", async () => {
    const user = userEvent.setup();
    const created: BestiaryEntryDetail = {
      id: "bog-lurker",
      slug: "bog-lurker",
      name: "Bog Lurker",
      role: "Brute",
      threat_value: 300,
      max_hp: 32,
      hp_dice: null,
      defense: 13,
      attacks: ["Slam (+5, 2d6+3)"],
      stats: {},
      tags: ["swamp"],
      notes: "Drags prey beneath the peat.",
      source: "campaign",
      markdown: "",
    };
    vi.mocked(api.createBestiaryEntry).mockResolvedValue(created);
    vi.mocked(api.listBestiary)
      .mockResolvedValueOnce(SAMPLE_ENTRIES)
      .mockResolvedValueOnce([...SAMPLE_ENTRIES, created]);

    render(<BestiaryPanel campaignSlug="shadowmarch" />);
    await screen.findByRole("heading", { name: "Goblin" });

    await user.click(screen.getByRole("button", { name: /new entry/i }));
    await user.type(screen.getByLabelText(/^name$/i), "Bog Lurker");
    await user.clear(screen.getByLabelText(/max hp/i));
    await user.type(screen.getByLabelText(/max hp/i), "32");
    await user.click(screen.getByRole("button", { name: /save entry/i }));

    await waitFor(() => {
      expect(api.createBestiaryEntry).toHaveBeenCalledWith(
        "shadowmarch",
        expect.objectContaining({ name: "Bog Lurker", max_hp: 32 })
      );
    });
  });

  it("drafts an entry from rulebooks and populates the form", async () => {
    const user = userEvent.setup();
    vi.mocked(api.draftBestiaryEntry).mockResolvedValue({
      draft: {
        name: "Mire Drake",
        role: "Artillery",
        threat_value: 700,
        max_hp: 42,
        hp_dice: "6d10+9",
        defense: 16,
        attacks: ["Acid Spit (+6, 3d6 acid)"],
        tags: ["dragon", "swamp"],
        notes: "Breathes caustic acid.",
      },
      rulebook_citations: ["swamp-monsters.txt"],
    });

    render(<BestiaryPanel campaignSlug="shadowmarch" />);
    await screen.findByRole("heading", { name: "Goblin" });

    await user.type(
      screen.getByPlaceholderText(/draft from rulebook/i),
      "Mire Drake"
    );
    await user.click(screen.getByRole("button", { name: /draft/i }));

    expect(await screen.findByLabelText(/^name$/i)).toHaveValue("Mire Drake");
    expect(screen.getByLabelText(/max hp/i)).toHaveValue(42);
    expect(screen.getByText(/swamp-monsters\.txt/)).toBeInTheDocument();
  });
});
