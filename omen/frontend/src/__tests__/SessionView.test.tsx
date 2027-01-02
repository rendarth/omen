import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionView } from "../entities/SessionFolio";
import * as api from "../api";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    updateSession: vi.fn(),
  };
});

const SESSION: api.SessionDetail = {
  slug: "winter-watch",
  title: "Winter Watch",
  session_number: 1,
  visibility: "public",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  prep: [
    "The gate holds.",
    "",
    "<!-- dm-only -->",
    "The frost giant arrives at midnight.",
    "<!-- /dm-only -->",
    "",
    "<!-- npc:mira -->",
    "Mira carries the sealed key.",
    "<!-- /npc:mira -->",
  ].join("\n"),
  play_log: "The party defended the gate.",
  recap: "The gate holds, but at a cost.",
  dm_only_notes: "",
  markdown: "# Winter Watch",
};

const ctx = {
  campaignSlug: "ironlands",
  voiceProviders: ["local"],
};

describe("SessionView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders session sections and DM Synthesis without Generate Next Session", () => {
    render(<SessionView detail={SESSION} ctx={ctx} />);

    expect(screen.getByText("The gate holds.")).toBeInTheDocument();
    expect(screen.getByText(/dm synthesis/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /generate next session/i })
    ).not.toBeInTheDocument();
  });

  it("renders dm-only and npc:<id> visibility sections as distinct Spoiler Gate blocks", () => {
    render(<SessionView detail={SESSION} ctx={ctx} />);

    const dmGate = screen.getByLabelText("DM Only Spoiler Gate");
    expect(dmGate).toHaveTextContent("The frost giant arrives at midnight.");

    const npcGate = screen.getByLabelText("Spoiler Gate, visible to mira");
    expect(npcGate).toHaveTextContent("Mira carries the sealed key.");
  });

  it("edits active session prose inline on the canvas and persists via updateSession", async () => {
    const updated: api.SessionDetail = {
      ...SESSION,
      prep: "The gate falls at dawn.",
    };
    vi.mocked(api.updateSession).mockResolvedValue(updated);
    const onDetailUpdated = vi.fn();

    render(
      <SessionView
        detail={SESSION}
        ctx={ctx}
        onDetailUpdated={onDetailUpdated}
      />
    );

    const editableRegion = screen.getByRole("button", {
      name: /edit pre-session prep inline/i,
    });
    fireEvent.click(editableRegion);

    const textarea = screen.getByRole("textbox", {
      name: /pre-session prep/i,
    });
    fireEvent.change(textarea, {
      target: { value: "The gate falls at dawn." },
    });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(api.updateSession).toHaveBeenCalledWith("ironlands", "winter-watch", {
        title: SESSION.title,
        session_number: SESSION.session_number,
        visibility: SESSION.visibility,
        prep: "The gate falls at dawn.",
        play_log: SESSION.play_log,
        recap: SESSION.recap,
        dm_only_notes: SESSION.dm_only_notes,
      });
    });
    expect(onDetailUpdated).toHaveBeenCalledWith(updated);
  });

  it("blurs inline editing on Escape without discarding draft or calling updateSession, and discards on Cancel", () => {
    render(<SessionView detail={SESSION} ctx={ctx} />);

    fireEvent.click(
      screen.getByRole("button", { name: /edit pre-session prep inline/i })
    );
    const textarea = screen.getByRole("textbox", {
      name: /pre-session prep/i,
    });
    textarea.focus();
    fireEvent.change(textarea, { target: { value: "Draft change" } });
    fireEvent.keyDown(textarea, { key: "Escape" });

    // Esc blurs the editor and preserves the draft
    expect(document.activeElement).not.toBe(textarea);
    expect(textarea).toHaveValue("Draft change");
    expect(api.updateSession).not.toHaveBeenCalled();

    // Explicit Cancel discards the draft and exits editing
    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(
      screen.queryByRole("textbox", { name: /pre-session prep/i })
    ).not.toBeInTheDocument();
  });

  it("renders the tabbed Live Reference Desk alongside the session prose canvas", () => {
    render(<SessionView detail={SESSION} ctx={ctx} />);

    expect(
      screen.getByRole("region", { name: /live reference desk/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: /cues & cast/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: /campaign brief/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: /plot threads/i })
    ).toBeInTheDocument();
  });
});
