import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CampaignEntitiesPanel } from "../CampaignEntitiesPanel";
import { TerminologyContext, resolveTerms } from "../terminology";
import * as api from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    listTTSProviders: vi.fn(),
    listSessions: vi.fn(),
    getSession: vi.fn(),
    listNPCs: vi.fn(),
    listPlotThreads: vi.fn(),
    getCampaign: vi.fn(),
    getEffectiveLlmConfig: vi.fn(),
    getCredentials: vi.fn(),
    listOllamaModels: vi.fn(),
    checkSessionOffScript: vi.fn(),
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

const SESSION_SUMMARY: api.SessionSummary = {
  slug: "winter-watch",
  title: "Winter Watch",
  session_number: 1,
  visibility: "public",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const SESSION_DETAIL: api.SessionDetail = {
  ...SESSION_SUMMARY,
  prep: "The gate holds.",
  play_log: "The party defended the gate.",
  recap: "The gate holds, but at a cost.",
  dm_only_notes: "",
  markdown: "# Winter Watch",
};

const SESSION_2: api.SessionDetail = {
  ...SESSION_DETAIL,
  slug: "session-2",
  title: "Session 2",
  session_number: 2,
  prep: "Recover the stolen crown.",
};

const LLM_CONFIG: api.EffectiveLLMConfig = {
  system_profile: "generic",
  mode: "cloud",
  api_base: null,
  npc_dialogue: "anthropic/claude-sonnet-4-20250514",
  synthesis: "anthropic/claude-sonnet-4-20250514",
  embeddings: "text-embedding-3-small",
};

describe("Generate Next Session in Sessions list header", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.listTTSProviders).mockResolvedValue(["local"]);
    vi.mocked(api.listSessions).mockResolvedValue([SESSION_SUMMARY]);
    vi.mocked(api.getSession).mockResolvedValue(SESSION_DETAIL);
    vi.mocked(api.listNPCs).mockResolvedValue([]);
    vi.mocked(api.listPlotThreads).mockResolvedValue([]);
    vi.mocked(api.getCampaign).mockResolvedValue(CAMPAIGN);
    vi.mocked(api.getEffectiveLlmConfig).mockResolvedValue(LLM_CONFIG);
    vi.mocked(api.getCredentials).mockResolvedValue({
      providers: { openai: true, anthropic: true },
    });
    vi.mocked(api.listOllamaModels).mockResolvedValue([
      { name: "qwen2.5:14b", size: 1000, digest: null },
    ]);
    vi.mocked(api.checkSessionOffScript).mockResolvedValue({
      off_script: false,
      reason: "",
      diverged_beats: [],
    });
    vi.mocked(api.generateNextSession).mockResolvedValue(SESSION_2);
  });

  it("renders Generate Next Session in the Sessions list header alongside New Session and not in other tabs", async () => {
    const { rerender } = render(
      <CampaignEntitiesPanel campaignSlug="ironlands" controlledTab="sessions" />
    );
    await screen.findByRole("heading", { name: "Winter Watch" });

    const header = screen.getByRole("heading", { name: "Sessions" }).parentElement!;
    expect(
      within(header).getByRole("button", { name: /generate next session/i })
    ).toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: /new session/i })
    ).toBeInTheDocument();

    rerender(
      <CampaignEntitiesPanel campaignSlug="ironlands" controlledTab="npcs" />
    );
    await screen.findByRole("heading", { name: "NPCs" });
    expect(
      screen.queryByRole("button", { name: /generate next/i })
    ).not.toBeInTheDocument();

    rerender(
      <CampaignEntitiesPanel campaignSlug="ironlands" controlledTab="plot-threads" />
    );
    await screen.findByRole("heading", { name: "Plot Threads" });
    expect(
      screen.queryByRole("button", { name: /generate next/i })
    ).not.toBeInTheDocument();
  });

  it("defaults the model selector, allows switching models and steering prompt, and opens the generated session in edit mode", async () => {
    const user = userEvent.setup();
    render(
      <CampaignEntitiesPanel campaignSlug="ironlands" controlledTab="sessions" />
    );
    await screen.findByRole("heading", { name: "Winter Watch" });

    await user.click(
      screen.getByRole("button", { name: /generate next session/i })
    );

    const select = screen.getByLabelText(/model/i);
    await waitFor(() =>
      expect(select).toHaveValue("anthropic/claude-sonnet-4-20250514")
    );
    const options = Array.from(select.querySelectorAll("option"), (o) => o.value);
    expect(options).toContain("anthropic/claude-sonnet-4-20250514");
    expect(options).toContain("openai/gpt-4o");
    expect(options).toContain("ollama/qwen2.5:14b");

    await user.selectOptions(select, "ollama/qwen2.5:14b");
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

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /save markdown/i })
      ).toBeInTheDocument()
    );
    expect(screen.getByLabelText("Title")).toHaveValue("Session 2");
  });

  it("renders generator copy using the active system profile glossary terms", async () => {
    const user = userEvent.setup();
    const customTerms = resolveTerms({
      session: "Case",
      sessions: "Cases",
      plot_threads: "Leads",
    });
    render(
      <TerminologyContext.Provider value={customTerms}>
        <CampaignEntitiesPanel campaignSlug="ironlands" controlledTab="sessions" />
      </TerminologyContext.Provider>
    );
    await screen.findByRole("heading", { name: "Winter Watch" });

    await user.click(
      screen.getByRole("button", { name: /generate next case/i })
    );

    expect(
      screen.getByText(/from the previous Case and active Leads/i)
    ).toBeInTheDocument();
  });

  it("disables Generate Next Session when there are no sessions yet", async () => {
    vi.mocked(api.listSessions).mockResolvedValue([]);
    render(
      <CampaignEntitiesPanel campaignSlug="ironlands" controlledTab="sessions" />
    );
    await screen.findByText(/no sessions yet/i);

    expect(
      screen.getByRole("button", { name: /generate next session/i })
    ).toBeDisabled();
  });

  it("shows off-script confirmation dialog and supports confirming tangent or overriding to stay on-rail", async () => {
    vi.mocked(api.checkSessionOffScript).mockResolvedValue({
      off_script: true,
      reason: "Party sailed away from the Citadel.",
      diverged_beats: ["Enter the Citadel"],
    });
    const user = userEvent.setup();
    render(
      <CampaignEntitiesPanel campaignSlug="ironlands" controlledTab="sessions" />
    );
    await screen.findByRole("heading", { name: "Winter Watch" });

    await user.click(screen.getByRole("button", { name: /generate next session/i }));
    await user.click(screen.getByRole("button", { name: /^generate$/i }));

    const dialog = await screen.findByTestId("off-script-confirm-dialog");
    expect(dialog).toHaveTextContent(/off-script divergence detected/i);
    expect(api.generateNextSession).not.toHaveBeenCalled();

    // Override to stay on-rail
    await user.click(screen.getByRole("button", { name: /override \(stay on-rail\)/i }));
    await waitFor(() =>
      expect(api.generateNextSession).toHaveBeenCalledWith(
        "ironlands",
        expect.objectContaining({ tangent_mode: "override_on_rail" })
      )
    );
  });
});
