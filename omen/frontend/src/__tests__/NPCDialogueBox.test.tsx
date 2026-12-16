import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NpcView } from "../entities/EntityDetails";
import * as api from "../api";
import { resolveTerms } from "../terminology";
import { entityLabels } from "../entities/types";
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
  labels: entityLabels(resolveTerms(null)),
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
});
