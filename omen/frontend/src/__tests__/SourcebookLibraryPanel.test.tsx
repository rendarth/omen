import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { SourcebookLibraryPanel } from "../SourcebookLibraryPanel";
import { resolveTerms, TerminologyContext } from "../terminology";
import { RightDrawer } from "../workspace/RightDrawer";
import { RightDrawerProvider } from "../workspace/RightDrawerContext";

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

const SECOND_BOOK = {
  id: "sb-2",
  filename: "monster-manual.md",
  content_type: "text/markdown",
  chunk_count: 24,
  tags: ["Bestiary"],
  visibility: "dm-only",
  created_at: "2026-12-19T00:00:00Z",
};

function renderPanel() {
  return render(
    <TerminologyContext.Provider value={resolveTerms(null)}>
      <RightDrawerProvider>
        <SourcebookLibraryPanel
          profileId="generic"
          profileName="Generic Fantasy"
          campaignSlug="crypt-delve"
          campaignName="Crypt Delve"
        />
        <RightDrawer
          profileId="generic"
          profileName="Generic Fantasy"
          campaignSlug="crypt-delve"
          campaignName="Crypt Delve"
        />
      </RightDrawerProvider>
    </TerminologyContext.Provider>
  );
}

describe("SourcebookLibraryPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listSourcebooks).mockResolvedValue([MOCK_BOOK, SECOND_BOOK]);
    vi.mocked(api.listCampaignSourcebooks).mockResolvedValue([
      {
        ...MOCK_BOOK,
        attached_directly: true,
        inherited_from_profile: false,
      },
    ]);
  });

  it("renders on Split Ledger & Folio, filters the index rail, updates tags, and toggles profile/campaign attachments", async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateSourcebookTags).mockResolvedValue({
      ...MOCK_BOOK,
      tags: ["Adventure", "Setting"],
    });
    vi.mocked(api.attachSourcebookToProfile).mockResolvedValue(MOCK_BOOK);
    vi.mocked(api.detachSourcebookFromCampaign).mockResolvedValue();

    renderPanel();

    const indexRail = await screen.findByRole("complementary", {
      name: "Sourcebook Library index",
    });
    const folio = screen.getByRole("region", {
      name: "Sourcebook Library folio",
    });

    expect(
      await within(indexRail).findByText("sunken-crypt.pdf")
    ).toBeInTheDocument();
    expect(within(indexRail).getByText("monster-manual.md")).toBeInTheDocument();
    expect(within(folio).getByText("DM Only")).toBeInTheDocument();

    // Filter the index rail
    await user.type(
      within(indexRail).getByPlaceholderText(/filter sourcebooks/i),
      "sunken"
    );
    expect(
      within(indexRail).queryByText("monster-manual.md")
    ).not.toBeInTheDocument();

    // Toggle a tag in the folio
    await user.click(within(folio).getByRole("button", { name: "Setting" }));
    await waitFor(() =>
      expect(api.updateSourcebookTags).toHaveBeenCalledWith("sb-1", [
        "Adventure",
        "Setting",
      ])
    );

    // Attach to System Profile
    await user.click(
      within(folio).getByRole("button", { name: "Attach to System Profile" })
    );
    await waitFor(() =>
      expect(api.attachSourcebookToProfile).toHaveBeenCalledWith(
        "generic",
        "sb-1"
      )
    );

    // Detach from Campaign
    await user.click(
      within(folio).getByRole("button", { name: "Detach Campaign" })
    );
    await waitFor(() =>
      expect(api.detachSourcebookFromCampaign).toHaveBeenCalledWith(
        "crypt-delve",
        "sb-1"
      )
    );
  });

  it("opens + Add Sourcebook in the right drawer, uploads with tags and attachment, and refreshes the ledger", async () => {
    const user = userEvent.setup();
    const uploaded = {
      ...MOCK_BOOK,
      id: "sb-3",
      filename: "core-rules.md",
      tags: ["Rules"],
    };
    vi.mocked(api.uploadSourcebook).mockResolvedValue(uploaded);
    vi.mocked(api.listSourcebooks)
      .mockResolvedValueOnce([MOCK_BOOK])
      .mockResolvedValueOnce([uploaded, MOCK_BOOK]);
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
    const indexRail = await screen.findByRole("complementary", {
      name: "Sourcebook Library index",
    });
    await within(indexRail).findByText("sunken-crypt.pdf");

    // Trigger + Add Sourcebook to open right drawer
    await user.click(screen.getByRole("button", { name: "Add Sourcebook" }));
    const drawer = screen.getByRole("complementary", { name: "Right Drawer" });

    await user.click(within(drawer).getByRole("button", { name: "Rules" }));
    const file = new File(["# Rules"], "core-rules.md", {
      type: "text/markdown",
    });
    await user.upload(within(drawer).getByLabelText("Upload Sourcebook"), file);
    await user.click(
      within(drawer).getByRole("button", { name: "Upload Sourcebook" })
    );

    await waitFor(() =>
      expect(api.uploadSourcebook).toHaveBeenCalledWith(
        file,
        ["Rules"],
        "crypt-delve"
      )
    );
    expect(
      await within(indexRail).findByText("core-rules.md")
    ).toBeInTheDocument();

    // Search active campaign
    fireEvent.change(screen.getByLabelText("Search Sourcebooks"), {
      target: { value: "marsh" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    expect(
      await screen.findByText("The sunken crypt lies beneath the marsh.")
    ).toBeInTheDocument();
    expect(api.searchCampaignSourcebooks).toHaveBeenCalledWith(
      "crypt-delve",
      "marsh",
      8
    );
  });

  it("tucks Delete Sourcebook in the header overflow menu behind a modal confirmation dialog", async () => {
    const user = userEvent.setup();
    vi.mocked(api.deleteSourcebook).mockResolvedValue();

    renderPanel();
    const indexRail = await screen.findByRole("complementary", {
      name: "Sourcebook Library index",
    });
    await within(indexRail).findByText("sunken-crypt.pdf");

    // No inline Delete button in the folio
    expect(
      screen.queryByRole("button", { name: /^Delete$/i })
    ).not.toBeInTheDocument();

    // Open header overflow menu and click Delete Sourcebook
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(
      screen.getByRole("menuitem", { name: "Delete Sourcebook" })
    );

    const dialog = screen.getByRole("dialog", { name: "Delete Sourcebook?" });
    expect(dialog).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole("button", { name: "Delete Sourcebook" })
    );

    await waitFor(() =>
      expect(api.deleteSourcebook).toHaveBeenCalledWith("sb-1")
    );
    expect(
      within(indexRail).queryByText("sunken-crypt.pdf")
    ).not.toBeInTheDocument();
  });

  it("works in campaign-independent mode without attach buttons and searches global library", async () => {
    vi.mocked(api.listSourcebooks).mockResolvedValue([MOCK_BOOK]);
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
        <RightDrawerProvider>
          <SourcebookLibraryPanel />
        </RightDrawerProvider>
      </TerminologyContext.Provider>
    );

    const indexRail = await screen.findByRole("complementary", {
      name: "Sourcebook Library index",
    });
    expect(
      await within(indexRail).findByText("sunken-crypt.pdf")
    ).toBeInTheDocument();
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
    const user = userEvent.setup();
    vi.mocked(api.resyncSourcebook).mockResolvedValue({
      ...MOCK_BOOK,
      chunk_count: 6,
      bestiary_entries_synced: 3,
      parse_warning: null,
    });

    renderPanel();
    const indexRail = await screen.findByRole("complementary", {
      name: "Sourcebook Library index",
    });
    await within(indexRail).findByText("sunken-crypt.pdf");

    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Force Resync" }));

    await waitFor(() =>
      expect(api.resyncSourcebook).toHaveBeenCalledWith("sb-1", "crypt-delve")
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      /Resynced sunken-crypt\.pdf \(6 chunks, 3 Bestiary entries\)/i
    );
  });
});
