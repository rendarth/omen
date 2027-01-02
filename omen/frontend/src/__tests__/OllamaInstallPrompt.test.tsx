import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import {
  OLLAMA_PROMPT_DISMISSED_KEY,
  OllamaInstallPrompt,
} from "../workspace/OllamaInstallPrompt";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    getOllamaStatus: vi.fn(),
    listOllamaModels: vi.fn(),
    pullOllamaModel: vi.fn(),
  };
});

describe("OllamaInstallPrompt", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it("stays hidden when disabled (before initial setup)", () => {
    vi.mocked(api.getOllamaStatus).mockResolvedValue({
      available: true,
      base_url: "http://ollama:11434",
    });
    const { container } = render(
      <OllamaInstallPrompt enabled={false} onOpenOllama={vi.fn()} />
    );
    expect(container.firstChild).toBeNull();
    expect(api.getOllamaStatus).not.toHaveBeenCalled();
  });

  it("stays hidden when Ollama is unreachable", async () => {
    vi.mocked(api.getOllamaStatus).mockResolvedValue({
      available: false,
      base_url: "http://ollama:11434",
    });
    const { container } = render(
      <OllamaInstallPrompt enabled={true} onOpenOllama={vi.fn()} />
    );
    await waitFor(() => expect(api.getOllamaStatus).toHaveBeenCalled());
    expect(container.firstChild).toBeNull();
  });

  it("stays hidden when HammerAI/rocinante-v1.1:latest is already installed", async () => {
    vi.mocked(api.getOllamaStatus).mockResolvedValue({
      available: true,
      base_url: "http://ollama:11434",
    });
    vi.mocked(api.listOllamaModels).mockResolvedValue([
      {
        name: "hammerai/rocinante-v1.1:latest",
        size: 7_000_000_000,
        digest: "sha256:abc",
      },
    ]);
    const { container } = render(
      <OllamaInstallPrompt enabled={true} onOpenOllama={vi.fn()} />
    );
    await waitFor(() => expect(api.listOllamaModels).toHaveBeenCalled());
    expect(container.firstChild).toBeNull();
  });

  it("prompts to install HammerAI/rocinante-v1.1:latest and pulls it on click", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getOllamaStatus).mockResolvedValue({
      available: true,
      base_url: "http://ollama:11434",
    });
    vi.mocked(api.listOllamaModels).mockResolvedValue([]);
    vi.mocked(api.pullOllamaModel).mockImplementation(async (_model, onProgress) => {
      onProgress?.({ status: "downloading", completed: 50, total: 100 });
      onProgress?.({ status: "success", done: true });
    });

    render(<OllamaInstallPrompt enabled={true} onOpenOllama={vi.fn()} />);

    const installBtn = await screen.findByRole("button", {
      name: /Install HammerAI\/rocinante-v1\.1:latest/i,
    });
    await user.click(installBtn);

    expect(api.pullOllamaModel).toHaveBeenCalledWith(
      "HammerAI/rocinante-v1.1:latest",
      expect.any(Function)
    );
    expect(
      await screen.findByText(/HammerAI\/rocinante-v1\.1:latest is ready in Ollama/i)
    ).toBeInTheDocument();
    expect(window.localStorage.getItem(OLLAMA_PROMPT_DISMISSED_KEY)).toBe("1");
  });

  it("persists dismissal when closed", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getOllamaStatus).mockResolvedValue({
      available: true,
      base_url: "http://ollama:11434",
    });
    vi.mocked(api.listOllamaModels).mockResolvedValue([]);

    render(<OllamaInstallPrompt enabled={true} onOpenOllama={vi.fn()} />);

    const dismissBtn = await screen.findByRole("button", {
      name: /Dismiss Ollama install prompt/i,
    });
    await user.click(dismissBtn);

    expect(
      screen.queryByRole("button", { name: /Install HammerAI\/rocinante-v1\.1:latest/i })
    ).not.toBeInTheDocument();
    expect(window.localStorage.getItem(OLLAMA_PROMPT_DISMISSED_KEY)).toBe("1");
  });
});
