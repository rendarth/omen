import "@testing-library/jest-dom/vitest";

// Default jsdom viewport to desktop (>=1280px) so shell tests run at desktop tier
// unless a test explicitly mocks a tablet/narrow viewport.
if (typeof window !== "undefined") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: /min-width:\s*(\d+)px/.test(query)
        ? 1280 >= Number(query.match(/min-width:\s*(\d+)px/)?.[1] ?? 0)
        : false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}
