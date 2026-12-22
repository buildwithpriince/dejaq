// Day or night paper. public/theme.js picks it before the first paint and owns the stored
// choice; this is the app's side of it, for the switch on /passport and the sun / moon button
// at the top of the pages. Both read one store, so a tap on either shows on the other at once.

import { useSyncExternalStore } from "react";

export type ThemeChoice = "system" | "light" | "dark";
export type Paper = "light" | "dark";

export const THEME_CHOICES: readonly { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "auto" },
  { value: "light", label: "day" },
  { value: "dark", label: "night" },
];

declare global {
  interface Window {
    /** public/theme.js */
    dqTheme?: { get: () => ThemeChoice; set: (choice: ThemeChoice) => Paper };
  }
}

const listeners = new Set<() => void>();
/** Without theme.js (tests) the choice is only remembered here. */
let localChoice: ThemeChoice = "system";

/** Our own changes, and the system's: in auto, theme.js flips data-theme when the phone does. */
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  const seen = new MutationObserver(onChange);
  seen.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => {
    listeners.delete(onChange);
    seen.disconnect();
  };
}

const choiceNow = (): ThemeChoice => window.dqTheme?.get() ?? localChoice;
const paperNow = (): Paper => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

export function setTheme(next: ThemeChoice) {
  if (window.dqTheme) window.dqTheme.set(next);
  else localChoice = next;
  for (const changed of listeners) changed();
}

/** The stored choice and a way to change it. */
export function useTheme(): [ThemeChoice, (choice: ThemeChoice) => void] {
  return [useSyncExternalStore(subscribe, choiceNow), setTheme];
}

/** The paper on screen now: in auto, whatever the phone or PC is set to. */
export function usePaper(): Paper {
  return useSyncExternalStore(subscribe, paperNow);
}
