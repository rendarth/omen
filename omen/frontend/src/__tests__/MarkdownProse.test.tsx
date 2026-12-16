import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MarkdownProse } from "../MarkdownProse";

describe("MarkdownProse", () => {
  it("renders ordered lists with inline formatting", () => {
    const md = [
      "1. Cross the **ashen bridge**",
      "2. Speak with *Mira*",
      "3. Check `vault.md`",
    ].join("\n");

    render(<MarkdownProse content={md} />);

    const list = screen.getByRole("list");
    expect(list.tagName).toBe("OL");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Cross the ashen bridge");
    expect(items[1]).toHaveTextContent("Speak with Mira");
    expect(items[2]).toHaveTextContent("Check vault.md");
  });

  it("renders markdown tables with headers and body cells", () => {
    const md = [
      "| Faction | Leader | Status |",
      "| --- | --- | --- |",
      "| **Iron Guard** | Captain Hale | *Hostile* |",
      "| Lantern Guild | Mira | `Allied` |",
    ].join("\n");

    render(<MarkdownProse content={md} />);

    const table = screen.getByRole("table");
    const headers = within(table).getAllByRole("columnheader");
    expect(headers.map((h) => h.textContent)).toEqual([
      "Faction",
      "Leader",
      "Status",
    ]);

    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(3); // 1 header + 2 body rows
    expect(rows[1]).toHaveTextContent("Iron Guard");
    expect(rows[1]).toHaveTextContent("Captain Hale");
    expect(rows[2]).toHaveTextContent("Lantern Guild");
    expect(rows[2]).toHaveTextContent("Allied");
  });

  it("does not absorb a following pipe-containing paragraph into a table", () => {
    const md = [
      "| Faction | Leader |",
      "| --- | --- |",
      "| Iron Guard | Captain Hale |",
      "public | dm-only | npc:123",
      "Some trailing prose.",
    ].join("\n");

    render(<MarkdownProse content={md} />);

    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(2); // header + 1 body row only

    const paragraphs = screen.getAllByRole("paragraph");
    expect(
      paragraphs.some((p) =>
        p.textContent?.includes("public | dm-only | npc:123 Some trailing prose.")
      )
    ).toBe(true);
  });
});
