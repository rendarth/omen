import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { AudioDockProvider, useAudioDock } from "../audio/AudioDockContext";
import { DiceRollerProvider, useDiceRoller } from "../dice/DiceRollerContext";
import {
  FloatingDock,
  HISTORY_COLLAPSE_MS,
  HISTORY_FADE_MS,
} from "../workspace/FloatingDock";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    rollDice: vi.fn(),
    appendDiceRoll: vi.fn(),
  };
});

function SessionTargetSetter() {
  const { setActiveSession } = useDiceRoller();
  return (
    <button
      type="button"
      onClick={() =>
        setActiveSession({
          campaignSlug: "iron-reach",
          sessionSlug: "session-01",
          sessionTitle: "Session 1",
        })
      }
    >
      Attach Session
    </button>
  );
}

function AudioStatusTrigger() {
  const { setActiveSpeaker } = useAudioDock();
  return (
    <button type="button" onClick={() => setActiveSpeaker("Maren")}>
      Set Speaker
    </button>
  );
}

describe("FloatingDock", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders bottom-right Dice and Audio/TTS controls and rolls dice with crit/dropped badges", async () => {
    const user = userEvent.setup();
    vi.mocked(api.rollDice).mockResolvedValue({
      expression: "2d20kh1+5",
      total: 25,
      modifier: 5,
      label: null,
      appended_to_session: false,
      terms: [],
      rolls: [
        { sides: 20, value: 20, kept: true, dropped: false, exploded: false, is_crit: true, is_fumble: false },
        { sides: 20, value: 4, kept: false, dropped: true, exploded: false, is_crit: false, is_fumble: false },
      ],
    });

    render(
      <AudioDockProvider>
        <DiceRollerProvider>
          <FloatingDock />
        </DiceRollerProvider>
      </AudioDockProvider>
    );

    expect(
      screen.queryByRole("complementary", { name: "Dice Roller" })
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open Dice Roller" }));
    expect(
      screen.getByRole("complementary", { name: "Dice Roller" })
    ).toBeInTheDocument();

    const input = screen.getByLabelText("Dice expression");
    await user.clear(input);
    await user.type(input, "2d20kh1+5");
    await user.click(screen.getByRole("button", { name: "Roll" }));

    expect(api.rollDice).toHaveBeenCalledWith(
      expect.objectContaining({ expression: "2d20kh1+5" })
    );
    expect(screen.getByTestId("roll-total")).toHaveTextContent("25");
    const badges = screen.getAllByTestId("die-badge");
    expect(badges[0]).toHaveAttribute("data-crit", "true");
    expect(badges[1]).toHaveAttribute("data-dropped", "true");
  });

  it("auto-fades and collapses roll history after inactivity", async () => {
    vi.useFakeTimers();
    vi.mocked(api.rollDice).mockResolvedValue({
      expression: "1d20",
      total: 14,
      modifier: 0,
      label: null,
      appended_to_session: false,
      terms: [],
      rolls: [
        { sides: 20, value: 14, kept: true, dropped: false, exploded: false, is_crit: false, is_fumble: false },
      ],
    });

    render(
      <AudioDockProvider>
        <DiceRollerProvider>
          <FloatingDock />
        </DiceRollerProvider>
      </AudioDockProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Open Dice Roller" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Roll" }));
    });

    expect(screen.getByTestId("roll-history-list")).not.toHaveAttribute(
      "data-fading"
    );

    act(() => {
      vi.advanceTimersByTime(HISTORY_FADE_MS);
    });
    expect(screen.getByTestId("roll-history-list")).toHaveAttribute(
      "data-fading",
      "true"
    );

    act(() => {
      vi.advanceTimersByTime(HISTORY_COLLAPSE_MS - HISTORY_FADE_MS);
    });
    expect(screen.queryByTestId("roll-history-list")).not.toBeInTheDocument();
  });

  it("supports session auto-log and audio/TTS dock controls", async () => {
    const user = userEvent.setup();
    render(
      <AudioDockProvider>
        <DiceRollerProvider>
          <SessionTargetSetter />
          <AudioStatusTrigger />
          <FloatingDock />
        </DiceRollerProvider>
      </AudioDockProvider>
    );

    await user.click(screen.getByRole("button", { name: "Attach Session" }));
    await user.click(screen.getByRole("button", { name: "Open Dice Roller" }));
    expect(
      screen.getByText(/Auto-log to Session 1/i)
    ).toBeInTheDocument();

    // Open Audio/TTS popover
    await user.click(screen.getByRole("button", { name: "Audio Controls" }));
    expect(
      screen.getByRole("complementary", { name: "Audio Controls" })
    ).toBeInTheDocument();
    expect(screen.getByText("Audio Idle")).toBeInTheDocument();

    // Toggle mute
    await user.click(screen.getByRole("button", { name: "Mute Audio" }));
    expect(
      screen.getByRole("button", { name: "Unmute Audio" })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Set Speaker" }));
    expect(screen.getByText(/Maren/i)).toBeInTheDocument();
  });
});
