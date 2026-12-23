import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { SettingsPanel } from "../SettingsPanel";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    getCredentials: vi.fn(),
    updateCredential: vi.fn(),
    testCredential: vi.fn(),
    getLlmConfig: vi.fn(),
    updateLlmConfig: vi.fn(),
    getTtsConfig: vi.fn(),
    updateTtsConfig: vi.fn(),
    clearTtsConfig: vi.fn(),
  };
});

function defaultLlmConfig(
  overrides: Partial<api.LLMConfigResponse> = {}
): api.LLMConfigResponse {
  return {
    mode: "cloud",
    api_base: null,
    ollama_base_url: "http://localhost:11434",
    presets: {
      npc_dialogue: {
        cloud: "openai/gpt-4o-mini",
        local: "ollama/llama3.2",
        alternatives: [],
      },
      synthesis: {
        cloud: "openai/gpt-4o",
        local: "ollama/qwen2.5:14b",
        alternatives: [],
      },
      embeddings: {
        cloud: "openai/text-embedding-3-small",
        local: "ollama/nomic-embed-text",
        alternatives: [],
      },
    },
    global_overrides: {},
    profile_overrides: {},
    ...overrides,
  };
}

function defaultTtsConfig(
  overrides: Partial<api.TTSConfigResponse> = {}
): api.TTSConfigResponse {
  return {
    local_tts_url: "http://localhost:8000",
    local_tts_url_source: "unset",
    piper_model: "en_US-lessac-medium",
    piper_model_source: "unset",
    ...overrides,
  };
}

describe("SettingsPanel (Settings Ledger)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    vi.mocked(api.getCredentials).mockResolvedValue({
      providers: {
        openai: true,
        anthropic: false,
        "google-gemini": false,
        "custom-openai-compatible": false,
        elevenlabs: false,
      },
      api_bases: {},
    });
    vi.mocked(api.getLlmConfig).mockResolvedValue(defaultLlmConfig());
    vi.mocked(api.getTtsConfig).mockResolvedValue(defaultTtsConfig());
  });

  it("renders a sub-navigation rail for Providers & Keys, LLM & Ollama, Voice & TTS, and Plugins", async () => {
    render(<SettingsPanel />);

    const nav = await screen.findByRole("navigation", {
      name: /settings sections/i,
    });
    expect(within(nav).getByRole("button", { name: /providers & keys/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /llm & ollama/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /voice & tts/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /plugins/i })).toBeInTheDocument();

    // Default section is Providers & Keys with no Save button
    expect(screen.getByRole("heading", { name: /providers & keys/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^save$/i })).not.toBeInTheDocument();
  });

  it("auto-saves a provider API key on blur or Enter with visible saved feedback", async () => {
    vi.mocked(api.updateCredential).mockResolvedValue({
      providers: {
        openai: true,
        anthropic: true,
        "google-gemini": false,
        "custom-openai-compatible": false,
        elevenlabs: false,
      },
      api_bases: {},
    });

    render(<SettingsPanel />);
    const anthropicInput = await screen.findByLabelText(/anthropic api key/i);

    fireEvent.change(anthropicInput, { target: { value: "sk-ant-test-9999" } });
    fireEvent.blur(anthropicInput);

    await waitFor(() => {
      expect(api.updateCredential).toHaveBeenCalledWith(
        "anthropic",
        "sk-ant-test-9999",
        undefined
      );
    });
    expect(await screen.findByText(/saved/i)).toBeInTheDocument();
  });

  it("auto-saves custom OpenAI-compatible API base on Enter without clearing key", async () => {
    vi.mocked(api.getCredentials).mockResolvedValue({
      providers: {
        openai: false,
        anthropic: false,
        "google-gemini": false,
        "custom-openai-compatible": true,
        elevenlabs: false,
      },
      api_bases: {
        "custom-openai-compatible": "https://old.example/v1",
      },
    });
    vi.mocked(api.updateCredential).mockResolvedValue({
      providers: {
        openai: false,
        anthropic: false,
        "google-gemini": false,
        "custom-openai-compatible": true,
        elevenlabs: false,
      },
      api_bases: {
        "custom-openai-compatible": "https://new.example/v1",
      },
    });

    render(<SettingsPanel />);
    const baseInput = await screen.findByLabelText(/custom openai-compatible api base url/i);
    fireEvent.change(baseInput, { target: { value: "https://new.example/v1" } });
    fireEvent.keyDown(baseInput, { key: "Enter" });

    await waitFor(() => {
      expect(api.updateCredential).toHaveBeenCalledWith(
        "custom-openai-compatible",
        undefined,
        "https://new.example/v1"
      );
    });
  });

  it("requires modal confirmation before clearing a configured provider key", async () => {
    vi.mocked(api.updateCredential).mockResolvedValue({
      providers: {
        openai: false,
        anthropic: false,
        "google-gemini": false,
        "custom-openai-compatible": false,
        elevenlabs: false,
      },
      api_bases: {},
    });

    render(<SettingsPanel />);
    const clearBtn = await screen.findByRole("button", {
      name: /clear openai key/i,
    });
    fireEvent.click(clearBtn);

    // Must not clear yet — modal confirmation required
    expect(api.updateCredential).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /clear key/i }));

    await waitFor(() => {
      expect(api.updateCredential).toHaveBeenCalledWith("openai", "", undefined);
    });
  });

  it("tests a provider connection and displays inline status", async () => {
    vi.mocked(api.testCredential).mockResolvedValue({
      provider: "openai",
      ok: true,
      detail: "ok",
    });

    render(<SettingsPanel />);
    const testBtn = await screen.findByRole("button", {
      name: /test openai connection/i,
    });
    fireEvent.click(testBtn);

    expect(await screen.findByText(/connection ok\./i)).toBeInTheDocument();
  });

  it("auto-saves LLM routing mode immediately on toggle and tier overrides on blur/Enter", async () => {
    vi.mocked(api.updateLlmConfig).mockResolvedValue(
      defaultLlmConfig({
        mode: "local",
      })
    );

    render(<SettingsPanel />);
    const nav = await screen.findByRole("navigation", { name: /settings sections/i });
    fireEvent.click(within(nav).getByRole("button", { name: /llm & ollama/i }));

    const localBtn = await screen.findByRole("radio", { name: /local/i });
    fireEvent.click(localBtn);

    await waitFor(() => {
      expect(api.updateLlmConfig).toHaveBeenCalledWith({
        mode: "local",
        global_overrides: {
          npc_dialogue: "",
          synthesis: "",
          embeddings: "",
        },
      });
    });

    vi.mocked(api.updateLlmConfig).mockResolvedValue(
      defaultLlmConfig({
        mode: "local",
        global_overrides: { npc_dialogue: "ollama/llama3.2" },
      })
    );
    const npcInput = screen.getByLabelText(/npc dialogue/i);
    fireEvent.change(npcInput, { target: { value: "ollama/llama3.2" } });
    fireEvent.keyDown(npcInput, { key: "Enter" });

    await waitFor(() => {
      expect(api.updateLlmConfig).toHaveBeenCalledWith({
        mode: "local",
        global_overrides: {
          npc_dialogue: "ollama/llama3.2",
          synthesis: "",
          embeddings: "",
        },
      });
    });
  });

  it("auto-saves Ollama base URL on blur and requires modal confirmation to reset LLM/Ollama", async () => {
    vi.mocked(api.updateLlmConfig).mockResolvedValue(
      defaultLlmConfig({
        ollama_base_url: "http://10.0.0.5:11434",
      })
    );

    render(<SettingsPanel />);
    const nav = await screen.findByRole("navigation", { name: /settings sections/i });
    fireEvent.click(within(nav).getByRole("button", { name: /llm & ollama/i }));

    const ollamaInput = await screen.findByLabelText(/ollama base url/i);
    fireEvent.change(ollamaInput, { target: { value: "http://10.0.0.5:11434" } });
    fireEvent.blur(ollamaInput);

    await waitFor(() => {
      expect(api.updateLlmConfig).toHaveBeenCalledWith({
        ollama_base_url: "http://10.0.0.5:11434",
      });
    });

    vi.mocked(api.updateLlmConfig).mockClear();
    vi.mocked(api.updateLlmConfig).mockResolvedValue(defaultLlmConfig());

    fireEvent.click(screen.getByRole("button", { name: /reset llm settings/i }));
    expect(api.updateLlmConfig).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /reset/i }));

    await waitFor(() => {
      expect(api.updateLlmConfig).toHaveBeenCalledWith({
        mode: null,
        global_overrides: null,
      });
    });
  });

  it("auto-saves Voice & TTS fields on blur/Enter and requires modal confirmation to reset", async () => {
    vi.mocked(api.updateTtsConfig).mockResolvedValue(
      defaultTtsConfig({
        local_tts_url: "http://10.0.0.8:8000",
        local_tts_url_source: "gui",
      })
    );
    vi.mocked(api.clearTtsConfig).mockResolvedValue(defaultTtsConfig());

    render(<SettingsPanel />);
    const nav = await screen.findByRole("navigation", { name: /settings sections/i });
    fireEvent.click(within(nav).getByRole("button", { name: /voice & tts/i }));

    const urlInput = await screen.findByLabelText(/local tts url/i);
    fireEvent.change(urlInput, { target: { value: "http://10.0.0.8:8000" } });
    fireEvent.blur(urlInput);

    await waitFor(() => {
      expect(api.updateTtsConfig).toHaveBeenCalledWith({
        local_tts_url: "http://10.0.0.8:8000",
        piper_model: "en_US-lessac-medium",
      });
    });

    fireEvent.click(screen.getByRole("button", { name: /reset voice & tts/i }));
    expect(api.clearTtsConfig).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /reset/i }));

    await waitFor(() => {
      expect(api.clearTtsConfig).toHaveBeenCalledTimes(1);
    });
  });

  it("renders inline expandable Plugin Manifest settings with auto-save and zero nested modals", async () => {
    render(<SettingsPanel />);
    const nav = await screen.findByRole("navigation", { name: /settings sections/i });
    fireEvent.click(within(nav).getByRole("button", { name: /plugins/i }));

    expect(
      await screen.findByRole("heading", { name: /plugins/i })
    ).toBeInTheDocument();

    // Plugins default to disabled; global enable/disable switch auto-saves immediately
    const switches = screen.getAllByRole("switch");
    expect(switches.length).toBeGreaterThan(0);
    const firstSwitch = switches[0];
    expect(firstSwitch).toHaveAttribute("aria-checked", "false");
    fireEvent.click(firstSwitch);
    expect(firstSwitch).toHaveAttribute("aria-checked", "true");
    expect(await screen.findByText(/saved/i)).toBeInTheDocument();

    // Expand inline manifest settings without opening any modal
    const configureButtons = screen.getAllByRole("button", {
      name: /configure/i,
    });
    fireEvent.click(configureButtons[0]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Secret field accepts input in-session without persisting plaintext to localStorage
    const secretInputs = screen.getAllByPlaceholderText(/enter secret|••••/i);
    expect(secretInputs.length).toBeGreaterThan(0);
    fireEvent.change(secretInputs[0], { target: { value: "plg-secret-42" } });
    fireEvent.keyDown(secretInputs[0], { key: "Enter" });
    expect(await screen.findByText(/saved/i)).toBeInTheDocument();
    expect(window.localStorage.getItem("omen.settings.plugins.v1") ?? "").not.toContain(
      "plg-secret-42"
    );
  });
});
