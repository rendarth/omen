import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SettingsPanel } from "../SettingsPanel";
import * as api from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    getCredentials: vi.fn(),
    updateCredential: vi.fn(),
    clearCredential: vi.fn(),
    testCredential: vi.fn(),
    getLlmConfig: vi.fn(),
    updateLlmConfig: vi.fn(),
    getTtsConfig: vi.fn(),
    updateTtsConfig: vi.fn(),
    clearTtsConfig: vi.fn(),
  };
});

function renderPanel() {
  return render(<SettingsPanel />);
}

function openaiCard() {
  return screen.getByText("OpenAI").closest("article")!;
}

describe("SettingsPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.getCredentials).mockResolvedValue({
      providers: {
        openai: false,
        anthropic: false,
        openrouter: false,
        gemini: false,
        "custom-openai-compatible": false,
        elevenlabs: false,
      },
    });
    vi.mocked(api.getLlmConfig).mockResolvedValue({
      mode: "cloud",
      api_base: null,
      ollama_base_url: "http://localhost:11434",
      presets: {
        npc_dialogue: {
          cloud: "anthropic/claude-3-5-haiku-latest",
          local: "ollama/llama3.2:3b",
          alternatives: [],
        },
        synthesis: {
          cloud: "anthropic/claude-sonnet-4-20250514",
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
    });
    vi.mocked(api.getTtsConfig).mockResolvedValue({
      local_tts_url: null,
      piper_model: null,
      local_tts_url_source: "unset",
      piper_model_source: "unset",
    });
  });

  it("renders one card per provider and loads masked status", async () => {
    vi.mocked(api.getCredentials).mockResolvedValue({
      providers: { openai: true, elevenlabs: false },
    });
    renderPanel();
    await waitFor(() => expect(screen.getByText("OpenAI")).toBeTruthy());
    await waitFor(() =>
      expect(screen.getAllByText(/Configured/i).length).toBe(1)
    );
    await waitFor(() =>
      expect(screen.getAllByText(/Not set/i).length).toBe(5)
    );
    expect(api.getCredentials).toHaveBeenCalledTimes(1);
  });

  it("updates a provider key and reports it as configured", async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateCredential).mockResolvedValue({
      providers: { openai: true },
    });
    renderPanel();
    await waitFor(() => expect(screen.getByText("OpenAI")).toBeTruthy());

    const card = openaiCard();
    // "Add key" button is the second button in the card (after Test Connection).
    // With an empty draft it initially renders "Clear key"; typing flips it to
    // "Save key".
    await user.click(
      within(card).getByRole("button", { name: /Add key/i })
    );
    await user.type(within(card).getByPlaceholderText("API key"), "sk-test123");
    await waitFor(() =>
      expect(within(card).getByRole("button", { name: /Save key/i })).toBeTruthy()
    );
    await user.click(
      within(card).getByRole("button", { name: /Save key/i })
    );

    await waitFor(() =>
      expect(api.updateCredential).toHaveBeenCalledWith("openai", "sk-test123")
    );
  });

  it("clears a key when saving an empty draft", async () => {
    vi.mocked(api.getCredentials).mockResolvedValue({
      providers: { openai: true },
    });
    vi.mocked(api.updateCredential).mockResolvedValue({
      providers: { openai: false },
    });
    const user = userEvent.setup();
    renderPanel();
    await waitFor(() => expect(screen.getByText(/Configured/i)).toBeTruthy());
    const card = openaiCard();
    await user.click(within(card).getByRole("button", { name: /Edit key/i }));
    await waitFor(() =>
      expect(within(card).getByRole("button", { name: /Clear key/i })).toBeTruthy()
    );
    await user.type(within(card).getByPlaceholderText("API key"), "   ");
    await user.click(
      within(card).getByRole("button", { name: /Clear key/i })
    );

    await waitFor(() =>
      expect(api.updateCredential).toHaveBeenCalledWith("openai", null)
    );
  });

  it("tests a connection and reports success", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getCredentials).mockResolvedValue({
      providers: { openai: true },
    });
    vi.mocked(api.testCredential).mockResolvedValue({
      ok: true,
      provider: "openai",
      detail: null,
    });
    renderPanel();
    await waitFor(() => expect(screen.getByText("OpenAI")).toBeTruthy());
    const card = openaiCard();
    await user.click(
      within(card).getByRole("button", { name: /Test Connection/i })
    );
    await waitFor(() =>
      expect(api.testCredential).toHaveBeenCalledWith("openai")
    );
    await waitFor(() => expect(screen.getByText(/Connection OK/i)).toBeTruthy());
  });

  it("allows configuring api_base for Custom OpenAI-compatible and testing the connection", async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateCredential).mockResolvedValue({
      providers: { "custom-openai-compatible": true },
      api_bases: { "custom-openai-compatible": "https://proxy.example.com/v1" },
    });
    vi.mocked(api.testCredential).mockResolvedValue({
      ok: true,
      provider: "custom-openai-compatible",
      detail: null,
    });
    renderPanel();
    await waitFor(() =>
      expect(screen.getByText("Custom OpenAI-compatible")).toBeTruthy()
    );

    const card = screen.getByText("Custom OpenAI-compatible").closest("article")!;
    await user.click(within(card).getByRole("button", { name: /Add key/i }));
    await user.type(within(card).getByPlaceholderText("API key"), "sk-custom");
    await user.type(
      within(card).getByPlaceholderText(/https:\/\/api\.example\.com\/v1/i),
      "https://proxy.example.com/v1"
    );
    await user.click(within(card).getByRole("button", { name: /Save key/i }));

    await waitFor(() =>
      expect(api.updateCredential).toHaveBeenCalledWith(
        "custom-openai-compatible",
        "sk-custom",
        "https://proxy.example.com/v1"
      )
    );
    await waitFor(() =>
      expect(within(card).getByText("https://proxy.example.com/v1")).toBeTruthy()
    );

    await user.click(
      within(card).getByRole("button", { name: /Test Connection/i })
    );
    await waitFor(() =>
      expect(api.testCredential).toHaveBeenCalledWith("custom-openai-compatible")
    );
    await waitFor(() =>
      expect(within(card).getByText(/Connection OK/i)).toBeTruthy()
    );
  });

  it("uses theme CSS custom properties instead of hardcoded #22c55e", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getCredentials).mockResolvedValue({
      providers: { openai: true },
    });
    vi.mocked(api.testCredential).mockResolvedValue({
      ok: true,
      provider: "openai",
      detail: null,
    });
    renderPanel();
    await waitFor(() => expect(screen.getByText("OpenAI")).toBeTruthy());

    const card = openaiCard();
    const badge = within(card).getByText(/Configured/i);
    expect(badge.getAttribute("style")).toContain("var(--success)");
    expect(badge.getAttribute("style")).not.toContain("#22c55e");

    await user.click(
      within(card).getByRole("button", { name: /Test Connection/i })
    );
    const okMsg = await within(card).findByText(/Connection OK/i);
    expect(okMsg.getAttribute("style")).toContain("var(--success)");
    expect(okMsg.getAttribute("style")).not.toContain("#22c55e");
  });

  it("updates custom-openai-compatible api_base without clearing key, and Clear key removes both", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getCredentials).mockResolvedValue({
      providers: { "custom-openai-compatible": true },
      api_bases: { "custom-openai-compatible": "https://one.example.com/v1" },
    });
    vi.mocked(api.updateCredential)
      .mockResolvedValueOnce({
        providers: { "custom-openai-compatible": true },
        api_bases: { "custom-openai-compatible": "https://two.example.com/v1" },
      })
      .mockResolvedValueOnce({
        providers: { "custom-openai-compatible": false },
        api_bases: {},
      });

    renderPanel();
    await waitFor(() =>
      expect(screen.getByText("Custom OpenAI-compatible")).toBeTruthy()
    );

    const card = screen.getByText("Custom OpenAI-compatible").closest("article")!;
    await user.click(within(card).getByRole("button", { name: /Edit key/i }));
    const baseInput = within(card).getByPlaceholderText(
      /https:\/\/api\.example\.com\/v1/i
    );
    await user.clear(baseInput);
    await user.type(baseInput, "https://two.example.com/v1");
    await user.click(within(card).getByRole("button", { name: /Save key/i }));

    await waitFor(() =>
      expect(api.updateCredential).toHaveBeenNthCalledWith(
        1,
        "custom-openai-compatible",
        undefined,
        "https://two.example.com/v1"
      )
    );

    await user.click(within(card).getByRole("button", { name: /Edit key/i }));
    await user.click(within(card).getByRole("button", { name: /Clear key/i }));

    await waitFor(() =>
      expect(api.updateCredential).toHaveBeenNthCalledWith(
        2,
        "custom-openai-compatible",
        null,
        null
      )
    );
  });

  it("organizes the Settings page into four clear sections", async () => {
    renderPanel();
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /^API Keys$/i })).toBeTruthy()
    );
    expect(screen.getByRole("heading", { name: /^LLM & Models$/i })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /^Ollama & Local$/i })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /^TTS$/i })).toBeTruthy();
  });

  it("loads LLM & Models settings and saves cloud/local mode and per-tier default models", async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateLlmConfig).mockResolvedValue({
      mode: "local",
      api_base: null,
      ollama_base_url: "http://localhost:11434",
      presets: {
        npc_dialogue: {
          cloud: "anthropic/claude-3-5-haiku-latest",
          local: "ollama/llama3.2:3b",
          alternatives: [],
        },
        synthesis: {
          cloud: "anthropic/claude-sonnet-4-20250514",
          local: "ollama/qwen2.5:14b",
          alternatives: [],
        },
        embeddings: {
          cloud: "openai/text-embedding-3-small",
          local: "ollama/nomic-embed-text",
          alternatives: [],
        },
      },
      global_overrides: {
        npc_dialogue: "ollama/mistral:7b",
        synthesis: "ollama/qwen2.5:32b",
        embeddings: "ollama/mxbai-embed-large",
      },
      profile_overrides: {},
    });

    renderPanel();
    await waitFor(() => expect(api.getLlmConfig).toHaveBeenCalledTimes(1));

    const llmSection = screen
      .getByRole("heading", { name: /^LLM & Models$/i })
      .closest("section")!;

    await user.click(within(llmSection).getByRole("radio", { name: /Local/i }));
    await user.type(
      within(llmSection).getByLabelText(/NPC Dialogue/i),
      "ollama/mistral:7b"
    );
    await user.type(
      within(llmSection).getByLabelText(/DM Synthesis/i),
      "ollama/qwen2.5:32b"
    );
    await user.type(
      within(llmSection).getByLabelText(/Embeddings/i),
      "ollama/mxbai-embed-large"
    );
    await user.click(
      within(llmSection).getByRole("button", { name: /Save LLM settings/i })
    );

    await waitFor(() =>
      expect(api.updateLlmConfig).toHaveBeenCalledWith({
        mode: "local",
        global_overrides: {
          npc_dialogue: "ollama/mistral:7b",
          synthesis: "ollama/qwen2.5:32b",
          embeddings: "ollama/mxbai-embed-large",
        },
      })
    );
  });

  it("resets LLM & Models overrides and mode back to fallback", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getLlmConfig).mockResolvedValue({
      mode: "local",
      api_base: null,
      ollama_base_url: "http://localhost:11434",
      presets: {
        npc_dialogue: {
          cloud: "anthropic/claude-3-5-haiku-latest",
          local: "ollama/llama3.2:3b",
          alternatives: [],
        },
        synthesis: {
          cloud: "anthropic/claude-sonnet-4-20250514",
          local: "ollama/qwen2.5:14b",
          alternatives: [],
        },
        embeddings: {
          cloud: "openai/text-embedding-3-small",
          local: "ollama/nomic-embed-text",
          alternatives: [],
        },
      },
      global_overrides: {
        npc_dialogue: "ollama/mistral:7b",
      },
      profile_overrides: {},
    });
    vi.mocked(api.updateLlmConfig).mockResolvedValue({
      mode: "cloud",
      api_base: null,
      ollama_base_url: "http://localhost:11434",
      presets: {
        npc_dialogue: {
          cloud: "anthropic/claude-3-5-haiku-latest",
          local: "ollama/llama3.2:3b",
          alternatives: [],
        },
        synthesis: {
          cloud: "anthropic/claude-sonnet-4-20250514",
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
    });

    renderPanel();
    await waitFor(() => expect(api.getLlmConfig).toHaveBeenCalledTimes(1));

    const llmSection = screen
      .getByRole("heading", { name: /^LLM & Models$/i })
      .closest("section")!;
    expect(
      (within(llmSection).getByLabelText(/NPC Dialogue/i) as HTMLInputElement)
        .value
    ).toBe("ollama/mistral:7b");

    await user.click(
      within(llmSection).getByRole("button", { name: /Reset to fallback/i })
    );

    await waitFor(() =>
      expect(api.updateLlmConfig).toHaveBeenCalledWith({
        mode: null,
        global_overrides: null,
      })
    );
    await waitFor(() =>
      expect(
        (within(llmSection).getByLabelText(/NPC Dialogue/i) as HTMLInputElement)
          .value
      ).toBe("")
    );
    expect(
      (within(llmSection).getByRole("radio", { name: /Cloud/i }) as HTMLInputElement)
        .checked
    ).toBe(true);
  });

  it("loads Ollama base URL and saves an updated endpoint", async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateLlmConfig).mockResolvedValue({
      mode: "cloud",
      api_base: null,
      ollama_base_url: "http://192.168.1.50:11434",
      presets: {
        npc_dialogue: {
          cloud: "anthropic/claude-3-5-haiku-latest",
          local: "ollama/llama3.2:3b",
          alternatives: [],
        },
        synthesis: {
          cloud: "anthropic/claude-sonnet-4-20250514",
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
    });

    renderPanel();
    await waitFor(() => expect(api.getLlmConfig).toHaveBeenCalledTimes(1));

    const ollamaSection = screen
      .getByRole("heading", { name: /^Ollama & Local$/i })
      .closest("section")!;
    const urlInput = (await within(ollamaSection).findByLabelText(
      /Ollama Base URL/i
    )) as HTMLInputElement;
    await waitFor(() => expect(urlInput.value).toBe("http://localhost:11434"));

    await user.clear(urlInput);
    await user.type(urlInput, "http://192.168.1.50:11434");
    await user.click(
      within(ollamaSection).getByRole("button", { name: /Save Ollama settings/i })
    );

    await waitFor(() =>
      expect(api.updateLlmConfig).toHaveBeenCalledWith({
        ollama_base_url: "http://192.168.1.50:11434",
      })
    );
    await waitFor(() =>
      expect(within(ollamaSection).getByText(/Ollama settings saved/i)).toBeTruthy()
    );
  });

  it("resets Ollama base URL back to fallback", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getLlmConfig).mockResolvedValue({
      mode: "cloud",
      api_base: null,
      ollama_base_url: "http://custom-ollama:11434",
      presets: {
        npc_dialogue: {
          cloud: "anthropic/claude-3-5-haiku-latest",
          local: "ollama/llama3.2:3b",
          alternatives: [],
        },
        synthesis: {
          cloud: "anthropic/claude-sonnet-4-20250514",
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
    });
    vi.mocked(api.updateLlmConfig).mockResolvedValue({
      mode: "cloud",
      api_base: null,
      ollama_base_url: "http://localhost:11434",
      presets: {
        npc_dialogue: {
          cloud: "anthropic/claude-3-5-haiku-latest",
          local: "ollama/llama3.2:3b",
          alternatives: [],
        },
        synthesis: {
          cloud: "anthropic/claude-sonnet-4-20250514",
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
    });

    renderPanel();
    const ollamaSection = screen
      .getByRole("heading", { name: /^Ollama & Local$/i })
      .closest("section")!;
    const urlInput = (await within(ollamaSection).findByLabelText(
      /Ollama Base URL/i
    )) as HTMLInputElement;
    await waitFor(() =>
      expect(urlInput.value).toBe("http://custom-ollama:11434")
    );

    await user.click(
      within(ollamaSection).getByRole("button", { name: /Reset to fallback/i })
    );

    await waitFor(() =>
      expect(api.updateLlmConfig).toHaveBeenCalledWith({
        ollama_base_url: null,
      })
    );
    await waitFor(() => expect(urlInput.value).toBe("http://localhost:11434"));
    await waitFor(() =>
      expect(
        within(ollamaSection).getByText(/Ollama settings reset to fallback/i)
      ).toBeTruthy()
    );
  });

  it("loads TTS settings and saves local TTS URL and Piper model", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getTtsConfig).mockResolvedValue({
      local_tts_url: "http://env-tts:8880",
      piper_model: "/models/en_US-lessac-medium.onnx",
      local_tts_url_source: "env",
      piper_model_source: "env",
    });
    vi.mocked(api.updateTtsConfig).mockResolvedValue({
      local_tts_url: "http://localhost:8880",
      piper_model: "/models/en_US-ryan-high.onnx",
      local_tts_url_source: "gui",
      piper_model_source: "gui",
    });

    renderPanel();
    await waitFor(() => expect(api.getTtsConfig).toHaveBeenCalledTimes(1));

    const ttsSection = screen
      .getByRole("heading", { name: /^TTS$/i })
      .closest("section")!;
    const urlInput = (await within(ttsSection).findByLabelText(
      /Local TTS URL/i
    )) as HTMLInputElement;
    const modelInput = (await within(ttsSection).findByLabelText(
      /Piper Model/i
    )) as HTMLInputElement;

    expect(urlInput.value).toBe("http://env-tts:8880");
    expect(modelInput.value).toBe("/models/en_US-lessac-medium.onnx");

    await user.clear(urlInput);
    await user.type(urlInput, "http://localhost:8880");
    await user.clear(modelInput);
    await user.type(modelInput, "/models/en_US-ryan-high.onnx");
    await user.click(
      within(ttsSection).getByRole("button", { name: /Save TTS settings/i })
    );

    await waitFor(() =>
      expect(api.updateTtsConfig).toHaveBeenCalledWith({
        local_tts_url: "http://localhost:8880",
        piper_model: "/models/en_US-ryan-high.onnx",
      })
    );
    await waitFor(() =>
      expect(within(ttsSection).getByText(/TTS settings saved/i)).toBeTruthy()
    );
  });

  it("clears TTS overrides back to fallback", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getTtsConfig).mockResolvedValue({
      local_tts_url: "http://gui-tts:9001",
      piper_model: "/gui/piper.onnx",
      local_tts_url_source: "gui",
      piper_model_source: "gui",
    });
    vi.mocked(api.clearTtsConfig).mockResolvedValue({
      local_tts_url: "http://env-tts:8880",
      piper_model: null,
      local_tts_url_source: "env",
      piper_model_source: "unset",
    });

    renderPanel();
    const ttsSection = screen
      .getByRole("heading", { name: /^TTS$/i })
      .closest("section")!;
    const urlInput = (await within(ttsSection).findByLabelText(
      /Local TTS URL/i
    )) as HTMLInputElement;
    const modelInput = (await within(ttsSection).findByLabelText(
      /Piper Model/i
    )) as HTMLInputElement;

    expect(urlInput.value).toBe("http://gui-tts:9001");
    expect(modelInput.value).toBe("/gui/piper.onnx");

    await user.click(
      within(ttsSection).getByRole("button", { name: /Reset to fallback/i })
    );

    await waitFor(() => expect(api.clearTtsConfig).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(urlInput.value).toBe("http://env-tts:8880"));
    expect(modelInput.value).toBe("");
    await waitFor(() =>
      expect(
        within(ttsSection).getByText(/TTS settings reset to fallback/i)
      ).toBeTruthy()
    );
  });
});
