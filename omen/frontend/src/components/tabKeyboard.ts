import type { KeyboardEvent } from "react";

export function tabButtonAriaProps(
  tabIdPrefix: string,
  tabId: string,
  selected: boolean
) {
  return {
    id: `${tabIdPrefix}-tab-${tabId}`,
    type: "button" as const,
    role: "tab" as const,
    tabIndex: selected ? 0 : -1,
    "aria-selected": selected,
    "aria-controls": `${tabIdPrefix}-panel-${tabId}`,
  };
}

export function handleRovingTabKeyDown<T extends string>(
  e: KeyboardEvent<HTMLElement>,
  tabIds: readonly T[],
  activeTab: T,
  onSelect: (next: T) => void,
  tabIdPrefix: string
): void {
  if (
    e.key !== "ArrowRight" &&
    e.key !== "ArrowLeft" &&
    e.key !== "Home" &&
    e.key !== "End"
  ) {
    return;
  }
  e.preventDefault();
  const currentIndex = tabIds.indexOf(activeTab);
  let nextIndex = currentIndex;
  if (e.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabIds.length;
  if (e.key === "ArrowLeft")
    nextIndex = (currentIndex - 1 + tabIds.length) % tabIds.length;
  if (e.key === "Home") nextIndex = 0;
  if (e.key === "End") nextIndex = tabIds.length - 1;
  const nextTab = tabIds[nextIndex];
  onSelect(nextTab);
  document.getElementById(`${tabIdPrefix}-tab-${nextTab}`)?.focus();
}
