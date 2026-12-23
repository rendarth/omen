import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { DiceRollerProvider } from "../dice/DiceRollerContext";
import { AudioDockProvider } from "../audio/AudioDockContext";
import { RightDrawerProvider, useRightDrawer } from "../workspace/RightDrawerContext";
import { NpcFolioWorkspace } from "../entities/NpcFolio";
import type { EntityContext } from "../entities/types";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listNPCs: vi.fn(),
    getNPC: vi.fn(),
    updateNPC: vi.fn(),
    deleteNPC: vi.fn(),
    previewNpcDifficulty: vi.fn(),
  };
});

const CTX: EntityContext = {
  campaignSlug: "iron-coast",
  voiceProviders: ["kokoro", "piper"],
};

const SERA_SUMMARY: api.NPCSummary = {
  slug: "sera-vance",
  name: "Sera Vance",
  role: "Harbor Master",
  visibility: "public",
  voice: { provider: "kokoro", voice_id: "af_bella" },
  disposition: "wary",
  resistance: "medium",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const SERA_DETAIL: api.NPCDetail = {
  ...SERA_SUMMARY,
  relationships: ["Rival of Captain Torin", "Indebted to the Lantern Guild"],
  public_knowledge: "Controls berth permits along the inner quay.",
  dm_only_notes: "Secretly smuggling salt-glass relics.",
  social_stats: { persuasion_dc: 14, insight_dc: 12 },
  roleplay_posture: "Clipped, ledger-minded, never offers a favor twice.",
  markdown: "# Sera Vance",
};

function DrawerProbe() {
  const { isOpen, activeTab, createKind } = useRightDrawer();
  return (
    <div data-testid="drawer-probe">
      {isOpen ? `${activeTab}:${createKind}` : "closed"}
    </div>
  );
}

function renderNpcFolio() {
  return render(
    <AudioDockProvider>
      <DiceRollerProvider>
        <RightDrawerProvider>
          <NpcFolioWorkspace ctx={CTX} />
          <DrawerProbe />
        </RightDrawerProvider>
      </DiceRollerProvider>
    </AudioDockProvider>
  );
}

describe("NpcFolioWorkspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listNPCs).mockResolvedValue([SERA_SUMMARY]);
    vi.mocked(api.getNPC).mockResolvedValue(SERA_DETAIL);
    vi.mocked(api.deleteNPC).mockResolvedValue(undefined);
    vi.mocked(api.updateNPC).mockResolvedValue(SERA_DETAIL);
  });

  it("renders voice config, inline dialogue, social difficulty, relationships, and Spoiler Gate filter", async () => {
    renderNpcFolio();

    expect(await screen.findByText("Harbor Master")).toBeInTheDocument();
    expect(screen.getByText("kokoro")).toBeInTheDocument();
    expect(screen.getByText("af_bella")).toBeInTheDocument();
    expect(screen.getByText("Rival of Captain Torin")).toBeInTheDocument();
    expect(screen.getByText(/Controls berth permits/i)).toBeInTheDocument();
    expect(screen.getByText(/Secretly smuggling salt-glass relics/i)).toBeInTheDocument();
    // Inline Voice/Speak dialogue box is mounted directly inside the folio
    expect(screen.getByPlaceholderText(/Prompt Sera Vance in character/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Speak$/i })).toBeInTheDocument();

    // Spoiler Gate filter: Player-Safe hides DM-Only notes
    fireEvent.click(screen.getByRole("button", { name: "Player-Safe" }));
    expect(screen.queryByText(/Secretly smuggling salt-glass relics/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Controls berth permits/i)).toBeInTheDocument();

    // DM-Only filter shows DM-Only notes and hides public knowledge
    fireEvent.click(screen.getByRole("button", { name: "DM-Only" }));
    expect(screen.getByText(/Secretly smuggling salt-glass relics/i)).toBeInTheDocument();
    expect(screen.queryByText(/Controls berth permits/i)).not.toBeInTheDocument();
  });

  it("routes New NPC through the Structured Create right drawer and deletes via overflow modal", async () => {
    renderNpcFolio();
    await screen.findByText("Harbor Master");

    fireEvent.click(screen.getByRole("button", { name: /New NPC/i }));
    expect(screen.getByTestId("drawer-probe")).toHaveTextContent("create:npc");

    fireEvent.click(screen.getByRole("button", { name: /More actions/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Delete NPC/i }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Delete$/i }));

    await waitFor(() => {
      expect(api.deleteNPC).toHaveBeenCalledWith("iron-coast", "sera-vance");
    });
  });

  it("enables inline dialogue for npc:<self> visibility", async () => {
    vi.mocked(api.listNPCs).mockResolvedValue([
      { ...SERA_SUMMARY, visibility: "npc:sera-vance" },
    ]);
    vi.mocked(api.getNPC).mockResolvedValue({
      ...SERA_DETAIL,
      visibility: "npc:sera-vance",
    });

    renderNpcFolio();
    expect(
      await screen.findByPlaceholderText(/Prompt Sera Vance in character/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/Live NPC Dialogue Unavailable/i)).not.toBeInTheDocument();
  });

  it("hides inline dialogue behind Spoiler Gate for npc:<other> visibility", async () => {
    vi.mocked(api.listNPCs).mockResolvedValue([
      { ...SERA_SUMMARY, visibility: "npc:captain-torin" },
    ]);
    vi.mocked(api.getNPC).mockResolvedValue({
      ...SERA_DETAIL,
      visibility: "npc:captain-torin",
    });

    renderNpcFolio();
    expect(
      await screen.findByText(/Live NPC Dialogue Unavailable/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText(/Prompt Sera Vance in character/i)
    ).not.toBeInTheDocument();
  });

  it("hides inline dialogue behind Spoiler Gate for dm-only visibility", async () => {
    vi.mocked(api.listNPCs).mockResolvedValue([
      { ...SERA_SUMMARY, visibility: "dm-only" },
    ]);
    vi.mocked(api.getNPC).mockResolvedValue({
      ...SERA_DETAIL,
      visibility: "dm-only",
    });

    renderNpcFolio();
    expect(
      await screen.findByText(/Live NPC Dialogue Unavailable/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText(/Prompt Sera Vance in character/i)
    ).not.toBeInTheDocument();
  });
});
