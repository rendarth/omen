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
});
