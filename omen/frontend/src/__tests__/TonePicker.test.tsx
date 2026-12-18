import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TonePicker } from "../TonePicker";

describe("TonePicker", () => {
  it("toggles preset tone tags and updates vibe_note", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { rerender } = render(
      <TonePicker
        value={{ tags: ["gritty"], vibe_note: "" }}
        onChange={onChange}
      />
    );

    const grittyBtn = screen.getByRole("button", { name: "gritty" });
    const funnyBtn = screen.getByRole("button", { name: "funny" });
    expect(grittyBtn).toHaveAttribute("aria-pressed", "true");
    expect(funnyBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(funnyBtn);
    expect(onChange).toHaveBeenLastCalledWith({
      tags: ["gritty", "funny"],
      vibe_note: "",
    });

    rerender(
      <TonePicker
        value={{ tags: ["gritty", "funny"], vibe_note: "" }}
        onChange={onChange}
      />
    );

    await user.click(screen.getByRole("button", { name: "gritty" }));
    expect(onChange).toHaveBeenLastCalledWith({
      tags: ["funny"],
      vibe_note: "",
    });

    const vibeInput = screen.getByLabelText(/vibe note/i);
    await user.type(vibeInput, "A");
    expect(onChange).toHaveBeenLastCalledWith({
      tags: ["gritty", "funny"],
      vibe_note: "A",
    });
  });
});
