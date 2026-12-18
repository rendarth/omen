import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EntityWorkspace } from "../entities/EntityWorkspace";
import { questKind, threadKind } from "../entities/entityKinds";
import type { EntityContext } from "../entities/types";
import * as api from "../api";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    listSessions: vi.fn(),
    listQuests: vi.fn(),
    getQuest: vi.fn(),
    createQuest: vi.fn(),
    updateQuest: vi.fn(),
    listPlotThreads: vi.fn(),
    getPlotThread: vi.fn(),
    createPlotThread: vi.fn(),
    updatePlotThread: vi.fn(),
    buildQuestOrThread: vi.fn(),
  };
});

const AGENTS: api.SynthesisAgent[] = [
  {
    id: "chronicle-scribe",
    name: "Chronicle Scribe",
    description: "Balanced narrative synthesis",
    prompt_style: "chronicle",
  },
  {
    id: "quest-architect",
    name: "Quest Architect",
    description: "Structured quest & plot builder",
    prompt_style: "structured",
  },
];

const SESSIONS: api.SessionSummary[] = [
  {
    slug: "session-1",
    title: "Session 1: The Flooded Gate",
    session_number: 1,
    visibility: "public",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    slug: "session-2",
    title: "Session 2: The Sunken Archive",
    session_number: 2,
    visibility: "public",
    created_at: "2026-01-02T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
  },
];

const CTX: EntityContext = {
  campaignSlug: "iron-coast",
  voiceProviders: [],
  synthesisAgents: AGENTS,
  campaignDefaultAgents: {
    quest_thread_builder: "quest-architect",
  },
  profileDefaultAgents: {
    quest_thread_builder: "chronicle-scribe",
  },
};

describe("AI Quest & Plot Thread Builder", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listSessions).mockResolvedValue(SESSIONS);
    vi.mocked(api.listQuests).mockResolvedValue([]);
    vi.mocked(api.listPlotThreads).mockResolvedValue([]);
  });

  it("drafts a new Quest with AI, populates editable fields without auto-saving, and saves after DM edit", async () => {
    const user = userEvent.setup();
    vi.mocked(api.buildQuestOrThread).mockResolvedValue({
      entity_kind: "quest",
      model: "gemini-2.5-flash",
      agent_id: "quest-architect",
      quest_draft: {
        title: "Recover the Sunken Astrolabe",
        status: "active",
        quest_giver: "Archivist Veyra",
        objective: "Retrieve the astrolabe from the flooded vault.",
        stakes_rewards: "500 gp and safe passage across the strait.",
        dm_only_notes: "The astrolabe is cursed to attract leviathans.",
      },
      plot_thread_draft: null,
    });
    vi.mocked(api.createQuest).mockResolvedValue({
      slug: "recover-the-sunken-astrolabe",
      title: "Recover the Sunken Astrolabe (Edited)",
      status: "active",
      visibility: "public",
      quest_giver: "Archivist Veyra",
      objective: "Retrieve the astrolabe from the flooded vault.",
      stakes_rewards: "500 gp and safe passage across the strait.",
      dm_only_notes: "The astrolabe is cursed to attract leviathans.",
      markdown: "# Recover the Sunken Astrolabe (Edited)",
      created_at: "2026-01-03T00:00:00Z",
      updated_at: "2026-01-03T00:00:00Z",
    });

    render(<EntityWorkspace kind={questKind} ctx={CTX} />);

    // Open New Quest form
    await user.click(await screen.findByRole("button", { name: /new quest/i }));

    // Sessions are loaded for context selection
    const session1Checkbox = await screen.findByRole("checkbox", {
      name: /Session 1: The Flooded Gate/i,
    });
    await user.click(session1Checkbox);

    // Enter optional milestone goal
    const goalInput = screen.getByLabelText(/milestone|goal/i);
    await user.type(goalInput, "Set up the Act 2 sea voyage");

    // Click Draft with AI
    await user.click(screen.getByRole("button", { name: /draft with ai/i }));

    await waitFor(() => {
      expect(api.buildQuestOrThread).toHaveBeenCalledWith("iron-coast", {
        entity_kind: "quest",
        entity_slug: null,
        session_slugs: ["session-1"],
        milestone_goal: "Set up the Act 2 sea voyage",
        agent_id: "quest-architect",
      });
    });

    // Form fields are populated
    const titleInput = screen.getByLabelText(/^Title/i) as HTMLInputElement;
    await waitFor(() => {
      expect(titleInput.value).toBe("Recover the Sunken Astrolabe");
    });
    expect((screen.getByLabelText(/Quest Giver/i) as HTMLInputElement).value).toBe(
      "Archivist Veyra"
    );
    expect((screen.getByLabelText(/Objective/i) as HTMLTextAreaElement).value).toBe(
      "Retrieve the astrolabe from the flooded vault."
    );
    expect(
      (screen.getByLabelText(/Stakes & Rewards/i) as HTMLTextAreaElement).value
    ).toBe("500 gp and safe passage across the strait.");

    // Must NOT auto-save
    expect(api.createQuest).not.toHaveBeenCalled();

    // DM edits title and clicks Save
    await user.clear(titleInput);
    await user.type(titleInput, "Recover the Sunken Astrolabe (Edited)");
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(api.createQuest).toHaveBeenCalledWith(
        "iron-coast",
        expect.objectContaining({
          title: "Recover the Sunken Astrolabe (Edited)",
          quest_giver: "Archivist Veyra",
        })
      );
    });
  });

  it("drafts a new Plot Thread with AI using a selected agent without auto-saving", async () => {
    const user = userEvent.setup();
    vi.mocked(api.buildQuestOrThread).mockResolvedValue({
      entity_kind: "plot_thread",
      model: "gemini-2.5-flash",
      agent_id: "chronicle-scribe",
      quest_draft: null,
      plot_thread_draft: {
        title: "The Drowned King's Tithe",
        status: "active",
        what_happened: "Harbor tolls doubled after the storm.",
        active_tensions: "Guild captains suspect sabotage.",
        what_might_happen: "A blockade could starve the outer ward.",
        dm_only_notes: "The harbormaster is enthralled.",
      },
    });

    render(<EntityWorkspace kind={threadKind} ctx={CTX} />);

    await user.click(
      await screen.findByRole("button", { name: /new plot thread/i })
    );

    // Switch agent from default quest-architect to chronicle-scribe
    const agentSelect = screen.getByLabelText(/synthesis agent/i);
    await user.selectOptions(agentSelect, "chronicle-scribe");

    // Select both sessions
    await user.click(
      await screen.findByRole("checkbox", {
        name: /Session 1: The Flooded Gate/i,
      })
    );
    await user.click(
      screen.getByRole("checkbox", {
        name: /Session 2: The Sunken Archive/i,
      })
    );

    await user.click(screen.getByRole("button", { name: /draft with ai/i }));

    await waitFor(() => {
      expect(api.buildQuestOrThread).toHaveBeenCalledWith("iron-coast", {
        entity_kind: "plot_thread",
        entity_slug: null,
        session_slugs: ["session-1", "session-2"],
        milestone_goal: "",
        agent_id: "chronicle-scribe",
      });
    });

    expect((screen.getByLabelText(/^Title/i) as HTMLInputElement).value).toBe(
      "The Drowned King's Tithe"
    );
    expect(
      (screen.getByLabelText(/What Happened/i) as HTMLTextAreaElement).value
    ).toBe("Harbor tolls doubled after the storm.");
    expect(
      (screen.getByLabelText(/Active Tensions/i) as HTMLTextAreaElement).value
    ).toBe("Guild captains suspect sabotage.");
    expect(
      (screen.getByLabelText(/What Might Happen/i) as HTMLTextAreaElement).value
    ).toBe("A blockade could starve the outer ward.");
    expect(api.createPlotThread).not.toHaveBeenCalled();
  });

  it("updates an existing Quest draft with selected sessions and milestone_goal", async () => {
    const user = userEvent.setup();
    const existingQuest: api.QuestDetail = {
      slug: "lantern-recovery",
      title: "Recover the Lantern",
      status: "active",
      visibility: "public",
      quest_giver: "Warden Sera",
      objective: "Find the lantern in the lower docks.",
      stakes_rewards: "200 gp",
      dm_only_notes: "Initial note",
      markdown: "# Recover the Lantern",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };
    vi.mocked(api.listQuests).mockResolvedValue([existingQuest]);
    vi.mocked(api.getQuest).mockResolvedValue(existingQuest);
    vi.mocked(api.buildQuestOrThread).mockResolvedValue({
      entity_kind: "quest",
      model: "gemini-2.5-flash",
      agent_id: "quest-architect",
      quest_draft: {
        title: "Recover the Lantern",
        status: "active",
        quest_giver: "Warden Sera",
        objective: "Follow the smugglers to the sunken archive to reclaim the lantern.",
        stakes_rewards: "200 gp and a favor from the harbor watch.",
        dm_only_notes: "The smugglers work for the drowned cult.",
      },
      plot_thread_draft: null,
    });

    render(<EntityWorkspace kind={questKind} ctx={CTX} />);

    await user.click(await screen.findByRole("button", { name: /^edit$/i }));

    await user.click(
      await screen.findByRole("checkbox", {
        name: /Session 2: The Sunken Archive/i,
      })
    );
    await user.type(
      screen.getByLabelText(/milestone|goal/i),
      "Escalate into the smugglers' hideout"
    );
    await user.click(screen.getByRole("button", { name: /draft with ai/i }));

    await waitFor(() => {
      expect(api.buildQuestOrThread).toHaveBeenCalledWith("iron-coast", {
        entity_kind: "quest",
        entity_slug: "lantern-recovery",
        session_slugs: ["session-2"],
        milestone_goal: "Escalate into the smugglers' hideout",
        agent_id: "quest-architect",
      });
    });

    expect((screen.getByLabelText(/Objective/i) as HTMLTextAreaElement).value).toBe(
      "Follow the smugglers to the sunken archive to reclaim the lantern."
    );
    expect(api.updateQuest).not.toHaveBeenCalled();
  });

  it("updates an existing Plot Thread draft with selected sessions and milestone_goal", async () => {
    const user = userEvent.setup();
    const existingThread: api.PlotThreadDetail = {
      slug: "sunken-crown",
      title: "The Sunken Crown",
      status: "active",
      visibility: "public",
      what_happened: "Rumors of a crown beneath the bay.",
      active_tensions: "Two rival salvage crews.",
      what_might_happen: "A race to the wreck.",
      dm_only_notes: "The crown is a phylactery.",
      markdown: "# The Sunken Crown",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };
    vi.mocked(api.listPlotThreads).mockResolvedValue([existingThread]);
    vi.mocked(api.getPlotThread).mockResolvedValue(existingThread);
    vi.mocked(api.buildQuestOrThread).mockResolvedValue({
      entity_kind: "plot_thread",
      model: "gemini-2.5-flash",
      agent_id: "quest-architect",
      quest_draft: null,
      plot_thread_draft: {
        title: "The Sunken Crown",
        status: "active",
        what_happened: "The party recovered a map fragment in Session 2.",
        active_tensions: "Both salvage crews now know the party has the map.",
        what_might_happen: "An ambush at the drydock.",
        dm_only_notes: "The crown is a phylactery and whispers to the bearer.",
      },
    });

    render(<EntityWorkspace kind={threadKind} ctx={CTX} />);

    await user.click(await screen.findByRole("button", { name: /^edit$/i }));

    await user.click(
      await screen.findByRole("checkbox", {
        name: /Session 2: The Sunken Archive/i,
      })
    );
    await user.type(
      screen.getByLabelText(/milestone|goal/i),
      "Raise the stakes after the map discovery"
    );
    await user.click(screen.getByRole("button", { name: /draft with ai/i }));

    await waitFor(() => {
      expect(api.buildQuestOrThread).toHaveBeenCalledWith("iron-coast", {
        entity_kind: "plot_thread",
        entity_slug: "sunken-crown",
        session_slugs: ["session-2"],
        milestone_goal: "Raise the stakes after the map discovery",
        agent_id: "quest-architect",
      });
    });

    expect(
      (screen.getByLabelText(/Active Tensions/i) as HTMLTextAreaElement).value
    ).toBe("Both salvage crews now know the party has the map.");
    expect(api.updatePlotThread).not.toHaveBeenCalled();
  });
});
