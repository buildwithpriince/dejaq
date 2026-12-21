import { useSyncExternalStore } from "react";

/** The width from which every screen has its PC layout (same as in the CSS). */
export const PC = "(min-width: 1024px)";

/** True while the media query matches. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", changed);
      return () => list.removeEventListener("change", changed);
    },
    () => window.matchMedia(query).matches,
  );
}

/** The student asked their device for less motion. */
export const STILL = "(prefers-reduced-motion: reduce)";
