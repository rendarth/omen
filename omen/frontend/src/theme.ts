const THEME_TOKENS = [
  "--bg-canvas",
  "--bg-surface",
  "--bg-elevated",
  "--border-subtle",
  "--text-primary",
  "--text-secondary",
  "--text-muted",
  "--accent-primary",
  "--accent-hover",
  "--accent-subtle",
  "--danger",
] as const;

export function applyTheme(resolvedTheme: Record<string, string>): void {
  const root = document.documentElement;
  for (const token of THEME_TOKENS) {
    const value = resolvedTheme[token];
    if (value) {
      root.style.setProperty(token, value);
    } else {
      root.style.removeProperty(token);
    }
  }
}

export function resetTheme(): void {
  const root = document.documentElement;
  for (const token of THEME_TOKENS) {
    root.style.removeProperty(token);
  }
}
