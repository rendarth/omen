import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OllamaModelManager } from "../OllamaModelManager";
import * as api from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    getOllamaStatus: vi.fn(),
    listOllamaModels: vi.fn(),
    listOllamaPulls: vi.fn(),
    pullOllamaModel: vi.fn(),
    deleteOllamaModel: vi.fn(),
    assignOllamaTier: vi.fn(),
  };
});

const MODEL: api.OllamaModel = {
  name: "HammerAI/rocinante-v1.1:latest",
  size: 7393878016,
  digest: "sha256:abc",
};

function renderManager() {
  return render(<OllamaModelManager />);
}

function modelArticle(): HTMLElement | null {
  for (const el of screen.getAllByText("HammerAI/rocinante-v1.1:latest")) {
    const article = el.closest("article");
    if (article) return article;
  }
  return null;
}

describe("OllamaModelManager", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.getOllamaStatus).mockResolvedValue({
      available: true,
      base_url: "http://localhost:11434",
    });
    vi.mocked(api.listOllamaModels).mockResolvedValue([MODEL]);
    vi.mocked(api.listOllamaPulls).mockResolvedValue([]);
    vi.mocked(api.pullOllamaModel).mockResolvedValue(undefined);
    vi.mocked(api.deleteOllamaModel).mockResolvedValue(undefined);
    vi.mocked(api.assignOllamaTier).mockResolvedValue({
      mode: "local",
      api_base: "http://localhost:11434",
      presets: {},
      global_overrides: {
        npc_dialogue: "ollama/HammerAI/rocinante-v1.1:latest",
      },
      profile_overrides: {},
    });
  });

  it("reports Ollama unavailable when unreachable", async () => {
    vi.mocked(api.getOllamaStatus).mockResolvedValue({
      available: false,
      base_url: "http://localhost:11434",
    });
    renderManager();
    await waitFor(() =>
      expect(screen.getByText(/Ollama is not reachable/i)).toBeTruthy()
    );
  });

  it("pulls a recommended model when typed into the input", async () => {
    const user = userEvent.setup();
    vi.mocked(api.listOllamaModels).mockResolvedValue([]);
    renderManager();
    await waitFor(() => expect(screen.getByText(/No models installed/i)).toBeTruthy());
    await user.type(screen.getByPlaceholderText(/e\.g\./), "qwen2.5:14b");
    await user.click(screen.getByRole("button", { name: /Pull model/i }));
    await waitFor(() =>
      expect(api.pullOllamaModel).toHaveBeenCalledWith(
        "qwen2.5:14b",
        expect.any(Function),
        expect.any(AbortSignal)
      )
    );
  });

  it("reattaches to an active background pull on mount", async () => {
    let resolvePull!: () => void;
    let emitProgress: ((event: api.OllamaPullProgress) => void) | undefined;

    vi.mocked(api.listOllamaModels)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([MODEL]);
    vi.mocked(api.listOllamaPulls).mockResolvedValue([
      {
        model: MODEL.name,
        status: "downloading sha256:abc",
        completed: 256 * 1024 * 1024,
        total: 1024 * 1024 * 1024,
        percent: 25,
      },
    ]);
    vi.mocked(api.pullOllamaModel).mockImplementation(
      (_model, onProgress) =>
        new Promise<void>((resolve) => {
          emitProgress = onProgress;
          resolvePull = resolve;
        })
    );

    renderManager();

    await waitFor(() => {
      expect(screen.getByText(/downloading sha256:abc/i)).toBeTruthy();
      expect(screen.getByText(/25%/)).toBeTruthy();
    });
    expect(api.pullOllamaModel).toHaveBeenCalledWith(
      MODEL.name,
      expect.any(Function),
      expect.any(AbortSignal)
    );

    act(() => {
      emitProgress?.({ status: "success", done: true, model: MODEL.name });
      resolvePull();
    });

    await waitFor(() =>
      expect(screen.queryByRole("progressbar")).toBeNull()
    );
    expect(modelArticle()).not.toBeNull();
  });

  it("displays live pull progress and refreshes installed models on completion", async () => {
    const user = userEvent.setup();
    let resolvePull!: () => void;
    let emitProgress: ((event: api.OllamaPullProgress) => void) | undefined;

    vi.mocked(api.listOllamaModels)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { name: "qwen2.5:14b", size: 8_589_934_592, digest: "sha256:def" },
      ]);
    vi.mocked(api.pullOllamaModel).mockImplementation(
      (_model, onProgress) =>
        new Promise<void>((resolve) => {
          emitProgress = onProgress;
          resolvePull = resolve;
        })
    );

    renderManager();
    await waitFor(() => expect(screen.getByText(/No models installed/i)).toBeTruthy());
    await user.type(screen.getByPlaceholderText(/e\.g\./), "qwen2.5:14b");
    await user.click(screen.getByRole("button", { name: /Pull model/i }));

    await waitFor(() => expect(emitProgress).toBeDefined());
    act(() => {
      emitProgress?.({
        status: "downloading sha256:def",
        completed: 512 * 1024 * 1024,
        total: 1024 * 1024 * 1024,
        percent: 50,
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/downloading sha256:def/i)).toBeTruthy();
      expect(screen.getByText(/50%/)).toBeTruthy();
      expect(screen.getByRole("progressbar")).toBeTruthy();
    });

    act(() => {
      resolvePull();
    });

    await waitFor(() => {
      expect(screen.queryByRole("progressbar")).toBeNull();
      expect(api.listOllamaModels).toHaveBeenCalledTimes(2);
      expect(screen.getAllByText("qwen2.5:14b").length).toBeGreaterThan(0);
    });
  });

  it("surfaces upstream pull failures as a clear error state", async () => {
    const user = userEvent.setup();
    vi.mocked(api.listOllamaModels).mockResolvedValue([]);
    vi.mocked(api.pullOllamaModel).mockRejectedValue(
      new Error("pull model manifest: file does not exist")
    );

    renderManager();
    await waitFor(() => expect(screen.getByText(/No models installed/i)).toBeTruthy());
    await user.type(screen.getByPlaceholderText(/e\.g\./), "nonexistent:latest");
    await user.click(screen.getByRole("button", { name: /Pull model/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/pull model manifest: file does not exist/i)
      ).toBeTruthy();
      expect(screen.queryByRole("progressbar")).toBeNull();
    });
  });

  it("pulls the curated Rocinante RP model when selected from Curated RP models", async () => {
    const user = userEvent.setup();
    vi.mocked(api.listOllamaModels).mockResolvedValue([]);
    renderManager();
    await waitFor(() => expect(screen.getByText(/No models installed/i)).toBeTruthy());
    await user.click(
      screen.getByRole("button", { name: "HammerAI/rocinante-v1.1:latest" })
    );
    await user.click(screen.getByRole("button", { name: /Pull model/i }));
    await waitFor(() =>
      expect(api.pullOllamaModel).toHaveBeenCalledWith(
        "HammerAI/rocinante-v1.1:latest",
        expect.any(Function),
        expect.any(AbortSignal)
      )
    );
  });

  it("assigns an installed model to a tier", async () => {
    const user = userEvent.setup();
    renderManager();
    await waitFor(() => expect(modelArticle()).toBeTruthy());
    const article = modelArticle()!;
    await user.click(
      within(article).getByRole("button", { name: "NPC Dialogue" })
    );
    await waitFor(() =>
      expect(api.assignOllamaTier).toHaveBeenCalledWith(
        "npc_dialogue",
        "HammerAI/rocinante-v1.1:latest"
      )
    );
  });

  it("deletes an installed model", async () => {
    const user = userEvent.setup();
    renderManager();
    await waitFor(() => expect(modelArticle()).toBeTruthy());
    const article = modelArticle()!;
    await user.click(
      within(article).getByRole("button", { name: /Delete/i })
    );
    await waitFor(() =>
      expect(api.deleteOllamaModel).toHaveBeenCalledWith(
        "HammerAI/rocinante-v1.1:latest"
      )
    );
  });
});

describe("pullOllamaModel SSE client", () => {
  it("streams progress events and throws on upstream error event", async () => {
    const actual = await vi.importActual<typeof import("../api")>("../api");
    const encoder = new TextEncoder();
    const makeStream = (chunks: string[]) =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) {
            controller.enqueue(encoder.encode(chunk));
          }
          controller.close();
        },
      });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          makeStream([
            'data: {"status":"pulling manifest"}\n\n',
            'data: {"status":"downloading","completed":50,"total":100,"percent":50}\n\n',
            'data: {"status":"success","done":true,"model":"rocinante-12b"}\n\n',
          ]),
          { status: 200, headers: { "Content-Type": "text/event-stream" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          makeStream([
            'data: {"status":"pulling manifest"}\n\n',
            'data: {"error":"model not found"}\n\n',
          ]),
          { status: 200, headers: { "Content-Type": "text/event-stream" } }
        )
      );

    try {
      const seen: api.OllamaPullProgress[] = [];
      await actual.pullOllamaModel("rocinante-12b", (ev) => seen.push(ev));
      expect(seen.map((e) => e.status)).toEqual([
        "pulling manifest",
        "downloading",
        "success",
      ]);
      expect(seen[1].percent).toBe(50);

      await expect(actual.pullOllamaModel("bad-model")).rejects.toThrow(
        "model not found"
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
