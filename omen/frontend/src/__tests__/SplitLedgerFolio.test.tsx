import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SplitLedgerFolio } from "../components/SplitLedgerFolio";

interface SampleItem {
  id: string;
  name: string;
  subline: string;
}

const ITEMS: SampleItem[] = [
  { id: "sera", name: "Sera Vance", subline: "Harbor Master · Wary" },
  { id: "maren", name: "Maren Moss", subline: "Apothecary · Friendly" },
];

describe("SplitLedgerFolio", () => {
  it("renders a 272px filterable index rail and switches active folio canvas", () => {
    const onSelect = vi.fn();
    render(
      <SplitLedgerFolio
        title="NPCs"
        countLabel="2 entries"
        filterPlaceholder="Filter npcs..."
        items={ITEMS}
        selectedId="sera"
        onSelect={onSelect}
        getItemKey={(i) => i.id}
        getItemTitle={(i) => i.name}
        getItemSubline={(i) => i.subline}
        primaryAction={{ label: "New NPC", onClick: vi.fn() }}
        renderFolio={(item) => <div>Folio for {item?.name ?? "none"}</div>}
      />
    );

    const rail = screen.getByRole("complementary", { name: /npcs index/i });
    expect(rail.className).toContain("w-[272px]");
    expect(screen.getByText("Folio for Sera Vance")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Filter npcs..."), {
      target: { value: "maren" },
    });
    expect(screen.queryByText("Sera Vance")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Maren Moss/i }));
    expect(onSelect).toHaveBeenCalledWith("maren");
  });

  it("triggers primary create action and overflow menu actions", () => {
    const onCreate = vi.fn();
    const onDelete = vi.fn();
    render(
      <SplitLedgerFolio
        title="NPCs"
        countLabel="2 entries"
        filterPlaceholder="Filter npcs..."
        items={ITEMS}
        selectedId="sera"
        onSelect={vi.fn()}
        getItemKey={(i) => i.id}
        getItemTitle={(i) => i.name}
        primaryAction={{ label: "New NPC", onClick: onCreate }}
        overflowActions={[
          { label: "Delete NPC", onClick: onDelete, destructive: true },
        ]}
        renderFolio={(item) => <div>Folio for {item?.name}</div>}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /New NPC/i }));
    expect(onCreate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /More actions/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Delete NPC/i }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
