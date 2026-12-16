import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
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
    uploadRulebook: vi.fn(),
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

function dropzone() {
  return screen
    .getByText("Rulebooks — Generic (Default)")
    .closest("section")!;
}

describe("RulebookPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.listRulebooks).mockResolvedValue([RULEBOOK]);
    vi.mocked(api.searchRulebooks).mockResolvedValue([]);
    vi.mocked(api.uploadRulebook).mockResolvedValue(RULEBOOK);
  });

  it("keeps the search query and results when terminology re-renders the panel", async () => {
    const user = userEvent.setup();
    vi.mocked(api.searchRulebooks).mockResolvedValueOnce([HIT]);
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

  it("uploads multiple files dropped onto the panel and adds them to the list", async () => {
    const phb = new File(["phb content"], "phb.pdf", { type: "application/pdf" });
    const mm = new File(["mm content"], "mm.md", { type: "text/markdown" });

    vi.mocked(api.uploadRulebook)
      .mockResolvedValueOnce({ ...RULEBOOK, id: "rb-upload-1", filename: "phb.pdf" })
      .mockResolvedValueOnce({ ...RULEBOOK, id: "rb-upload-2", filename: "mm.md" });

    renderPanel("Rulebooks");

    fireEvent.drop(dropzone(), {
      dataTransfer: { files: [phb, mm] },
    } as unknown as React.DragEvent<HTMLDivElement>);

    // Waiting for the second file to appear ensures both uploads completed.
    await screen.findByText("mm.md");

    expect(vi.mocked(api.uploadRulebook)).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.uploadRulebook)).toHaveBeenNthCalledWith(1, "generic", phb);
    expect(vi.mocked(api.uploadRulebook)).toHaveBeenNthCalledWith(2, "generic", mm);

    // phb.pdf is already listed from the initial load and re-uploaded.
    expect(screen.getAllByText("phb.pdf").length).toBeGreaterThanOrEqual(1);
    expect(await screen.findAllByText("mm.md")).toHaveLength(2);
  });

  it("shows a warning and skips unsupported files while still uploading valid ones", async () => {
    const exe = new File(["exe"], "payload.exe", { type: "application/x-executable" });
    const txt = new File(["notes"], "notes.txt", { type: "text/plain" });

    vi.mocked(api.uploadRulebook).mockResolvedValueOnce({
      ...RULEBOOK,
      id: "rb-upload-3",
      filename: "notes.txt",
    });

    renderPanel("Rulebooks");

    fireEvent.drop(dropzone(), {
      dataTransfer: { files: [exe, txt] },
    } as unknown as React.DragEvent<HTMLDivElement>);

    await screen.findByText("notes.txt");

    expect(vi.mocked(api.uploadRulebook)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.uploadRulebook)).toHaveBeenCalledWith("generic", txt);

    // Warning for the unsupported file is shown
    expect(await screen.findByText(/Skipped unsupported/i)).toBeTruthy();
    expect(screen.getByText(/payload\.exe/i)).toBeTruthy();
    // The valid file is uploaded and listed (renders twice: filename + title)
    expect(await screen.findAllByText("notes.txt")).toHaveLength(2);
  });

  it("reveals the dropzone overlay on drag over and hides it on drag leave", async () => {
    renderPanel("Rulebooks");

    fireEvent.dragOver(dropzone(), {} as unknown as React.DragEvent<HTMLDivElement>);
    expect(screen.getByText(/Drop files to attach/i)).toBeTruthy();

    fireEvent.dragLeave(dropzone(), {} as unknown as React.DragEvent<HTMLDivElement>);
    expect(screen.queryByText(/Drop files to attach/i)).toBeNull();
  });

  it("uploads multiple files selected via the file-picker input and adds them to the list", async () => {
    const user = userEvent.setup();
    const dmg = new File(["dmg content"], "dmg.pdf", { type: "application/pdf" });
    const lore = new File(["lore content"], "lore.md", { type: "text/markdown" });
    const notes = new File(["notes content"], "notes.txt", { type: "text/plain" });

    vi.mocked(api.uploadRulebook)
      .mockResolvedValueOnce({ ...RULEBOOK, id: "rb-pick-1", filename: "dmg.pdf" })
      .mockResolvedValueOnce({ ...RULEBOOK, id: "rb-pick-2", filename: "lore.md" })
      .mockResolvedValueOnce({ ...RULEBOOK, id: "rb-pick-3", filename: "notes.txt" });

    renderPanel("Rulebooks");
    await screen.findByText("phb.pdf");

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    await user.upload(fileInput, [dmg, lore, notes]);

    await screen.findAllByText("notes.txt");

    expect(vi.mocked(api.uploadRulebook)).toHaveBeenCalledTimes(3);
    expect(vi.mocked(api.uploadRulebook)).toHaveBeenNthCalledWith(1, "generic", dmg);
    expect(vi.mocked(api.uploadRulebook)).toHaveBeenNthCalledWith(2, "generic", lore);
    expect(vi.mocked(api.uploadRulebook)).toHaveBeenNthCalledWith(3, "generic", notes);
    expect(await screen.findAllByText("dmg.pdf")).toHaveLength(2);
    expect(await screen.findAllByText("lore.md")).toHaveLength(2);
    expect(await screen.findAllByText("notes.txt")).toHaveLength(2);
  });
});
