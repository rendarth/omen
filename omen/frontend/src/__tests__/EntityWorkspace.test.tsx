import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CampaignEntitiesPanel } from "../CampaignEntitiesPanel";
import * as api from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listNPCs: vi.fn(),
    getNPC: vi.fn(),
    createNPC: vi.fn(),
    deleteNPC: vi.fn(),
    listSessions: vi.fn(),
    createSession: vi.fn(),
    listTTSProviders: vi.fn(),
  };
});

const NPC: api.NPCDetail = {
  slug: "mira",
  name: "Mira",
  role: "Guide",
  visibility: "public",
  voice: { provider: "local", voice_id: "" },
  relationships: [],
  public_knowledge: "",
  dm_only_notes: "",
  markdown: "# Mira",
  created_at: "",
  updated_at: "",
};

describe("entity workspace (NPC tab)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.listTTSProviders).mockResolvedValue(["local"]);
    vi.mocked(api.listNPCs).mockResolvedValue([NPC]);
    vi.mocked(api.getNPC).mockResolvedValue(NPC);
  });

  it("auto-selects the first entry", async () => {
    render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="npcs" />);
    expect(await screen.findByRole("heading", { name: "Mira" })).toBeTruthy();
    expect(api.getNPC).toHaveBeenCalledWith("c", "mira");
  });

  it("creates an entry from the form and selects it", async () => {
    vi.mocked(api.createNPC).mockResolvedValue({ ...NPC, slug: "vane", name: "Vane" });
    vi.mocked(api.getNPC).mockImplementation(async (_c, slug) =>
      slug === "vane" ? { ...NPC, slug: "vane", name: "Vane" } : NPC
    );
    const user = userEvent.setup();
    render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="npcs" />);
    await screen.findByRole("heading", { name: "Mira" });
    await user.click(screen.getByRole("button", { name: /new npc/i }));
    await user.type(screen.getByLabelText("Name"), " Vane ");
    await user.click(screen.getByRole("button", { name: /save markdown/i }));
    await waitFor(() =>
      expect(api.createNPC).toHaveBeenCalledWith(
        "c",
        expect.objectContaining({ name: "Vane" })
      )
    );
    expect(await screen.findByRole("heading", { name: "Vane" })).toBeTruthy();
  });

  it("falls back to the resolved Session term when a save fails without an error object", async () => {
    vi.mocked(api.listSessions).mockResolvedValue([]);
    vi.mocked(api.createSession).mockRejectedValue("no backend");
    const user = userEvent.setup();
    render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="sessions" />);
    await user.click(screen.getByRole("button", { name: /new session/i }));
    await user.type(screen.getByLabelText("Title"), "The Sunken Chapel");
    await user.click(screen.getByRole("button", { name: /save markdown/i }));
    expect(await screen.findByText("Failed to save Session")).toBeTruthy();
  });

  it("deletes after confirmation", async () => {
    vi.mocked(api.deleteNPC).mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="npcs" />);
    await screen.findByRole("heading", { name: "Mira" });
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: /confirm delete/i }));
    await waitFor(() => expect(api.deleteNPC).toHaveBeenCalledWith("c", "mira"));
  });

  it.each(["dm-only", "npc:vex"])(
    "shows a Spoiler Gate notice instead of live dialogue when visibility is %s",
    async (visibility) => {
      const hiddenNpc = { ...NPC, visibility };
      vi.mocked(api.listNPCs).mockResolvedValue([hiddenNpc]);
      vi.mocked(api.getNPC).mockResolvedValue(hiddenNpc);
      render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="npcs" />);
      expect(await screen.findByRole("heading", { name: "Mira" })).toBeTruthy();
      expect(screen.getByText(/live npc dialogue unavailable/i)).toBeTruthy();
      expect(screen.queryByRole("textbox")).toBeNull();
    }
  );

  it.each(["public", "npc:mira"])(
    "renders the active dialogue box when visibility is %s",
    async (visibility) => {
      const visibleNpc = { ...NPC, visibility };
      vi.mocked(api.listNPCs).mockResolvedValue([visibleNpc]);
      vi.mocked(api.getNPC).mockResolvedValue(visibleNpc);
      render(<CampaignEntitiesPanel campaignSlug="c" controlledTab="npcs" />);
      expect(await screen.findByRole("heading", { name: "Mira" })).toBeTruthy();
      expect(screen.getByRole("textbox")).toBeTruthy();
    }
  );
});
