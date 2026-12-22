// Day or night paper. public/theme.js picks it before the first paint and owns the stored
// choice; this is the app's side of it, for the switch on /passport.

import { useCallback, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";

export const THEME_CHOICES: readonly { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "auto" },
  { value: "light", label: "day" },
  { value: "dark", label: "night" },
];

declare global {
  interface Window {
    /** public/theme.js */
    dqTheme?: { get: () => ThemeChoice; set: (choice: ThemeChoice) => "light" | "dark" };
  }
}

/** The stored choice and a way to change it. Without theme.js (tests) it only remembers locally. */
export function useTheme(): [ThemeChoice, (choice: ThemeChoice) => void] {
  const [choice, setChoice] = useState<ThemeChoice>(() => window.dqTheme?.get() ?? "system");
  const set = useCallback((next: ThemeChoice) => {
    window.dqTheme?.set(next);
    setChoice(next);
  }, []);
  return [choice, set];
}
