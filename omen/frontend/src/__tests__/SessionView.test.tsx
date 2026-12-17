import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SessionView } from "../entities/EntityDetails";
import type * as api from "../api";

const SESSION: api.SessionDetail = {
  slug: "winter-watch",
  title: "Winter Watch",
  session_number: 1,
  visibility: "public",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  prep: "The gate holds.",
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
  it("renders session sections and DM Synthesis without Generate Next Session", () => {
    render(<SessionView detail={SESSION} ctx={ctx} />);

    expect(screen.getByText("The gate holds.")).toBeInTheDocument();
    expect(screen.getByText(/dm synthesis/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /generate next session/i })
    ).not.toBeInTheDocument();
  });
});
