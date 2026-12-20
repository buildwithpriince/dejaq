// How each visa stamp looks and how you get it (SPEC §6 "Passport"), and the two
// machine-readable lines at the bottom of the data page.

import type { StampId } from "@shared/aura";
import type { StampShape, StampTone } from "../../components/stamp/InkStamp";

export const VISAS: Record<StampId, { kicker: string; how: string; shape: StampShape; tone: StampTone; rotate: number }> = {
  LOCKED_IN: { kicker: "arrived", how: "a 7-day streak, 25 focus min a day", shape: "round", tone: "red", rotate: -10 },
  LORE_KEEPER: { kicker: "immigration", how: "practise every repeat offender of one subject", shape: "double", tone: "violet", rotate: 6 },
  NOT_COOKED: { kicker: "left: cooked", how: "75% or more on a mock paper", shape: "oval", tone: "ink", rotate: -5 },
  TOUCH_GRASS: { kicker: "visa · break", how: "end 5 breaks on time", shape: "box", tone: "green", rotate: 7 },
  SIDE_QUEST_HERO: { kicker: "transit", how: "practise every side quest of one subject", shape: "oval", tone: "violet", rotate: -4 },
  LEGEND: { kicker: "diplomatic", how: "get an old paper (before 2023) approved", shape: "double", tone: "red", rotate: 5 },
  MAIN_CHARACTER: { kicker: "vip entry", how: "most aura in a squad of 3+ for a week", shape: "box", tone: "ink", rotate: -6 },
};

const DATE = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
/** "12 Dec 2026", in IST. */
export const stampDate = (at: number) => DATE.format(at);

const pad = (s: string, n: number) => s.slice(0, n).padEnd(n, "<");

export function mrz(alias: string | null, number: string, stamps: number): [string, string] {
  const name = (alias ?? "no alias").toUpperCase().replace(/[^A-Z0-9]+/g, "<");
  return [pad(`P<DJQ${name}`, 32), `${pad(`${number.replace("-", "")}<7NOT<COOKED`, 30)}${String(stamps).padStart(2, "0")}`];
}
