// Made-up people for the judge's tour. They live in this file only: nothing here is sent to the
// server or mixed with real students, and every page that shows them says "sample data".

import type { MeResponse } from "@shared/types";
import { DAY_MS } from "@shared/time";
import type { Board } from "../../lib/squad";

const MIN = 60_000;
const ref = (n: number) => String(n).repeat(16);

export const sampleBoard = (now: number): Board => ({
  at: now,
  id: "0".repeat(32),
  name: "the sample squad",
  code: "SAMPLE",
  members: [
    { ref: ref(1), alias: "sample_you", you: true, creator: true, status: "in flight", subject: "ds", elapsedMs: 42 * MIN, aura: 2340, weekAura: 410 },
    { ref: ref(2), alias: "stack_overflow", you: false, creator: false, status: "phone down", subject: "ds", elapsedMs: 67 * MIN, aura: 4180, weekAura: 520 },
    { ref: ref(3), alias: "queue_tee", you: false, creator: false, status: "break", subject: "ds", elapsedMs: 3 * MIN, aura: 1620, weekAura: 455 },
    { ref: ref(4), alias: "night_owl", you: false, creator: false, status: "landed", subject: null, elapsedMs: 0, aura: 760, weekAura: 90 },
  ],
  todaySeconds: 4 * 3600 + 26 * 60,
  titles: { solved: { ref: ref(2), value: 38 }, improved: { ref: ref(3), value: 265 }, streak: { ref: ref(1), value: 9 } },
});

export const sampleMe = (now: number): MeResponse => ({
  signedIn: false,
  alias: "sample_you",
  usesRealName: false,
  inviteCode: "",
  invites: { counted: 0, pending: 0 },
  contributions: { pending: 0, approved: 0 },
  unlocksAvailable: 0,
  unlocked: [],
  invited: null,
  aura: { total: 2340, week: 410 },
  streak: 9,
  passport: { number: "SAMPLE-00", issuedAt: now - 24 * DAY_MS },
  stamps: [
    { stamp: "LOCKED_IN", earnedAt: now - 2 * DAY_MS },
    { stamp: "LORE_KEEPER", earnedAt: now - 5 * DAY_MS },
    { stamp: "NOT_COOKED", earnedAt: now - DAY_MS },
  ],
  progress: { TOUCH_GRASS: { done: 3, of: 5 }, SIDE_QUEST_HERO: { done: 4, of: 11 } },
  focus: { today: 42, sinceBreak: 42 },
});
