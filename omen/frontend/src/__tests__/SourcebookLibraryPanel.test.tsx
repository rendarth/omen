import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { SourcebookLibraryPanel } from "../SourcebookLibraryPanel";
import { resolveTerms, TerminologyContext } from "../terminology";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    listSourcebooks: vi.fn(),
    listCampaignSourcebooks: vi.fn(),
    uploadSourcebook: vi.fn(),
    updateSourcebookTags: vi.fn(),
    resyncSourcebook: vi.fn(),
    deleteSourcebook: vi.fn(),
    attachSourcebookToProfile: vi.fn(),
    detachSourcebookFromProfile: vi.fn(),
    attachSourcebookToCampaign: vi.fn(),
    detachSourcebookFromCampaign: vi.fn(),
    searchCampaignSourcebooks: vi.fn(),
    searchSourcebooks: vi.fn(),
  };
});

const MOCK_BOOK = {
  id: "sb-1",
  filename: "sunken-crypt.pdf",
  content_type: "application/pdf",
  chunk_count: 12,
  tags: ["Adventure"],
  visibility: "dm-only",
  created_at: "2026-12-18T00:00:00Z",
};

function renderPanel() {
  return render(
    <TerminologyContext.Provider value={resolveTerms(null)}>
      <SourcebookLibraryPanel
        profileId="generic"
        profileName="Generic Fantasy"
        campaignSlug="crypt-delve"
        campaignName="Crypt Delve"
      />
    </TerminologyContext.Provider>
  );
}

describe("SourcebookLibraryPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listSourcebooks).mockResolvedValue([MOCK_BOOK]);
    vi.mocked(api.listCampaignSourcebooks).mockResolvedValue([
      {
        ...MOCK_BOOK,
        attached_directly: true,
        inherited_from_profile: false,
      },
    ]);
  });

  it("lists library sourcebooks, updates tags, and toggles profile/campaign attachments", async () => {
    vi.mocked(api.updateSourcebookTags).mockResolvedValue({
      ...MOCK_BOOK,
      tags: ["Adventure", "Setting"],
    });
    vi.mocked(api.attachSourcebookToProfile).mockResolvedValue(MOCK_BOOK);
    vi.mocked(api.detachSourcebookFromCampaign).mockResolvedValue();

    renderPanel();

    expect(await screen.findByText("sunken-crypt.pdf")).toBeInTheDocument();
    expect(screen.getAllByText("DM Only").length).toBeGreaterThanOrEqual(1);

    // Attach to System Profile
    fireEvent.click(
      screen.getByRole("button", { name: "Attach to System Profile" })
    );
    await waitFor(() =>
      expect(api.attachSourcebookToProfile).toHaveBeenCalledWith(
        "generic",
        "sb-1"
      )
    );

    // Detach from Campaign
    fireEvent.click(screen.getByRole("button", { name: "Detach Campaign" }));
    await waitFor(() =>
      expect(api.detachSourcebookFromCampaign).toHaveBeenCalledWith(
        "crypt-delve",
        "sb-1"
      )
    );
  });

  it("uploads a new sourcebook with selected tags and searches active campaign", async () => {
    const uploaded = {
      ...MOCK_BOOK,
      id: "sb-2",
      filename: "core-rules.md",
      tags: ["Rules"],
    };
    vi.mocked(api.uploadSourcebook).mockResolvedValue(uploaded);
    vi.mocked(api.searchCampaignSourcebooks).mockResolvedValue([
      {
        sourcebook_id: "sb-1",
        filename: "sunken-crypt.pdf",
        page: 3,
        chunk_index: 1,
        content: "The sunken crypt lies beneath the marsh.",
        score: 0.9,
      },
    ]);

    renderPanel();
    await screen.findByText("sunken-crypt.pdf");

    // Select upload tag "Rules" (first Rules button is in upload tag bar)
    const rulesButtons = screen.getAllByRole("button", { name: "Rules" });
    fireEvent.click(rulesButtons[0]);

    const fileInput = screen.getByLabelText("Upload Sourcebook");
    const file = new File(["# Rules"], "core-rules.md", {
      type: "text/markdown",
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() =>
      expect(api.uploadSourcebook).toHaveBeenCalledWith(file, ["Rules"], "crypt-delve")
    );
    expect(await screen.findByText("core-rules.md")).toBeInTheDocument();

    // Search active campaign
    fireEvent.change(screen.getByLabelText("Search Sourcebooks"), {
      target: { value: "marsh" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    expect(
      await screen.findByText("The sunken crypt lies beneath the marsh.")
    ).toBeInTheDocument();
    // Both library items and search results carry the DM Only Spoiler Gate pill
    expect(screen.getAllByText("DM Only").length).toBeGreaterThanOrEqual(3);
    expect(api.searchCampaignSourcebooks).toHaveBeenCalledWith(
      "crypt-delve",
      "marsh",
      8
    );
  });

  it("works in campaign-independent mode without attach buttons and searches global library", async () => {
    vi.mocked(api.searchSourcebooks).mockResolvedValue([
      {
        sourcebook_id: "sb-1",
        filename: "sunken-crypt.pdf",
        page: 1,
        chunk_index: 0,
        content: "Global library lore excerpt.",
        score: 0.85,
      },
    ]);

    render(
      <TerminologyContext.Provider value={resolveTerms(null)}>
        <SourcebookLibraryPanel />
      </TerminologyContext.Provider>
    );

    expect(await screen.findByText("sunken-crypt.pdf")).toBeInTheDocument();
    expect(api.listCampaignSourcebooks).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "Attach to System Profile" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Attach to Campaign/i })
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search Sourcebooks"), {
      target: { value: "lore" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    expect(
      await screen.findByText("Global library lore excerpt.")
    ).toBeInTheDocument();
    expect(api.searchSourcebooks).toHaveBeenCalledWith("lore", 8);
  });

  it("re-triggers indexing and shows confirmation when Force Resync is clicked", async () => {
    vi.mocked(api.resyncSourcebook).mockResolvedValue({
      ...MOCK_BOOK,
      chunk_count: 6,
      bestiary_entries_synced: 3,
      parse_warning: null,
    });

    render(
      <TerminologyContext.Provider value={resolveTerms(null)}>
        <SourcebookLibraryPanel
          profileId="generic"
          profileName="Generic Fantasy"
          campaignSlug="crypt-delve"
          campaignName="Crypt Delve"
        />
      </TerminologyContext.Provider>
    );

    expect(await screen.findByText("sunken-crypt.pdf")).toBeInTheDocument();
    const resyncBtn = screen.getByRole("button", { name: "Force Resync" });
    fireEvent.click(resyncBtn);

    await waitFor(() =>
      expect(api.resyncSourcebook).toHaveBeenCalledWith("sb-1", "crypt-delve")
    );
    expect(
      await screen.findByRole("status")
    ).toHaveTextContent(/Resynced sunken-crypt\.pdf \(6 chunks, 3 Bestiary entries\)/i);
  });
});
