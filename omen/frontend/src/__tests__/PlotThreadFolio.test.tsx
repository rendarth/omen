import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PlotThreadFolioWorkspace } from "../entities/PlotThreadFolio";
import * as api from "../api";
import type { PlotThreadDetail, PlotThreadSummary } from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listPlotThreads: vi.fn(),
    getPlotThread: vi.fn(),
    createPlotThread: vi.fn(),
    updatePlotThread: vi.fn(),
    deletePlotThread: vi.fn(),
  };
});

const SUMMARY: PlotThreadSummary = {
  slug: "sunken-crown",
  title: "The Sunken Crown",
  status: "active",
  visibility: "public",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const DETAIL: PlotThreadDetail = {
  ...SUMMARY,
  what_happened: "The Tide-Lords stole the regalia.",
  active_tensions: "Two factions race to the abyssal vault.",
  what_might_happen: "The harbor floods if the seal breaks.",
  dm_only_notes: "The harbor master is a cultist.",
  markdown: "# The Sunken Crown",
};

describe("PlotThreadFolioWorkspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listPlotThreads).mockResolvedValue([SUMMARY]);
    vi.mocked(api.getPlotThread).mockResolvedValue(DETAIL);
  });

  it("renders narrative arc sections on SplitLedgerFolio", async () => {
    render(<PlotThreadFolioWorkspace ctx={{ campaignSlug: "iron-coast", voiceProviders: [] }} />);

    expect(await screen.findByRole("heading", { name: "The Sunken Crown" })).toBeInTheDocument();
    expect(screen.getByText("Narrative Arc")).toBeInTheDocument();
    expect(screen.getByText("The Tide-Lords stole the regalia.")).toBeInTheDocument();
    expect(screen.getByText("Two factions race to the abyssal vault.")).toBeInTheDocument();
    expect(screen.getByText("The harbor floods if the seal breaks.")).toBeInTheDocument();
  });

  it("edits and saves a plot thread", async () => {
    const user = userEvent.setup();
    vi.mocked(api.updatePlotThread).mockResolvedValue({
      ...DETAIL,
      status: "resolved",
    });

    render(<PlotThreadFolioWorkspace ctx={{ campaignSlug: "iron-coast", voiceProviders: [] }} />);
    await screen.findByRole("heading", { name: "The Sunken Crown" });

    await user.click(screen.getByRole("button", { name: /^Edit$/i }));
    await user.click(screen.getByRole("button", { name: /Save/i }));

    await waitFor(() => {
      expect(api.updatePlotThread).toHaveBeenCalledWith(
        "iron-coast",
        "sunken-crown",
        expect.objectContaining({ title: "The Sunken Crown" })
      );
    });
  });
});
