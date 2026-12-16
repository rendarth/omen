import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SessionView } from "../entities/EntityDetails";
import { TerminologyContext, resolveTerms } from "../terminology";
import * as api from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    getCampaign: vi.fn(),
    getEffectiveLlmConfig: vi.fn(),
    getCredentials: vi.fn(),
    listOllamaModels: vi.fn(),
    generateNextSession: vi.fn(),
  };
});

const CAMPAIGN: api.CampaignDetail = {
  slug: "ironlands",
  name: "Ironlands",
  description: "Cold frontier",
  system_profile: "generic",
  created_at: "2026-01-01T00:00:00Z",
  markdown: "---\nname: Ironlands\n---",
};

const SESSION: api.SessionDetail = {
  slug: "winter-watch",
  title: "Winter Watch",
  session_number: 1,
  visibility: "public",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  prep: "The gate holds.",
  play_log: "The party defended the gate.",
  recap: "The gate holds, but at a cost.",
  dm_only_notes: "",
  markdown: "# Winter Watch",
};

const ctx = {
  campaignSlug: "ironlands",
  labels: {
    sessions: { singular: "Session", plural: "Sessions" },
    npcs: { singular: "NPC", plural: "NPCs" },
    "plot-threads": { singular: "Plot Thread", plural: "Plot Threads" },
  },
  voiceProviders: ["local"],
};

const LLM_CONFIG: api.EffectiveLLMConfig = {
  system_profile: "generic",
  mode: "cloud",
  api_base: null,
  npc_dialogue: "anthropic/claude-sonnet-4-20250514",
  synthesis: "anthropic/claude-sonnet-4-20250514",
  embeddings: "text-embedding-3-small",
};

function renderView(overrides: Partial<Parameters<typeof SessionView>[0]> = {}) {
  return render(<SessionView detail={SESSION} ctx={ctx} {...overrides} />);
}

async function openGenerateDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /generate next session/i }));
}

describe("SessionView generate next session", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.getCampaign).mockResolvedValue(CAMPAIGN);
    vi.mocked(api.getEffectiveLlmConfig).mockResolvedValue(LLM_CONFIG);
    vi.mocked(api.getCredentials).mockResolvedValue({
      providers: { openai: true, anthropic: true },
    });
    vi.mocked(api.listOllamaModels).mockResolvedValue([
      { name: "qwen2.5:14b", size: 1000, digest: null },
    ]);
    vi.mocked(api.generateNextSession).mockResolvedValue({
      ...SESSION,
      slug: "session-2",
      title: "Session 2",
      session_number: 2,
      prep: "Recover the stolen crown.",
    });
  });

  it("defaults the model selector to the configured synthesis model", async () => {
    const user = userEvent.setup();
    renderView();
    await openGenerateDialog(user);
    await waitFor(() =>
      expect(screen.getByLabelText(/model/i)).toHaveValue(
        "anthropic/claude-sonnet-4-20250514"
      )
    );
    expect(api.getCampaign).toHaveBeenCalledWith("ironlands");
    expect(api.getEffectiveLlmConfig).toHaveBeenCalledWith("generic");
  });

  it("generates the next session and notifies the workspace", async () => {
    const user = userEvent.setup();
    const onGenerate = vi.fn();
    renderView({ onGenerateNextSession: onGenerate });
    await openGenerateDialog(user);
    await waitFor(() =>
      expect(screen.getByLabelText(/model/i)).toHaveValue(
        "anthropic/claude-sonnet-4-20250514"
      )
    );
    await user.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() =>
      expect(api.generateNextSession).toHaveBeenCalledWith("ironlands", {
        previous_session_slug: "winter-watch",
        model: "anthropic/claude-sonnet-4-20250514",
        instructions: "",
      })
    );
    expect(onGenerate).toHaveBeenCalledWith(
      expect.objectContaining({ slug: "session-2", title: "Session 2" })
    );
  });

  it("applies a different configured model and the steering prompt", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getEffectiveLlmConfig).mockResolvedValue({
      ...LLM_CONFIG,
      synthesis: "ollama/qwen2.5:14b",
    });
    renderView();
    await openGenerateDialog(user);
    await waitFor(() =>
      expect(screen.getByLabelText(/model/i)).toHaveValue("ollama/qwen2.5:14b")
    );
    await user.type(
      screen.getByLabelText(/steering prompt/i),
      "Focus on the thieves' guild ambush."
    );
    await user.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() =>
      expect(api.generateNextSession).toHaveBeenCalledWith("ironlands", {
        previous_session_slug: "winter-watch",
        model: "ollama/qwen2.5:14b",
        instructions: "Focus on the thieves' guild ambush.",
      })
    );
  });

  it("populates the model selector with available models and allows choosing a different one", async () => {
    const user = userEvent.setup();
    renderView();
    await openGenerateDialog(user);

    const select = screen.getByLabelText(/model/i);
    await waitFor(() =>
      expect(select).toHaveValue("anthropic/claude-sonnet-4-20250514")
    );

    const options = Array.from(
      select.querySelectorAll("option"),
      (o) => o.value
    );
    expect(options).toContain("anthropic/claude-sonnet-4-20250514");
    expect(options).toContain("openai/gpt-4o");
    expect(options).toContain("ollama/qwen2.5:14b");

    await user.selectOptions(select, "ollama/qwen2.5:14b");
    await user.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() =>
      expect(api.generateNextSession).toHaveBeenCalledWith("ironlands", {
        previous_session_slug: "winter-watch",
        model: "ollama/qwen2.5:14b",
        instructions: "",
      })
    );
  });

  it("renders generator copy using the active system profile glossary terms", async () => {
    const user = userEvent.setup();
    const customTerms = resolveTerms({
      session: "Case",
      plot_threads: "Leads",
    });
    render(
      <TerminologyContext.Provider value={customTerms}>
        <SessionView detail={SESSION} ctx={ctx} />
      </TerminologyContext.Provider>
    );

    await user.click(
      screen.getByRole("button", { name: /generate next case/i })
    );

    expect(
      screen.getByText(/from the previous Case and active Leads/i)
    ).toBeInTheDocument();
  });
});
