import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PageHeader } from "../components/PageHeader";

describe("PageHeader", () => {
  it("enforces at most 1 primary action, 2 secondary actions, and an overflow menu", async () => {
    const user = userEvent.setup();
    const onPrimary = vi.fn();
    const onSec1 = vi.fn();
    const onSec2 = vi.fn();
    const onSec3 = vi.fn();
    const onOverflow = vi.fn();

    render(
      <PageHeader
        title="Ashen Vale"
        eyebrow="Campaign Overview"
        primaryAction={{ label: "New Session", onClick: onPrimary }}
        secondaryActions={[
          { label: "Export", onClick: onSec1 },
          { label: "Duplicate", onClick: onSec2 },
          // Deliberately pass a 3rd secondary action to verify runtime budget cap
          { label: "Overflowed Extra", onClick: onSec3 },
        ]}
        overflowActions={[
          { label: "View Raw Markdown", onSelect: onOverflow },
        ]}
      />
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Ashen Vale" })
    ).toBeInTheDocument();

    // Primary + max 2 secondary actions are rendered directly
    await user.click(screen.getByRole("button", { name: "New Session" }));
    expect(onPrimary).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Export" }));
    expect(onSec1).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Duplicate" }));
    expect(onSec2).toHaveBeenCalledTimes(1);

    // 3rd secondary action is dropped by the strict action budget
    expect(
      screen.queryByRole("button", { name: "Overflowed Extra" })
    ).not.toBeInTheDocument();

    // Overflow (...) menu houses low-frequency actions
    const moreBtn = screen.getByRole("button", { name: /more actions/i });
    await user.click(moreBtn);
    const menu = screen.getByRole("menu", { name: /more actions/i });
    await user.click(
      within(menu).getByRole("menuitem", { name: "View Raw Markdown" })
    );
    expect(onOverflow).toHaveBeenCalledTimes(1);
  });

  it("requires modal confirmation before executing destructive overflow actions", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();

    render(
      <PageHeader
        title="Ashen Vale"
        overflowActions={[
          {
            label: "Reset Workspace",
            destructive: true,
            confirmTitle: "Reset Workspace?",
            confirmMessage: "This will clear local view state.",
            confirmLabel: "Confirm Reset",
            onSelect: onDelete,
          },
        ]}
      />
    );

    await user.click(screen.getByRole("button", { name: /more actions/i }));
    await user.click(
      screen.getByRole("menuitem", { name: "Reset Workspace" })
    );

    // Callback must NOT fire until confirmed
    expect(onDelete).not.toHaveBeenCalled();

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Reset Workspace?")).toBeInTheDocument();

    // Escape cancels without firing callback
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();

    // Reopen and confirm
    await user.click(screen.getByRole("button", { name: /more actions/i }));
    await user.click(
      screen.getByRole("menuitem", { name: "Reset Workspace" })
    );
    const confirmDialog = screen.getByRole("dialog");
    await user.click(
      within(confirmDialog).getByRole("button", { name: "Confirm Reset" })
    );

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders expand-sidebar button when sidebar is collapsed", async () => {
    const user = userEvent.setup();
    const onExpand = vi.fn();

    render(
      <PageHeader
        title="Ashen Vale"
        sidebarCollapsed
        onExpandSidebar={onExpand}
      />
    );

    await user.click(screen.getByRole("button", { name: /expand sidebar/i }));
    expect(onExpand).toHaveBeenCalledTimes(1);
  });
});
