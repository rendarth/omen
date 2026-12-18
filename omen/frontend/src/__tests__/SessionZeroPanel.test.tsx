import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { SessionView } from "../entities/EntityDetails";
import type { EntityContext } from "../entities/types";
import type { SessionDetail } from "../api";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    synthesizeSessionZeroHooks: vi.fn(),
    generateStarterContent: vi.fn(),
    updateSession: vi.fn(),
    createNPC: vi.fn(),
    createQuest: vi.fn(),
    createPlotThread: vi.fn(),
    listPCs: vi.fn(),
    createPC: vi.fn(),
    rollAdHocCharacter: vi.fn(),
    promoteAdHocCharacter: vi.fn(),
    listLLMModels: vi.fn().mockResolvedValue({
      default_provider: "openai",
      default_model: "gpt-4o-mini",
      providers: [],
    }),
  };
});

const mockedApi = vi.mocked(api);

const SESSION_ZERO: SessionDetail = {
  slug: "session-0",
  title: "Session 0",
  session_number: 0,
  visibility: "dm_only",
  prep: "Existing prep notes.",
  play_log: "",
  recap: "",
  dm_only_notes: "",
  markdown: "",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const SESSION_ONE: SessionDetail = {
  ...SESSION_ZERO,
  slug: "session-1",
  title: "Session 1",
  session_number: 1,
};

const CTX: EntityContext = {
  campaignSlug: "iron-reach",
  voiceProviders: ["local"],
  synthesisAgents: [
    {
      id: "chronicler",
      name: "The Chronicler",
      description: "Lore-focused storyteller",
      prompt_style: "Write mythic hooks.",
    },
    {
      id: "trickster",
      name: "The Trickster",
      description: "Twists and intrigue",
      prompt_style: "Write surprising hooks.",
    },
  ],
  defaultSynthesisAgents: {
    hook_synthesis: "chronicler",
  },
};

describe("Session 0 Guided Workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedApi.listPCs.mockResolvedValue([]);
  });

  it("renders Session 0 workflow only when session_number is 0", () => {
    const { rerender } = render(<SessionView detail={SESSION_ONE} ctx={CTX} />);
    expect(screen.queryByRole("heading", { name: /session 0/i })).not.toBeInTheDocument();

    rerender(<SessionView detail={SESSION_ZERO} ctx={CTX} />);
    expect(screen.getByRole("heading", { name: /hook synthesis/i })).toBeInTheDocument();
  });

  it("synthesizes editable hooks with selected agent and appends them to Session 0 prep", async () => {
    const user = userEvent.setup();
    mockedApi.synthesizeSessionZeroHooks.mockResolvedValue({
      content: "- Hook 1: The lighthouse goes dark.",
      model: "gpt-4o-mini",
      agent_id: "trickster",
    });
    const updatedSession: SessionDetail = {
      ...SESSION_ZERO,
      prep: "Existing prep notes.\n\n- Hook 1: The lighthouse goes dark.\n- Hook 2: Edited by DM.",
    };
    mockedApi.updateSession.mockResolvedValue(updatedSession);
    const onDetailUpdated = vi.fn();

    render(
      <SessionView
        detail={SESSION_ZERO}
        ctx={CTX}
        onDetailUpdated={onDetailUpdated}
      />
    );

    const agentSelect = screen.getByLabelText(/synthesis agent/i) as HTMLSelectElement;
    expect(agentSelect.value).toBe("chronicler");
    await user.selectOptions(agentSelect, "trickster");

    await user.type(
      screen.getByLabelText(/hook prompt/i),
      "Focus on maritime mystery"
    );
    await user.click(screen.getByRole("button", { name: /synthesize hooks/i }));

    await waitFor(() => {
      expect(mockedApi.synthesizeSessionZeroHooks).toHaveBeenCalledWith(
        "iron-reach",
        {
          prompt: "Focus on maritime mystery",
          agent_id: "trickster",
        }
      );
    });

    const draftBox = screen.getByLabelText(/hook draft/i) as HTMLTextAreaElement;
    expect(draftBox.value).toBe("- Hook 1: The lighthouse goes dark.");
    await user.type(draftBox, "\n- Hook 2: Edited by DM.");

    await user.click(
      screen.getByRole("button", { name: /append to session 0 prep/i })
    );

    await waitFor(() => {
      expect(mockedApi.updateSession).toHaveBeenCalledWith(
        "iron-reach",
        "session-0",
        expect.objectContaining({
          prep: "Existing prep notes.\n\n- Hook 1: The lighthouse goes dark.\n- Hook 2: Edited by DM.",
        })
      );
    });
    expect(onDetailUpdated).toHaveBeenCalledWith(updatedSession);
  });

  it("generates starter content preview cards supporting edit, save, discard, and regenerate", async () => {
    const user = userEvent.setup();
    mockedApi.generateStarterContent
      .mockResolvedValueOnce({
        npcs: [
          {
            name: "Captain Orin",
            role: "Harbor Master",
            visibility: "public",
            voice: { provider: "local", voice_id: "" },
            relationships: [],
            public_knowledge: "Knows every ship.",
            dm_only_notes: "Smuggles relics.",
          },
        ],
        quests: [
          {
            title: "Relight the Beacon",
            status: "active",
            visibility: "public",
            objective: "Restore the lighthouse lantern.",
            quest_giver: "Captain Orin",
            stakes_rewards: "50 gold",
            dm_only_notes: "Cultists sabotaged it.",
          },
        ],
        plot_threads: [
          {
            title: "The Sunken Fleet",
            status: "active",
            visibility: "public",
            what_happened: "Three ships vanished.",
            active_tensions: "Sailors refuse to sail.",
            what_might_happen: "A ghost ship arrives.",
            dm_only_notes: "Led by Admiral Vane.",
          },
        ],
        model: "gpt-4o-mini",
        agent_id: "chronicler",
      })
      .mockResolvedValueOnce({
        npcs: [],
        quests: [],
        plot_threads: [
          {
            title: "The Whispering Tide",
            status: "active",
            visibility: "public",
            what_happened: "Voices heard at low tide.",
            active_tensions: "Dockworkers are panicking.",
            what_might_happen: "The harbor floods.",
            dm_only_notes: "Sea hag coven.",
          },
        ],
        model: "gpt-4o-mini",
        agent_id: "chronicler",
      });

    mockedApi.createNPC.mockResolvedValue({
      slug: "captain-orin-vane",
      name: "Captain Orin Vane",
      role: "Harbor Master",
      visibility: "public",
      voice: { provider: "local", voice_id: "" },
      relationships: [],
      public_knowledge: "Knows every ship.",
      dm_only_notes: "Smuggles relics.",
      markdown: "",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    });
    mockedApi.createPlotThread.mockResolvedValue({
      slug: "the-whispering-tide",
      title: "The Whispering Tide",
      status: "active",
      visibility: "public",
      what_happened: "Voices heard at low tide.",
      active_tensions: "Dockworkers are panicking.",
      what_might_happen: "The harbor floods.",
      dm_only_notes: "Sea hag coven.",
      markdown: "",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    });

    render(<SessionView detail={SESSION_ZERO} ctx={CTX} />);

    await user.click(
      screen.getByRole("button", { name: /generate starter content/i })
    );

    await waitFor(() => {
      expect(mockedApi.generateStarterContent).toHaveBeenCalledWith(
        "iron-reach",
        expect.objectContaining({
          include_npcs: true,
          include_quests: true,
          include_plot_threads: true,
          agent_id: "chronicler",
        })
      );
    });

    // Edit NPC name inline and save
    const npcNameInput = screen.getByLabelText("NPC Name");
    await user.clear(npcNameInput);
    await user.type(npcNameInput, "Captain Orin Vane");

    const npcCard = npcNameInput.closest("[data-testid='starter-card-npc']") as HTMLElement;
    const saveNpcBtn = npcCard.querySelector("button[data-action='save']") as HTMLButtonElement;
    await user.click(saveNpcBtn);

    await waitFor(() => {
      expect(mockedApi.createNPC).toHaveBeenCalledWith(
        "iron-reach",
        expect.objectContaining({ name: "Captain Orin Vane", role: "Harbor Master" })
      );
    });
    expect(npcCard).toHaveTextContent(/saved/i);

    // Discard Quest card without calling createQuest
    const questTitleInput = screen.getByDisplayValue("Relight the Beacon");
    const questCard = questTitleInput.closest("[data-testid='starter-card-quest']") as HTMLElement;
    const discardQuestBtn = questCard.querySelector("button[data-action='discard']") as HTMLButtonElement;
    await user.click(discardQuestBtn);

    expect(screen.queryByDisplayValue("Relight the Beacon")).not.toBeInTheDocument();
    expect(mockedApi.createQuest).not.toHaveBeenCalled();

    // Regenerate Plot Thread card, then Save it
    const threadTitleInput = screen.getByDisplayValue("The Sunken Fleet");
    const threadCard = threadTitleInput.closest("[data-testid='starter-card-plot-thread']") as HTMLElement;
    const regenThreadBtn = threadCard.querySelector("button[data-action='regenerate']") as HTMLButtonElement;
    await user.click(regenThreadBtn);

    await waitFor(() => {
      expect(screen.getByDisplayValue("The Whispering Tide")).toBeInTheDocument();
    });

    const saveThreadBtn = screen
      .getByDisplayValue("The Whispering Tide")
      .closest("[data-testid='starter-card-plot-thread']")!
      .querySelector("button[data-action='save']") as HTMLButtonElement;
    await user.click(saveThreadBtn);

    await waitFor(() => {
      expect(mockedApi.createPlotThread).toHaveBeenCalledWith(
        "iron-reach",
        expect.objectContaining({ title: "The Whispering Tide" })
      );
    });
  });

  it("displays existing PCs and supports inline PC creation and rolling", async () => {
    const user = userEvent.setup();
    mockedApi.listPCs.mockResolvedValue([
      {
        slug: "lyra",
        name: "Lyra",
        active: true,
        level: 1,
        hp_current: 10,
        hp_max: 10,
        statuses: [],
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ]);
    mockedApi.createPC.mockResolvedValue({
      slug: "bram",
      name: "Bram",
      active: true,
      level: 1,
      hp_current: 12,
      hp_max: 12,
      stats: {},
      resources: {},
      statuses: [],
      inventory: "",
      notes: "",
      dm_only_notes: "",
      markdown: "",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    });
    mockedApi.rollAdHocCharacter.mockResolvedValue({
      scratch_id: "scratch-1",
      kind: "pc",
      name: "Kaelen",
      system_profile_id: "generic",
      stats: { STR: 14, DEX: 12 },
      hp_current: 11,
      hp_max: 11,
      traits: ["Seafarer"],
      statuses: [],
      stat_rolls: {},
      table_rolls: [],
    });
    mockedApi.promoteAdHocCharacter.mockResolvedValue({
      kind: "pc",
      slug: "kaelen",
      name: "Kaelen",
      pc: {
        slug: "kaelen",
        name: "Kaelen",
        active: true,
        level: 1,
        hp_current: 11,
        hp_max: 11,
        stats: { STR: 14, DEX: 12 },
        resources: {},
        statuses: [],
        inventory: "",
        notes: "",
        dm_only_notes: "",
        markdown: "",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      npc: null,
    });

    render(<SessionView detail={SESSION_ZERO} ctx={CTX} />);

    await waitFor(() => {
      expect(screen.getByText("Lyra")).toBeInTheDocument();
    });

    // Create PC inline
    await user.type(screen.getByLabelText(/pc name/i), "Bram");
    await user.clear(screen.getByLabelText(/max hp/i));
    await user.type(screen.getByLabelText(/max hp/i), "12");
    await user.click(screen.getByRole("button", { name: /add pc/i }));

    await waitFor(() => {
      expect(mockedApi.createPC).toHaveBeenCalledWith(
        "iron-reach",
        expect.objectContaining({
          name: "Bram",
          active: true,
          level: 1,
          hp_max: 12,
          hp_current: 12,
        })
      );
    });
    expect(screen.getByText("Bram")).toBeInTheDocument();

    // Roll Random PC and save
    await user.click(screen.getByRole("button", { name: /roll random pc/i }));

    await waitFor(() => {
      expect(mockedApi.rollAdHocCharacter).toHaveBeenCalledWith("iron-reach", {
        kind: "pc",
      });
    });
    expect(screen.getByText("Kaelen")).toBeInTheDocument();
    expect(screen.getByText(/STR: 14/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /save rolled pc/i }));

    await waitFor(() => {
      expect(mockedApi.promoteAdHocCharacter).toHaveBeenCalledWith(
        "iron-reach",
        expect.objectContaining({
          kind: "pc",
          name: "Kaelen",
          hp_current: 11,
          hp_max: 11,
          stats: { STR: 14, DEX: 12 },
        })
      );
    });
  });
});
