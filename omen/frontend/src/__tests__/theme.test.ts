import { afterEach, describe, expect, it } from "vitest";
import { applyTheme, resetTheme } from "../theme";

describe("theme", () => {
  afterEach(() => {
    resetTheme();
  });

  it("applies polarity and custom properties, then resets colorScheme to dark on resetTheme", () => {
    applyTheme({ "--bg-surface": "#ffffff", "--accent-primary": "#112233" }, "light");

    const root = document.documentElement;
    expect(root.style.colorScheme).toBe("light");
    expect(root.style.getPropertyValue("--bg-surface")).toBe("#ffffff");
    expect(root.style.getPropertyValue("--accent-primary")).toBe("#112233");

    resetTheme();

    expect(root.style.colorScheme).toBe("dark");
    expect(root.style.getPropertyValue("--bg-surface")).toBe("");
    expect(root.style.getPropertyValue("--accent-primary")).toBe("");
  });
});
