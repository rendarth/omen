import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { SynthesisAgent } from "../api";
import {
  SynthesisAgentSelector,
  resolveDefaultAgentId,
} from "../SynthesisAgentSelector";

const AGENTS: SynthesisAgent[] = [
  {
    id: "chronicler",
    name: "The Chronicler",
    description: "Balanced narrative prep",
    prompt_style: "Clear and atmospheric",
  },
  {
    id: "tactician",
    name: "The Tactician",
    description: "Sharp encounters and pacing",
    prompt_style: "Crisp and tactical",
  },
];

describe("SynthesisAgentSelector", () => {
  it("defaults to campaign default for the role, falling back to profile default", () => {
    expect(
      resolveDefaultAgentId(
        "session_synthesis",
        { session_synthesis: "tactician" },
        { session_synthesis: "chronicler" },
        AGENTS
      )
    ).toBe("tactician");

    expect(
      resolveDefaultAgentId(
        "session_synthesis",
        {},
        { session_synthesis: "chronicler" },
        AGENTS
      )
    ).toBe("chronicler");
  });

  it("renders agents, selects the resolved default, and calls onChange on swap", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <SynthesisAgentSelector
        agents={AGENTS}
        synthesisRole="session_synthesis"
        campaignDefaults={{ session_synthesis: "tactician" }}
        profileDefaults={{ session_synthesis: "chronicler" }}
        onChange={onChange}
      />
    );

    const select = screen.getByLabelText(/synthesis agent/i) as HTMLSelectElement;
    expect(select.value).toBe("tactician");

    await user.selectOptions(select, "chronicler");
    expect(onChange).toHaveBeenCalledWith("chronicler");
  });

  it("renders nothing when no agents are available", () => {
    const { container } = render(
      <SynthesisAgentSelector
        agents={[]}
        synthesisRole="session_synthesis"
        onChange={vi.fn()}
      />
    );
    expect(container.firstChild).toBeNull();
  });
});
