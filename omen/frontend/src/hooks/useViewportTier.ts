import { useEffect, useState } from "react";

export type ViewportTier = "desktop" | "tablet-1" | "tablet-2";

const TABLET_2_QUERY = "(max-width: 1023px)";
const TABLET_1_QUERY = "(max-width: 1279px)";

function readViewportTier(): ViewportTier {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "desktop";
  }
  if (window.matchMedia(TABLET_2_QUERY).matches) {
    return "tablet-2";
  }
  if (window.matchMedia(TABLET_1_QUERY).matches) {
    return "tablet-1";
  }
  return "desktop";
}

export function useViewportTier(): ViewportTier {
  const [tier, setTier] = useState<ViewportTier>(() => readViewportTier());

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const tablet2Mql = window.matchMedia(TABLET_2_QUERY);
    const tablet1Mql = window.matchMedia(TABLET_1_QUERY);

    const update = () => {
      setTier(readViewportTier());
    };

    update();
    tablet2Mql.addEventListener("change", update);
    tablet1Mql.addEventListener("change", update);
    return () => {
      tablet2Mql.removeEventListener("change", update);
      tablet1Mql.removeEventListener("change", update);
    };
  }, []);

  return tier;
}
