import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { RightDrawer } from "../workspace/RightDrawer";
import {
  RightDrawerProvider,
  useRightDrawer,
  type PeekEntityData,
  type SynthesisTarget,
} from "../workspace/RightDrawerContext";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    createNPC: vi.fn(),
    createPC: vi.fn(),
    createPlotThread: vi.fn(),
    createQuest: vi.fn(),
    createSession: vi.fn(),
    synthesizeSession: vi.fn(),
  };
});

const SAMPLE_PEEK: PeekEntityData = {
  name: "Maren the Lockkeeper",
  kind: "NPC",
  subtitle: "Harbor Watch · Canal District",
  summary: "Keeps the bronze sluice keys on a waxed cord.",
  dmOnlyNotes: "Secretly owes a blood debt to the Red Tides.",
};

const SAMPLE_SYNTHESIS: SynthesisTarget = {
  campaignSlug: "iron-reach",
  entityType: "session",
  entitySlug: "session-01",
  entityTitle: "Session 1: The Drowned Bell",
};

function DrawerHarness({ campaignSlug }: { campaignSlug?: string }) {
  const drawer = useRightDrawer();
  return (
    <div>
      <button type="button" onClick={() => drawer.openPeek(SAMPLE_PEEK)}>
        Trigger Peek
      </button>
      <button
        type="button"
        onClick={() => drawer.openSynthesis(SAMPLE_SYNTHESIS)}
      >
        Trigger Synthesis
      </button>
      <button type="button" onClick={() => drawer.openCreate("npc")}>
        Trigger Create
      </button>
      <RightDrawer campaignSlug={campaignSlug} />
    </div>
  );
}

describe("RightDrawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens in Entity Peek, switches cleanly to DM Synthesis and Structured Create, and closes on Escape", async () => {
    const user = userEvent.setup();
    render(
      <RightDrawerProvider>
        <DrawerHarness campaignSlug="iron-reach" />
      </RightDrawerProvider>
    );

    expect(
      screen.queryByRole("complementary", { name: "Right Drawer" })
    ).not.toBeInTheDocument();

    // Open Entity Peek
    await user.click(screen.getByRole("button", { name: "Trigger Peek" }));
    const drawer = screen.getByRole("complementary", { name: "Right Drawer" });
    expect(drawer).toBeInTheDocument();
    expect(screen.getByText("Maren the Lockkeeper")).toBeInTheDocument();
    expect(
      screen.getByText("Secretly owes a blood debt to the Red Tides.")
    ).toBeInTheDocument();

    // Switch to DM Synthesis via drawer mode tab
    await user.click(screen.getByRole("tab", { name: "DM Synthesis" }));
    expect(
      screen.getByText(/open a session or plot thread/i)
    ).toBeInTheDocument();

    // Trigger Synthesis with an active target
    await user.click(screen.getByRole("button", { name: "Trigger Synthesis" }));
    expect(screen.getByText("Session 1: The Drowned Bell")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /synthesize prep/i })
    ).toBeInTheDocument();

    // Switch to Structured Create via drawer mode tab
    await user.click(screen.getByRole("tab", { name: "Create" }));
    expect(screen.getByLabelText("Entity Name")).toBeInTheDocument();

    // Close on Escape
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("complementary", { name: "Right Drawer" })
    ).not.toBeInTheDocument();
  });

  it("creates a structured NPC via API in Create mode without navigating away", async () => {
    const user = userEvent.setup();
    vi.mocked(api.createNPC).mockResolvedValue({
      slug: "corvus-vane",
      name: "Corvus Vane",
      role: "Smuggler",
      visibility: "dm-only",
      voice: {
        provider: "",
        voice_id: "",
      },
      relationships: [],
      public_knowledge: "",
      dm_only_notes: "",
      markdown: "",
      created_at: "",
      updated_at: "",
    });

    render(
      <RightDrawerProvider>
        <DrawerHarness campaignSlug="iron-reach" />
      </RightDrawerProvider>
    );

    await user.click(screen.getByRole("button", { name: "Trigger Create" }));
    await user.type(screen.getByLabelText("Entity Name"), "Corvus Vane");
    await user.type(screen.getByLabelText("Summary or Role"), "Smuggler");
    await user.click(screen.getByRole("button", { name: "Create Entry" }));

    await waitFor(() => {
      expect(api.createNPC).toHaveBeenCalledWith(
        "iron-reach",
        expect.objectContaining({
          name: "Corvus Vane",
          role: "Smuggler",
        })
      );
    });
    expect(screen.getByText(/Created Corvus Vane/i)).toBeInTheDocument();
  });
});
