// Aura, tiers and passport stamps (SPEC §6). Lifetime aura is the sum of a device's
// events and only ever goes up.

import { DAY_MS, istDay } from "./time.js";

export const AURA = {
  focusMinute: 1,
  practice: 5,
  secondTry: 5, // extra for "nailed it" on the second try
  mockBase: 40, // plus half the score %
  stamp: 100,
  invite: 25,
  streakStep: 10, // × streak day
  streakMax: 100,
} as const;

/** Focus minutes that count per IST day. */
export const FOCUS_MAX_PER_DAY = 300;
/** Cards a day that earn aura in subjects students add: anybody can upload as many questions as they like there. */
export const OWN_PRACTICE_MAX_PER_DAY = 40;
/** Focus minutes that make an IST day part of a streak. */
export const STREAK_MINUTES = 25;

export const mockAura = (percent: number) => AURA.mockBase + Math.round(percent / 2);
export const streakAura = (day: number) => Math.min(AURA.streakMax, AURA.streakStep * day);

/** A finished mock earns aura only when it was open for this long. */
export const MOCK_MIN_MS = 10 * 60 * 1000;
/** Self-marked score that earns NOT COOKED. */
export const NOT_COOKED_PERCENT = 75;

export const TIERS = [
  { from: 0, name: "NPC" },
  { from: 500, name: "side character" },
  { from: 1500, name: "plot armor" },
  { from: 4000, name: "final boss" },
  { from: 10000, name: "aura god" },
] as const;
export type TierName = (typeof TIERS)[number]["name"];

export const tierOf = (aura: number): TierName => [...TIERS].reverse().find((t) => aura >= t.from)?.name ?? "NPC";
/** The next tier up, or null at the top. */
export const nextTier = (aura: number) => TIERS.find((t) => aura < t.from) ?? null;

export const STAMPS = [
  "LOCKED_IN",
  "LORE_KEEPER",
  "NOT_COOKED",
  "TOUCH_GRASS",
  "SIDE_QUEST_HERO",
  "LEGEND",
  "MAIN_CHARACTER",
] as const;
export type StampId = (typeof STAMPS)[number];

export const STREAK_FOR_STAMP = 7;
export const BREAKS_FOR_STAMP = 5;
/** Fewest members of a squad whose finished week can make a MAIN CHARACTER. */
export const SQUAD_FOR_STAMP = 3;

export const stampName = (s: StampId) => s.replaceAll("_", " ");

/**
 * A streak after today reached its focus minutes: one more when the last day that did
 * was yesterday, else it starts again.
 */
export function nextStreak(last: { day: number; at: number } | null, now: number): number {
  return last && istDay(last.at) === istDay(now - DAY_MS) ? last.day + 1 : 1;
}

/** The streak to show: still alive when its last day is today or yesterday. */
export function liveStreak(last: { day: number; at: number } | null, now: number): number {
  return last && [istDay(now), istDay(now - DAY_MS)].includes(istDay(last.at)) ? last.day : 0;
}

/** DJQ-0420, from the device id. Not unique and not secret, just for show. */
export const passportNumber = (deviceId: string) => `DJQ-${String(parseInt(deviceId.slice(0, 8), 16) % 10000).padStart(4, "0")}`;
