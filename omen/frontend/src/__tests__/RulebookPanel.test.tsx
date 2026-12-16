import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RulebookPanel } from "../RulebookPanel";
import * as api from "../api";
import { resolveTerms, TerminologyContext } from "../terminology";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listRulebooks: vi.fn(),
    searchRulebooks: vi.fn(),
  };
});

const RULEBOOK: api.RulebookSummary = {
  id: "rb-1",
  system_profile: "generic",
  filename: "phb.pdf",
  content_type: "application/pdf",
  chunk_count: 12,
  created_at: "2026-01-01T00:00:00Z",
};

const HIT: api.RulebookSearchResult = {
  rulebook_id: "rb-1",
  filename: "phb.pdf",
  page: 42,
  chunk_index: 3,
  content: "Grappling uses the target's escape DC.",
  score: 0.87,
};

function renderPanel(rulebooksTerm: string) {
  return render(
    <TerminologyContext.Provider value={resolveTerms({ rulebooks: rulebooksTerm })}>
      <RulebookPanel profileId="generic" profileName="Generic (Default)" />
    </TerminologyContext.Provider>
  );
}

describe("RulebookPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.listRulebooks).mockResolvedValue([RULEBOOK]);
    vi.mocked(api.searchRulebooks).mockResolvedValue([HIT]);
  });

  it("keeps the search query and results when terminology re-renders the panel", async () => {
    const user = userEvent.setup();
    const { rerender } = renderPanel("Rulebooks");
    expect(await screen.findByText("phb.pdf")).toBeTruthy();

    await user.type(screen.getByRole("textbox"), "grapple");
    await user.click(screen.getByRole("button", { name: /search/i }));
    expect(await screen.findByText(/escape DC/i)).toBeTruthy();

    // Terminology change with the same profile id: panel must not lose state.
    rerender(
      <TerminologyContext.Provider value={resolveTerms({ rulebooks: "Scrolls" })}>
        <RulebookPanel profileId="generic" profileName="Generic (Default)" />
      </TerminologyContext.Provider>
    );

    expect(screen.getByRole("textbox")).toHaveValue("grapple");
    expect(screen.getByText(/escape DC/i)).toBeTruthy();
  });

  it("clears a stale load error when a terminology refetch succeeds", async () => {
    vi.mocked(api.listRulebooks)
      .mockRejectedValueOnce(new Error("temporary outage"))
      .mockResolvedValueOnce([RULEBOOK]);

    const { rerender } = renderPanel("Rulebooks");
    expect(await screen.findByText(/temporary outage/i)).toBeTruthy();

    rerender(
      <TerminologyContext.Provider value={resolveTerms({ rulebooks: "Scrolls" })}>
        <RulebookPanel profileId="generic" profileName="Generic (Default)" />
      </TerminologyContext.Provider>
    );

    expect(await screen.findByText("phb.pdf")).toBeTruthy();
    expect(screen.queryByText(/temporary outage/i)).toBeNull();
  });
});
