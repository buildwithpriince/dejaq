// What an action earned, and the stamps that depend on practice.

import { BREAKS_FOR_STAMP, STREAK_FOR_STAMP, liveStreak, type StampId } from "../../shared/aura.js";
import type { AuraGain, MeResponse } from "../../shared/types.js";
import { auraTotal, awardStamp, lastStreakDay, listStamps } from "./db/events.js";
import { breaksOnTime } from "./db/focus.js";
import type { DB } from "./db/index.js";
import { listPracticeStates } from "./db/practice.js";
import type { SubjectStore } from "./subjects.js";

/** Runs something that can earn aura and says what it brought this device. */
export function earning<T>(db: DB, deviceId: string, action: () => T): { value: T; aura: AuraGain } {
  const before = auraTotal(db, deviceId);
  const had = new Set(listStamps(db, deviceId).map((s) => s.stamp));
  const value = action();
  const total = auraTotal(db, deviceId);
  const stamps = listStamps(db, deviceId).flatMap((s) => (had.has(s.stamp) ? [] : [s.stamp]));
  return { value, aura: { gained: total - before, total, stamps } };
}

const count = (goals: string[][], practised: ReadonlySet<string>) => ({
  done: goals.filter((ids) => ids.some((id) => practised.has(id))).length,
  of: goals.length,
});

const practisedIds = (db: DB, deviceId: string) => new Set(listPracticeStates(db, deviceId).map((s) => s.questionId));

/** LORE KEEPER and SIDE QUEST HERO, checked for the subject that was just practised. */
export function awardPracticeStamps(db: DB, store: SubjectStore, deviceId: string, subject: string, now: number): void {
  const goals = store.goals.get(subject);
  if (!goals) return;
  const practised = practisedIds(db, deviceId);
  const complete = (list: string[][]) => list.length > 0 && count(list, practised).done === list.length;
  if (complete(goals.repeats)) awardStamp(db, deviceId, "LORE_KEEPER", now);
  if (complete(goals.sideQuests)) awardStamp(db, deviceId, "SIDE_QUEST_HERO", now);
}

/** How far the stamps that can be counted are. For the two per-subject ones: the closest subject. */
export function stampProgress(db: DB, store: SubjectStore, deviceId: string, now: number): MeResponse["progress"] {
  const practised = practisedIds(db, deviceId);
  const closest = (which: "repeats" | "sideQuests") =>
    [...store.goals.values()]
      .map((g) => count(g[which], practised))
      .filter((c) => c.of > 0)
      .sort((a, b) => b.done / b.of - a.done / a.of)[0];
  const out: Partial<Record<StampId, { done: number; of: number }>> = {
    LOCKED_IN: { done: Math.min(STREAK_FOR_STAMP, liveStreak(lastStreakDay(db, deviceId), now)), of: STREAK_FOR_STAMP },
    TOUCH_GRASS: { done: Math.min(BREAKS_FOR_STAMP, breaksOnTime(db, deviceId)), of: BREAKS_FOR_STAMP },
  };
  const [repeats, sideQuests] = [closest("repeats"), closest("sideQuests")];
  if (repeats) out.LORE_KEEPER = repeats;
  if (sideQuests) out.SIDE_QUEST_HERO = sideQuests;
  return out;
}
