import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as api from "../api";
import {
  DiceRollerProvider,
  useDiceRoller,
} from "../dice/DiceRollerContext";
import {
  DiceRollerDrawer,
  HISTORY_COLLAPSE_MS,
  HISTORY_FADE_MS,
} from "../dice/DiceRollerDrawer";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    rollDice: vi.fn(),
    appendDiceRoll: vi.fn(),
  };
});

const mockRollDice = vi.mocked(api.rollDice);
const mockAppendDiceRoll = vi.mocked(api.appendDiceRoll);

function SessionBinder({
  campaignSlug,
  sessionSlug,
  sessionTitle,
}: {
  campaignSlug: string;
  sessionSlug: string;
  sessionTitle: string;
}) {
  const { setActiveSession, roll } = useDiceRoller();
  return (
    <div>
      <button
        type="button"
        onClick={() =>
          setActiveSession({ campaignSlug, sessionSlug, sessionTitle })
        }
      >
        Bind Session
      </button>
      <button
        type="button"
        onClick={() =>
          void roll("1d20+3", { label: "Stealth", openDrawer: true })
        }
      >
        Sheet Stealth Roll
      </button>
    </div>
  );
}

describe("DiceRollerDrawer", () => {
  beforeEach(() => {
    mockRollDice.mockReset();
    mockAppendDiceRoll.mockReset();
  });

  it("toggles open, rolls custom notation, and displays crit/fumble/dropped die badges", async () => {
    const user = userEvent.setup();
    mockRollDice.mockResolvedValueOnce({
      expression: "2d20kh1+5",
      label: null,
      terms: [],
      rolls: [
        {
          sides: 20,
          value: 1,
          kept: false,
          dropped: true,
          exploded: false,
          is_crit: false,
          is_fumble: true,
        },
        {
          sides: 20,
          value: 20,
          kept: true,
          dropped: false,
          exploded: false,
          is_crit: true,
          is_fumble: false,
        },
      ],
      modifier: 5,
      total: 25,
      appended_to_session: false,
    });

    render(
      <DiceRollerProvider>
        <DiceRollerDrawer />
      </DiceRollerProvider>
    );

    expect(screen.queryByRole("complementary", { name: "Dice Roller" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open Dice Roller" }));
    expect(screen.getByRole("complementary", { name: "Dice Roller" })).toBeInTheDocument();

    const input = screen.getByLabelText("Dice expression");
    await user.clear(input);
    await user.type(input, "2d20kh1+5");
    await user.click(screen.getByRole("button", { name: "Roll" }));

    await waitFor(() => {
      expect(screen.getByTestId("roll-total")).toHaveTextContent("25");
    });

    const badges = screen.getAllByTestId("die-badge");
    expect(badges).toHaveLength(2);
    expect(badges[0]).toHaveAttribute("data-dropped", "true");
    expect(badges[1]).toHaveAttribute("data-crit", "true");

    expect(mockRollDice).toHaveBeenCalledWith({
      expression: "2d20kh1+5",
      label: undefined,
      campaign_id: undefined,
      session_id: undefined,
      append_to_session: false,
    });
  });

  it("supports quick-roll buttons and logging a scratchpad roll to an active Session", async () => {
    const user = userEvent.setup();
    const initialResult: api.DiceRollResponse = {
      expression: "1d20",
      label: null,
      terms: [],
      rolls: [
        {
          sides: 20,
          value: 14,
          kept: true,
          dropped: false,
          exploded: false,
          is_crit: false,
          is_fumble: false,
        },
      ],
      modifier: 0,
      total: 14,
      appended_to_session: false,
    };
    mockRollDice.mockResolvedValueOnce(initialResult);
    mockAppendDiceRoll.mockResolvedValueOnce({
      ...initialResult,
      appended_to_session: true,
    });

    render(
      <DiceRollerProvider>
        <SessionBinder
          campaignSlug="ironkeep"
          sessionSlug="session-1"
          sessionTitle="Session 1"
        />
        <DiceRollerDrawer />
      </DiceRollerProvider>
    );

    await user.click(screen.getByRole("button", { name: "Bind Session" }));
    await user.click(screen.getByRole("button", { name: "Open Dice Roller" }));
    await user.click(screen.getByRole("button", { name: "d20" }));

    await waitFor(() => {
      expect(screen.getByTestId("roll-total")).toHaveTextContent("14");
    });

    await user.click(screen.getByRole("button", { name: "Log to Session" }));

    await waitFor(() => {
      expect(screen.getByText("Logged to Session")).toBeInTheDocument();
    });
    expect(mockAppendDiceRoll).toHaveBeenCalledWith({
      campaign_id: "ironkeep",
      session_id: "session-1",
      roll: initialResult,
    });
  });

  it("allows external sheet buttons to open the drawer and roll via useDiceRoller", async () => {
    const user = userEvent.setup();
    mockRollDice.mockResolvedValueOnce({
      expression: "1d20+3",
      label: "Stealth",
      terms: [],
      rolls: [
        {
          sides: 20,
          value: 17,
          kept: true,
          dropped: false,
          exploded: false,
          is_crit: false,
          is_fumble: false,
        },
      ],
      modifier: 3,
      total: 20,
      appended_to_session: false,
    });

    render(
      <DiceRollerProvider>
        <SessionBinder
          campaignSlug="ironkeep"
          sessionSlug="session-1"
          sessionTitle="Session 1"
        />
        <DiceRollerDrawer />
      </DiceRollerProvider>
    );

    await user.click(screen.getByRole("button", { name: "Sheet Stealth Roll" }));

    await waitFor(() => {
      expect(screen.getByRole("complementary", { name: "Dice Roller" })).toBeInTheDocument();
      expect(screen.getByText("Stealth")).toBeInTheDocument();
      expect(screen.getByTestId("roll-total")).toHaveTextContent("20");
    });
  });

  it("auto-fades and collapses roll history after a new roll, and lets users re-expand it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      mockRollDice.mockResolvedValueOnce({
        expression: "1d20",
        label: null,
        terms: [],
        rolls: [
          {
            sides: 20,
            value: 15,
            kept: true,
            dropped: false,
            exploded: false,
            is_crit: false,
            is_fumble: false,
          },
        ],
        modifier: 0,
        total: 15,
        appended_to_session: false,
      });

      render(
        <DiceRollerProvider>
          <DiceRollerDrawer />
        </DiceRollerProvider>
      );

      await user.click(screen.getByRole("button", { name: "Open Dice Roller" }));
      await user.click(screen.getByRole("button", { name: "Roll" }));

      await waitFor(() => {
        expect(screen.getByTestId("roll-total")).toHaveTextContent("15");
      });
      expect(screen.getByTestId("roll-history-list")).not.toHaveAttribute("data-fading");

      act(() => {
        vi.advanceTimersByTime(HISTORY_FADE_MS);
      });
      expect(screen.getByTestId("roll-history-list")).toHaveAttribute("data-fading", "true");

      act(() => {
        vi.advanceTimersByTime(HISTORY_COLLAPSE_MS - HISTORY_FADE_MS);
      });
      expect(screen.queryByTestId("roll-history-list")).not.toBeInTheDocument();

      // User can expand roll history again to inspect past rolls
      const toggleBtn = screen.getByRole("button", { name: /roll history \(1\)/i });
      expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
      await user.click(toggleBtn);
      expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByTestId("roll-total")).toHaveTextContent("15");
    } finally {
      vi.useRealTimers();
    }
  });
});
