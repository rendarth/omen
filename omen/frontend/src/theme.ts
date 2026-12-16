const appliedTokens = new Set<string>();

export function applyTheme(
  resolvedTheme: Record<string, string>,
  polarity: "dark" | "light" = "dark",
): void {
  const root = document.documentElement;
  root.style.colorScheme = polarity;
  for (const token of appliedTokens) {
    if (!(token in resolvedTheme)) {
      root.style.removeProperty(token);
      appliedTokens.delete(token);
    }
  }
  for (const [token, value] of Object.entries(resolvedTheme)) {
    if (token.startsWith("--") && value) {
      root.style.setProperty(token, value);
      appliedTokens.add(token);
    }
  }
}

export function resetTheme(): void {
  const root = document.documentElement;
  root.style.colorScheme = "dark";
  for (const token of appliedTokens) {
    root.style.removeProperty(token);
  }
  appliedTokens.clear();
}
