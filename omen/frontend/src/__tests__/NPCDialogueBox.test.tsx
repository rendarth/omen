import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NpcView } from "../entities/EntityDetails";
import * as api from "../api";
import type { EntityContext } from "../entities/types";

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    streamNPCDialogue: vi.fn(),
  };
});

const MIRA: api.NPCDetail = {
  slug: "mira",
  name: "Mira",
  role: "Guide",
  visibility: "public",
  voice: { provider: "local", voice_id: "" },
  relationships: [],
  public_knowledge: "",
  dm_only_notes: "",
  markdown: "# Mira",
  created_at: "",
  updated_at: "",
};

const VEX: api.NPCDetail = { ...MIRA, slug: "vex", name: "Vex" };

const ctx: EntityContext = {
  campaignSlug: "c",
  voiceProviders: ["local"],
};

describe("NPC dialogue reset on NPC switch", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("starts a fresh conversation when switching to another NPC", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<NpcView detail={MIRA} ctx={ctx} />);
    const box = await screen.findByRole("textbox");
    await user.type(box, "hello Mira");
    expect(box).toHaveValue("hello Mira");

    rerender(<NpcView detail={VEX} ctx={ctx} />);
    expect(await screen.findByPlaceholderText(/prompt vex/i)).toHaveValue("");
  });

  it("renders DM-Only notes in the side-by-side DMOnlyCard without synthesis", () => {
    const npcWithSecret: api.NPCDetail = {
      ...MIRA,
      dm_only_notes: "Secretly works for the Obsidian Syndicate.",
    };
    render(<NpcView detail={npcWithSecret} ctx={ctx} />);

    const dmAside = screen.getByRole("complementary", {
      name: /dm-only notes/i,
    });
    expect(dmAside).toBeInTheDocument();
    expect(dmAside).toHaveTextContent(
      "Secretly works for the Obsidian Syndicate."
    );
    expect(
      screen.queryByRole("button", { name: /synthesize/i })
    ).not.toBeInTheDocument();
  });

  it("renders only a single DM-Only block when social_stats are present", () => {
    const npcWithSocialStats: api.NPCDetail = {
      ...MIRA,
      dm_only_notes: "Secretly works for the Obsidian Syndicate.",
      social_stats: {
        "Persuasion DC": 15,
        "Insight DC": 13,
      },
    };
    render(<NpcView detail={npcWithSocialStats} ctx={ctx} />);

    // Only one DM-Only badge/block should appear on the NPC view
    expect(screen.getAllByText(/^dm[- ]only$/i)).toHaveLength(1);

    const dmAside = screen.getByRole("complementary", {
      name: /dm-only notes/i,
    });
    expect(dmAside).toHaveTextContent("Secretly works for the Obsidian Syndicate.");
    expect(dmAside).toHaveTextContent("Social Stats & DCs");
    expect(dmAside).toHaveTextContent("Persuasion DC");
  });
});
