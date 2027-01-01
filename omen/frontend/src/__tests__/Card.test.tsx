import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Card } from "../components/Card";
import { DMOnlyCard } from "../entities/ui";

describe("Card primitive", () => {
  it("renders default variant with semantic surface tokens and min-w-0 containment", () => {
    render(
      <Card data-testid="test-card" title="Campaign Notes" subtitle="Updated today">
        <p>Body content</p>
      </Card>,
    );

    const card = screen.getByTestId("test-card");
    expect(card.tagName).toBe("SECTION");
    expect(card).toHaveAttribute("data-card-variant", "default");
    expect(card.className).toContain("min-w-0");
    expect(card.className).toContain("border");
    expect(card.style.backgroundColor).toBe("var(--bg-surface)");
    expect(card.style.borderColor).toBe("var(--border-subtle)");
    expect(card.style.borderRadius).toBe("var(--radius-md)");
    expect(screen.getByText("Campaign Notes")).toBeInTheDocument();
    expect(screen.getByText("Updated today")).toBeInTheDocument();
    expect(screen.getByText("Body content")).toBeInTheDocument();
  });

  it("renders elevated, dm-only, and npc-scoped variants with distinct semantic tokens", () => {
    render(
      <>
        <Card data-testid="elevated" variant="elevated">
          Elevated
        </Card>
        <Card data-testid="dm" variant="dm-only">
          Secret
        </Card>
        <Card data-testid="npc" variant="npc-scoped">
          NPC Scoped
        </Card>
      </>,
    );

    const elevated = screen.getByTestId("elevated");
    expect(elevated.style.backgroundColor).toBe("var(--bg-elevated)");

    const dm = screen.getByTestId("dm");
    expect(dm).toHaveAttribute("data-card-variant", "dm-only");
    expect(dm.className).toContain("border-l-2");
    expect(dm.style.backgroundColor).toBe("var(--spoiler-dm-bg)");
    expect(dm.style.borderLeftColor).toBe("var(--spoiler-dm-border)");

    const npc = screen.getByTestId("npc");
    expect(npc).toHaveAttribute("data-card-variant", "npc-scoped");
    expect(npc.className).toContain("border-l-2");
    expect(npc.style.backgroundColor).toBe("var(--spoiler-npc-bg)");
    expect(npc.style.borderLeftColor).toBe("var(--spoiler-npc-border)");
  });

  it("supports custom header, actions slot, and polymorphic element", () => {
    render(
      <Card
        as="aside"
        aria-label="Sidebar Panel"
        title="Ledger"
        actions={<button type="button">Edit</button>}
      >
        <p>Items</p>
      </Card>,
    );

    const aside = screen.getByRole("complementary", { name: "Sidebar Panel" });
    expect(aside).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("renders DMOnlyCard using the shared dm-only Card primitive", () => {
    render(<DMOnlyCard notes="Secret cult hideout under the inn." />);

    const aside = screen.getByRole("complementary", {
      name: "DM-Only Notes and Synthesis",
    });
    expect(aside).toHaveAttribute("data-card-variant", "dm-only");
    expect(screen.getByText("DM Only")).toBeInTheDocument();
    expect(screen.getByText("Secret cult hideout under the inn.")).toBeInTheDocument();
  });
});
