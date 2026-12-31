// The judge's tour: seven stops through the app, for somebody with two minutes and no papers.
// It only remembers where you are, in this tab. It opens nothing that isn't open to everyone.

import { useSyncExternalStore } from "react";
import { EXAMPLE_CODE } from "@shared/catalog";

/** `look` = what to notice there. */
export type Stop = { to: string; name: string; look: string };

export const STOPS: readonly Stop[] = [
  { to: `/s/${EXAMPLE_CODE}`, name: "the radar", look: "topic by year, weighed by real marks" },
  { to: `/s/${EXAMPLE_CODE}/repeats`, name: "repeat offenders", look: "questions that keep coming back" },
  { to: `/s/${EXAMPLE_CODE}/wrapped`, name: "wrapped", look: "tap through, share any slide" },
  { to: `/s/${EXAMPLE_CODE}/mock`, name: "mock paper", look: "shuffle it, print it or time it" },
  { to: "/judge/upload", name: "add a paper", look: "watch one paper get sorted" },
  { to: "/judge/squad", name: "squad", look: "sample data: friends studying live" },
  { to: "/judge/passport", name: "passport", look: "sample data: aura and stamps" },
];

const KEY = "dq-tour";

/** The last stop seen, or null when the tour is off. */
const stored = (): number | null => {
  try {
    const n = Number(sessionStorage.getItem(KEY) ?? "x");
    return Number.isInteger(n) && n >= 0 && n < STOPS.length ? n : null;
  } catch {
    return null; // storage blocked: the tour lasts until a reload
  }
};

let at = stored();
const listeners = new Set<() => void>();

export function setTour(next: number | null): void {
  if (next === at) return;
  at = next;
  try {
    if (next === null) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, String(next));
  } catch {
    // storage blocked
  }
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useTour = () => useSyncExternalStore(subscribe, () => at);

/** Which stop an address is, or -1. The stamps page belongs to the passport. */
export const stopAt = (pathname: string): number => {
  const path = pathname.replace(/\/+$/, "").toLowerCase();
  return STOPS.findIndex((s) => s.to === (path === "/judge/stamps" ? "/judge/passport" : path));
};
