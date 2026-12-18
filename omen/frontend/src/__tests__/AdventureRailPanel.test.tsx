import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AdventureRailPanel } from "../AdventureRailPanel";
import * as api from "../api";
import { HttpError } from "../api/http";

const RAIL: api.AdventureRailDetail = {
  slug: "rail",
  title: "The Sunless Citadel Rail",
  rail_state: "on-rail",
  beats: [
    { title: "Meet the Hook", status: "pending", section_reference: "prologue" },
    { title: "Enter the Citadel", status: "in_progress", section_reference: "act1" },
  ],
  section_references: ["prologue", "act1"],
  visibility: "dm-only",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  markdown: "---\nslug: rail\n---\n",
};

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    getAdventureRail: vi.fn(),
    createAdventureRail: vi.fn(),
    updateAdventureRail: vi.fn(),
    extractAdventureRail: vi.fn(),
  };
});

function renderPanel(attachedRulebookIds: string[] = []) {
  return render(
    <AdventureRailPanel
      campaignSlug="ironlands"
      attachedRulebookIds={attachedRulebookIds}
    />
  );
}

describe("AdventureRailPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.getAdventureRail).mockResolvedValue(RAIL);
    vi.mocked(api.createAdventureRail).mockResolvedValue(RAIL);
    vi.mocked(api.updateAdventureRail).mockResolvedValue(RAIL);
    vi.mocked(api.extractAdventureRail).mockResolvedValue({
      title: "Extracted Rail",
      rail_state: "on-rail",
      beats: [],
      section_references: [],
    });
  });

  it("loads an existing Adventure Rail into the form", async () => {
    renderPanel();
    const title = await screen.findByLabelText(/title/i);
    expect(title).toHaveValue("The Sunless Citadel Rail");
    expect(screen.getByDisplayValue("Meet the Hook")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Enter the Citadel")).toBeInTheDocument();
    const sectionRefs = screen.getAllByPlaceholderText(/section reference/i);
    expect(
      sectionRefs.map((el) => (el as HTMLInputElement).value)
    ).toEqual(["prologue", "act1"]);
    expect(screen.getByText("DM Only")).toBeInTheDocument();
    expect(api.getAdventureRail).toHaveBeenCalledWith("ironlands");
  });

  it("creates a new rail when none exists", async () => {
    vi.mocked(api.getAdventureRail).mockRejectedValueOnce(
      new HttpError("not found", 404)
    );
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText(/No Adventure Rail yet/i);

    await user.clear(await screen.findByLabelText(/title/i));
    await user.type(screen.getByLabelText(/title/i), "New Rail");
    await user.click(screen.getByRole("button", { name: /create rail/i }));

    await waitFor(() =>
      expect(api.createAdventureRail).toHaveBeenCalledWith("ironlands", {
        title: "New Rail",
        rail_state: "on-rail",
        beats: [],
        section_references: [],
      })
    );
  });

  it("updates an existing rail when the title is changed and saved", async () => {
    renderPanel();
    await screen.findByLabelText(/title/i).then((el) => expect(el).toHaveValue("The Sunless Citadel Rail"));

    const user = userEvent.setup();
    const titleInput = screen.getByLabelText(/title/i);
    await user.clear(titleInput);
    await user.type(titleInput, "Updated Rail");
    await user.click(screen.getByRole("button", { name: /save rail/i }));

    await waitFor(() =>
      expect(api.updateAdventureRail).toHaveBeenCalledWith("ironlands", {
        title: "Updated Rail",
        rail_state: "on-rail",
        beats: [
          { title: "Meet the Hook", status: "pending", section_reference: "prologue" },
          { title: "Enter the Citadel", status: "in_progress", section_reference: "act1" },
        ],
        section_references: ["prologue", "act1"],
      })
    );
  });

  it("extracts a draft from sourcebooks and pre-fills the form without persisting", async () => {
    renderPanel(["rb-1", "rb-2"]);
    await screen.findByLabelText(/title/i).then((el) => expect(el).toHaveValue("The Sunless Citadel Rail"));

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /extract from sourcebooks/i }));

    await waitFor(() =>
      expect(api.extractAdventureRail).toHaveBeenCalledWith("ironlands", {
        rulebook_ids: ["rb-1", "rb-2"],
        instructions: "Extract the Adventure Rail milestones.",
      })
    );
    expect(await screen.findByLabelText(/title/i)).toHaveValue("Extracted Rail");
    // Extracting only pre-fills the form; it must not persist until saved.
    expect(api.createAdventureRail).not.toHaveBeenCalled();
    expect(api.updateAdventureRail).not.toHaveBeenCalled();
  });

  it("displays rail state and supports toggling through tangent and re-converging back to on-rail", async () => {
    const tangentRail: api.AdventureRailDetail = {
      ...RAIL,
      title: "Tavern Heist Tangent",
      rail_state: "tangent",
      beats: [{ title: "Rob the Guildmaster", status: "in_progress", section_reference: null }],
      section_references: [],
      pre_tangent_snapshot: {
        title: RAIL.title,
        beats: RAIL.beats,
        section_references: RAIL.section_references,
      },
    };
    const reconvergingRail: api.AdventureRailDetail = {
      ...tangentRail,
      rail_state: "re-converging",
    };

    vi.mocked(api.updateAdventureRail)
      .mockResolvedValueOnce(tangentRail)
      .mockResolvedValueOnce(reconvergingRail)
      .mockResolvedValueOnce({ ...RAIL, pre_tangent_snapshot: null });

    const user = userEvent.setup();
    renderPanel();
    await screen.findByLabelText(/title/i);
    expect(screen.getByTestId("rail-state-badge")).toHaveTextContent("On Rail");

    // Switch to tangent and save
    await user.selectOptions(screen.getByLabelText(/rail state/i), "tangent");
    expect(screen.getByTestId("rail-state-badge")).toHaveTextContent("Tangent");
    await user.click(screen.getByRole("button", { name: /save rail/i }));

    await waitFor(() =>
      expect(screen.getByTestId("pre-tangent-snapshot-banner")).toHaveTextContent(
        /The Sunless Citadel Rail.*2 paused beats/i
      )
    );

    // Switch to re-converging and save
    await user.selectOptions(screen.getByLabelText(/rail state/i), "re-converging");
    expect(screen.getByTestId("rail-state-badge")).toHaveTextContent("Re-converging");
    await user.click(screen.getByRole("button", { name: /save rail/i }));
    await waitFor(() =>
      expect(api.updateAdventureRail).toHaveBeenNthCalledWith(
        2,
        "ironlands",
        expect.objectContaining({ rail_state: "re-converging" })
      )
    );

    // Switch back to on-rail and save -> original rail restored
    await user.selectOptions(screen.getByLabelText(/rail state/i), "on-rail");
    await user.click(screen.getByRole("button", { name: /save rail/i }));
    await waitFor(() =>
      expect(screen.getByLabelText(/title/i)).toHaveValue("The Sunless Citadel Rail")
    );
    expect(screen.queryByTestId("pre-tangent-snapshot-banner")).not.toBeInTheDocument();
  });
});
