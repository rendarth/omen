import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { CampaignEntitiesPanel } from "../CampaignEntitiesPanel";
import { LiveReferenceDesk } from "../workspace/LiveReferenceDesk";
import { RightDrawer } from "../workspace/RightDrawer";
import { RightDrawerProvider } from "../workspace/RightDrawerContext";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listNPCs: vi.fn(),
    getNPC: vi.fn(),
    listQuests: vi.fn(),
    getQuest: vi.fn(),
    listPlotThreads: vi.fn(),
    getPlotThread: vi.fn(),
    getCampaign: vi.fn(),
    listSessions: vi.fn(),
    getSession: vi.fn(),
    listTTSProviders: vi.fn(),
    getAdventureRail: vi.fn(),
  };
});

const NPCS: api.NPCSummary[] = [
  {
    slug: "mira-ashvale",
    name: "Mira Ashvale",
    role: "Gate Warden",
    visibility: "public",
    voice: { provider: "local", voice_id: "" },
    disposition: "Wary",
    resistance: "High",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

const MIRA_DETAIL: api.NPCDetail = {
  ...NPCS[0],
  relationships: ["Sworn to the Iron Keep"],
  public_knowledge: "Holds the outer gate against the thaw.",
  dm_only_notes: "Secretly carries the sealed key.",
  markdown: "# Mira Ashvale",
};

const QUESTS: api.QuestSummary[] = [
  {
    slug: "relight-the-beacon",
    title: "Relight the Beacon",
    status: "active",
    visibility: "public",
    quest_giver: "Mira Ashvale",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

const QUEST_DETAIL: api.QuestDetail = {
  ...QUESTS[0],
  objective: "Carry oil to the northern watchtower.",
  stakes_rewards: "The valley stays warned of raiders.",
  dm_only_notes: "The tower is already occupied by cultists.",
  markdown: "# Relight the Beacon",
};

const THREADS: api.PlotThreadSummary[] = [
  {
    slug: "frost-giant-pact",
    title: "Frost Giant Pact",
    status: "active",
    visibility: "public",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

const THREAD_DETAIL: api.PlotThreadDetail = {
  ...THREADS[0],
  what_happened: "The old truce expired at the solstice.",
  active_tensions: "Giants are probing the northern ridge.",
  what_might_happen: "A midnight siege on the outer gate.",
  dm_only_notes: "The jarl broke the oath first.",
  markdown: "# Frost Giant Pact",
};

const CAMPAIGN: api.CampaignDetail = {
  slug: "ironlands",
  name: "Ironlands",
  description: "A harsh winter frontier on the edge of war.",
  system_profile: "generic",
  created_at: "2026-01-01T00:00:00Z",
  markdown: "Winter has lasted three years in the Ironlands.",
};

describe("LiveReferenceDesk", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listNPCs).mockResolvedValue(NPCS);
    vi.mocked(api.getNPC).mockResolvedValue(MIRA_DETAIL);
    vi.mocked(api.listQuests).mockResolvedValue(QUESTS);
    vi.mocked(api.getQuest).mockResolvedValue(QUEST_DETAIL);
    vi.mocked(api.listPlotThreads).mockResolvedValue(THREADS);
    vi.mocked(api.getPlotThread).mockResolvedValue(THREAD_DETAIL);
    vi.mocked(api.getCampaign).mockResolvedValue(CAMPAIGN);
    vi.mocked(api.listSessions).mockResolvedValue([
      {
        slug: "winter-watch",
        title: "Winter Watch",
        session_number: 1,
        visibility: "public",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.mocked(api.getSession).mockResolvedValue({
      slug: "winter-watch",
      title: "Winter Watch",
      session_number: 1,
      visibility: "public",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      prep: "The gate holds.",
      play_log: "",
      recap: "",
      dm_only_notes: "",
      markdown: "# Winter Watch",
    });
    vi.mocked(api.listTTSProviders).mockResolvedValue(["local"]);
    vi.mocked(api.getAdventureRail).mockRejectedValue(new Error("no rail"));
  });

  it("renders Cues/Cast, Campaign Brief, and Plot Threads tabs and switches between them", async () => {
    render(
      <RightDrawerProvider>
        <LiveReferenceDesk campaignSlug="ironlands" />
      </RightDrawerProvider>
    );

    expect(
      screen.getByRole("tab", { name: /cues & cast/i })
    ).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByRole("tab", { name: /campaign brief/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: /plot threads/i })
    ).toBeInTheDocument();

    expect(await screen.findByText("Mira Ashvale")).toBeInTheDocument();
    expect(screen.getByText("Relight the Beacon")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /campaign brief/i }));
    expect(
      await screen.findByText(/A harsh winter frontier on the edge of war/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /plot threads/i }));
    expect(await screen.findByText("Frost Giant Pact")).toBeInTheDocument();
  });

  it("opens Entity Peek in the Right Drawer when selecting an NPC, Quest, or Plot Thread", async () => {
    render(
      <RightDrawerProvider>
        <LiveReferenceDesk campaignSlug="ironlands" />
        <RightDrawer />
      </RightDrawerProvider>
    );

    const npcButton = await screen.findByRole("button", {
      name: /^mira ashvale/i,
    });
    fireEvent.click(npcButton);

    await waitFor(() => {
      expect(
        screen.getByText("Holds the outer gate against the thaw.")
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText("Secretly carries the sealed key.")
    ).toBeInTheDocument();

    // Selecting a Quest updates Entity Peek without losing the Cues & Cast tab
    fireEvent.click(
      screen.getByRole("button", { name: /relight the beacon/i })
    );
    await waitFor(() => {
      expect(
        screen.getByText(/Carry oil to the northern watchtower/i)
      ).toBeInTheDocument();
    });
    expect(
      screen.getByRole("tab", { name: /cues & cast/i })
    ).toHaveAttribute("aria-selected", "true");

    // Switching to Plot Threads and selecting a thread opens it in Entity Peek
    fireEvent.click(screen.getByRole("tab", { name: /plot threads/i }));
    fireEvent.click(
      await screen.findByRole("button", { name: /frost giant pact/i })
    );
    await waitFor(() => {
      expect(
        screen.getByText(/The old truce expired at the solstice/i)
      ).toBeInTheDocument();
    });
  });

  it("focuses the Tri-Pane Table Desk in Live Mode by collapsing the session list rail", async () => {
    const { container } = render(
      <RightDrawerProvider>
        <CampaignEntitiesPanel
          campaignSlug="ironlands"
          controlledTab="sessions"
          liveMode
        />
      </RightDrawerProvider>
    );

    expect(
      await screen.findByRole("region", { name: /live reference desk/i })
    ).toBeInTheDocument();
    expect(await screen.findByText("Mira Ashvale")).toBeInTheDocument();
    expect(
      container.querySelector('[data-live-focus="true"]')
    ).toBeInTheDocument();
    expect(screen.queryByText("ironlands/sessions/")).not.toBeInTheDocument();
  });
});
