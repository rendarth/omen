import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SynthesisBox } from "../SynthesisBox";
import { SessionView, ThreadView } from "../entities/EntityDetails";
import * as api from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    getCampaign: vi.fn(),
    getEffectiveLlmConfig: vi.fn(),
    getCredentials: vi.fn(),
    listOllamaModels: vi.fn(),
    synthesizeSession: vi.fn(),
    synthesizePlotThread: vi.fn(),
    updateSession: vi.fn(),
    updatePlotThread: vi.fn(),
  };
});

const CTX = {
  campaignSlug: "ironlands",
  labels: {
    sessions: { singular: "Session", plural: "Sessions" },
    npcs: { singular: "NPC", plural: "NPCs" },
    "plot-threads": { singular: "Plot Thread", plural: "Plot Threads" },
  },
  voiceProviders: ["local"],
};

const SESSION_DETAIL: api.SessionDetail = {
  slug: "winter-watch",
  title: "Winter Watch",
  session_number: 1,
  visibility: "public",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  prep: "The gate holds.",
  play_log: "The party defended the gate.",
  recap: "The gate holds, but at a cost.",
  dm_only_notes: "The captain is a spy.",
  markdown: "# Winter Watch",
};

const THREAD_DETAIL: api.PlotThreadDetail = {
  slug: "hollow-crown",
  title: "Hollow Crown",
  status: "active",
  visibility: "public",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  what_happened: "The crown vanished from the vault.",
  active_tensions: "The council blames the guild.",
  what_might_happen: "A midnight raid on the docks.",
  dm_only_notes: "The steward hid it in the crypt.",
  markdown: "# Hollow Crown",
};

describe("SynthesisBox", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.getCampaign).mockResolvedValue({
      slug: "ironlands",
      name: "Ironlands",
      description: "Cold frontier",
      system_profile: "generic",
      created_at: "2026-01-01T00:00:00Z",
      markdown: "---\nname: Ironlands\n---",
    });
    vi.mocked(api.getEffectiveLlmConfig).mockResolvedValue({
      system_profile: "generic",
      mode: "cloud",
      api_base: null,
      npc_dialogue: "anthropic/claude-sonnet-4-20250514",
      synthesis: "anthropic/claude-sonnet-4-20250514",
      embeddings: "text-embedding-3-small",
    });
    vi.mocked(api.getCredentials).mockResolvedValue({ providers: {} });
    vi.mocked(api.listOllamaModels).mockResolvedValue([]);
    vi.mocked(api.synthesizeSession).mockResolvedValue({
      target: "prep",
      content: "Drafted prep notes.",
      model: "anthropic/claude-sonnet-4-20250514",
    });
    vi.mocked(api.synthesizePlotThread).mockResolvedValue({
      target: "what_might_happen",
      content: "The guild retaliates.",
      model: "anthropic/claude-sonnet-4-20250514",
    });
  });

  it("passes optional steering instructions when synthesizing session prep", async () => {
    const user = userEvent.setup();
    render(
      <SynthesisBox
        campaignSlug="ironlands"
        entityType="session"
        entitySlug="winter-watch"
      />
    );

    const input = screen.getByLabelText(/steering instructions/i);
    await user.type(input, "Focus on the tavern ambush and keep it terse.");
    await user.click(screen.getByRole("button", { name: /synthesize prep/i }));

    expect(api.synthesizeSession).toHaveBeenCalledWith(
      "ironlands",
      "winter-watch",
      "prep",
      "Focus on the tavern ambush and keep it terse."
    );
    expect(await screen.findByText("Drafted prep notes.")).toBeInTheDocument();
  });

  it("passes empty instructions when steering input is left blank", async () => {
    const user = userEvent.setup();
    render(
      <SynthesisBox
        campaignSlug="ironlands"
        entityType="session"
        entitySlug="winter-watch"
      />
    );

    await user.click(screen.getByRole("button", { name: /synthesize recap/i }));

    expect(api.synthesizeSession).toHaveBeenCalledWith(
      "ironlands",
      "winter-watch",
      "recap",
      ""
    );
  });

  it("displays an off-script divergence banner when off_script_detection is flagged", async () => {
    vi.mocked(api.synthesizeSession).mockResolvedValueOnce({
      target: "recap",
      model: "fake-model",
      content: "The party sailed away from the dungeon.",
      off_script_detection: {
        off_script: true,
        reason: "Session play log and recap do not reference any active Adventure Rail beats.",
        diverged_beats: ["Enter the Citadel", "Confront Belak"],
      },
    });
    const user = userEvent.setup();
    render(
      <SynthesisBox
        campaignSlug="ironlands"
        entityType="session"
        entitySlug="winter-watch"
      />
    );

    await user.click(screen.getByRole("button", { name: /synthesize recap/i }));
    const banner = await screen.findByTestId("off-script-banner");
    expect(banner).toHaveTextContent(/off-script divergence detected/i);
    expect(banner).toHaveTextContent(/Enter the Citadel, Confront Belak/i);
  });

  it("passes optional steering instructions when synthesizing plot thread developments", async () => {
    const user = userEvent.setup();
    render(
      <SynthesisBox
        campaignSlug="ironlands"
        entityType="plot-thread"
        entitySlug="hollow-crown"
      />
    );

    const input = screen.getByLabelText(/steering instructions/i);
    await user.type(input, "Escalate political tension with the council.");
    await user.click(
      screen.getByRole("button", { name: /synthesize next developments/i })
    );

    expect(api.synthesizePlotThread).toHaveBeenCalledWith(
      "ironlands",
      "hollow-crown",
      "what_might_happen",
      "Escalate political tension with the council."
    );
    expect(await screen.findByText("The guild retaliates.")).toBeInTheDocument();
  });

  it("copies a generated synthesis draft to the clipboard on one click", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <SynthesisBox
        campaignSlug="ironlands"
        entityType="session"
        entitySlug="winter-watch"
      />
    );

    await user.click(screen.getByRole("button", { name: /synthesize prep/i }));
    await screen.findByText("Drafted prep notes.");

    await user.click(screen.getByRole("button", { name: /^copy$/i }));
    expect(writeText).toHaveBeenCalledWith("Drafted prep notes.");
    expect(await screen.findByRole("button", { name: /copied/i })).toBeInTheDocument();
  });

  it("groups DM-only notes and DM Synthesis inside a dedicated DM-only card in SessionView", () => {
    render(<SessionView detail={SESSION_DETAIL} ctx={CTX} />);

    const dmCard = screen.getByRole("complementary", { name: /dm-only/i });
    expect(within(dmCard).getByText("The captain is a spy.")).toBeInTheDocument();
    expect(within(dmCard).getByText("DM Synthesis")).toBeInTheDocument();
    expect(
      within(dmCard).getByLabelText(/steering instructions/i)
    ).toBeInTheDocument();
    expect(
      within(dmCard).getByRole("button", { name: /synthesize prep/i })
    ).toBeInTheDocument();
    expect(
      within(dmCard).getByRole("button", { name: /synthesize recap/i })
    ).toBeInTheDocument();

    // Player-visible content lives outside the DM-only card
    expect(within(dmCard).queryByText("The gate holds.")).not.toBeInTheDocument();
    expect(screen.getByText("The gate holds.")).toBeInTheDocument();
  });

  it("groups DM-only notes and DM Synthesis inside a dedicated DM-only card in ThreadView", () => {
    render(<ThreadView detail={THREAD_DETAIL} ctx={CTX} />);

    const dmCard = screen.getByRole("complementary", { name: /dm-only/i });
    expect(
      within(dmCard).getByText("The steward hid it in the crypt.")
    ).toBeInTheDocument();
    expect(within(dmCard).getByText("DM Synthesis")).toBeInTheDocument();
    expect(
      within(dmCard).getByLabelText(/steering instructions/i)
    ).toBeInTheDocument();
    expect(
      within(dmCard).getByRole("button", {
        name: /synthesize next developments/i,
      })
    ).toBeInTheDocument();

    // Player-visible content lives outside the DM-only card
    expect(
      within(dmCard).queryByText("The crown vanished from the vault.")
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("The crown vanished from the vault.")
    ).toBeInTheDocument();
  });

  it("appends a synthesis draft to Session DM-Only Notes while preserving visibility and player-visible fields", async () => {
    const user = userEvent.setup();
    const updatedSession: api.SessionDetail = {
      ...SESSION_DETAIL,
      dm_only_notes: `${SESSION_DETAIL.dm_only_notes}\n\nDrafted prep notes.`,
    };
    vi.mocked(api.updateSession).mockResolvedValue(updatedSession);
    const onDetailUpdated = vi.fn();

    render(
      <SessionView
        detail={SESSION_DETAIL}
        ctx={CTX}
        onDetailUpdated={onDetailUpdated}
      />
    );

    const dmCard = screen.getByRole("complementary", { name: /dm-only/i });
    await user.click(
      within(dmCard).getByRole("button", { name: /synthesize prep/i })
    );
    await within(dmCard).findByText("Drafted prep notes.");

    await user.click(
      within(dmCard).getByRole("button", { name: /append to dm notes/i })
    );

    expect(api.updateSession).toHaveBeenCalledWith("ironlands", "winter-watch", {
      title: SESSION_DETAIL.title,
      session_number: SESSION_DETAIL.session_number,
      visibility: SESSION_DETAIL.visibility,
      prep: SESSION_DETAIL.prep,
      play_log: SESSION_DETAIL.play_log,
      recap: SESSION_DETAIL.recap,
      dm_only_notes: "The captain is a spy.\n\nDrafted prep notes.",
    });
    expect(onDetailUpdated).toHaveBeenCalledWith(updatedSession);
    expect(
      await within(dmCard).findByRole("button", { name: /appended/i })
    ).toBeInTheDocument();
  });

  it("appends a synthesis draft to Plot Thread DM-Only Notes while preserving visibility and player-visible fields", async () => {
    const user = userEvent.setup();
    const updatedThread: api.PlotThreadDetail = {
      ...THREAD_DETAIL,
      dm_only_notes: `${THREAD_DETAIL.dm_only_notes}\n\nThe guild retaliates.`,
    };
    vi.mocked(api.updatePlotThread).mockResolvedValue(updatedThread);
    const onDetailUpdated = vi.fn();

    render(
      <ThreadView
        detail={THREAD_DETAIL}
        ctx={CTX}
        onDetailUpdated={onDetailUpdated}
      />
    );

    const dmCard = screen.getByRole("complementary", { name: /dm-only/i });
    await user.click(
      within(dmCard).getByRole("button", {
        name: /synthesize next developments/i,
      })
    );
    await within(dmCard).findByText("The guild retaliates.");

    await user.click(
      within(dmCard).getByRole("button", { name: /append to dm notes/i })
    );

    expect(api.updatePlotThread).toHaveBeenCalledWith("ironlands", "hollow-crown", {
      title: THREAD_DETAIL.title,
      status: THREAD_DETAIL.status,
      visibility: THREAD_DETAIL.visibility,
      what_happened: THREAD_DETAIL.what_happened,
      active_tensions: THREAD_DETAIL.active_tensions,
      what_might_happen: THREAD_DETAIL.what_might_happen,
      dm_only_notes: "The steward hid it in the crypt.\n\nThe guild retaliates.",
    });
    expect(onDetailUpdated).toHaveBeenCalledWith(updatedThread);
    expect(
      await within(dmCard).findByRole("button", { name: /appended/i })
    ).toBeInTheDocument();
  });

  it("renders inline SynthesisAgentSelector and passes selected agent_id to synthesis call", async () => {
    const user = userEvent.setup();
    const agents: api.SynthesisAgent[] = [
      {
        id: "chronicler",
        name: "The Chronicler",
        description: "Narrative prep",
        prompt_style: "Atmospheric",
      },
      {
        id: "tactician",
        name: "The Tactician",
        description: "Tactical prep",
        prompt_style: "Crisp",
      },
    ];

    render(
      <SynthesisBox
        campaignSlug="ironlands"
        entityType="session"
        entitySlug="winter-watch"
        agents={agents}
        campaignDefaultAgents={{ session_synthesis: "chronicler" }}
      />
    );

    const agentSelect = screen.getByLabelText(
      /^agent$/i
    ) as HTMLSelectElement;
    expect(agentSelect.value).toBe("chronicler");

    await user.selectOptions(agentSelect, "tactician");
    await user.click(screen.getByRole("button", { name: /synthesize prep/i }));

    expect(api.synthesizeSession).toHaveBeenCalledWith(
      "ironlands",
      "winter-watch",
      "prep",
      "",
      { agent_id: "tactician" }
    );
  });
});
