// The append-only list everything earned goes into. Aura is always the sum of it.

import { AURA, FOCUS_MAX_PER_DAY, nextStreak, STREAK_FOR_STAMP, STREAK_MINUTES, streakAura, type StampId } from "../../../shared/aura.js";
import { istDayStart, istWeekStart } from "../../../shared/time.js";
import type { DB } from "./index.js";

export type EventType = "focus_minute" | "practice" | "mock" | "stamp" | "invite" | "streak";

export function addEvent(
  db: DB,
  e: { deviceId: string; type: EventType; value: number; at: number; subject?: string | null; meta?: string },
): void {
  db.prepare("INSERT INTO events (device_id, type, subject, value, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
    e.deviceId,
    e.type,
    e.subject ?? null,
    e.value,
    e.meta ?? null,
    e.at,
  );
}

export function auraTotal(db: DB, deviceId: string): number {
  return db.prepare("SELECT COALESCE(SUM(value), 0) FROM events WHERE device_id = ?").pluck().get(deviceId) as number;
}

/** Aura gained from `from` up to (not including) `to`. */
export function auraBetween(db: DB, deviceId: string, from: number, to: number): number {
  return db
    .prepare("SELECT COALESCE(SUM(value), 0) FROM events WHERE device_id = ? AND created_at >= ? AND created_at < ?")
    .pluck()
    .get(deviceId, from, to) as number;
}

export const auraThisWeek = (db: DB, deviceId: string, now: number) => auraBetween(db, deviceId, istWeekStart(now), now + 1);

/** Focus minutes counted since `from`. */
export function focusMinutesSince(db: DB, deviceId: string, from: number): number {
  return db
    .prepare("SELECT COUNT(*) FROM events WHERE device_id = ? AND type = 'focus_minute' AND created_at >= ?")
    .pluck()
    .get(deviceId, from) as number;
}

/** The last day that reached its focus minutes, and which day of the streak it was. */
export function lastStreakDay(db: DB, deviceId: string): { day: number; at: number } | null {
  const row = db
    .prepare("SELECT meta, created_at AS at FROM events WHERE device_id = ? AND type = 'streak' ORDER BY created_at DESC, id DESC LIMIT 1")
    .get(deviceId) as { meta: string; at: number } | undefined;
  return row ? { day: Number(row.meta), at: row.at } : null;
}

export function longestStreak(db: DB, deviceId: string): number {
  return db
    .prepare("SELECT COALESCE(MAX(CAST(meta AS INTEGER)), 0) FROM events WHERE device_id = ? AND type = 'streak'")
    .pluck()
    .get(deviceId) as number;
}

/** Practice ratings that earned aura. Rating the same card over and over doesn't add up. */
export function practiceCount(db: DB, deviceId: string): number {
  return db.prepare("SELECT COUNT(*) FROM events WHERE device_id = ? AND type = 'practice'").pluck().get(deviceId) as number;
}

/** Books one focus minute, and the streak bonus when it completes the day. False at the daily cap. */
/** Subjects this device has practised or written a mock paper in. */
export const startedSubjects = (db: DB, deviceId: string): string[] =>
  db
    .prepare("SELECT DISTINCT subject FROM events WHERE device_id = ? AND type IN ('practice', 'mock') AND subject IS NOT NULL")
    .pluck()
    .all(deviceId) as string[];

export function addFocusMinute(db: DB, deviceId: string, subject: string | null, now: number): boolean {
  return db.transaction((): boolean => {
    const today = focusMinutesSince(db, deviceId, istDayStart(now));
    if (today >= FOCUS_MAX_PER_DAY) return false;
    addEvent(db, { deviceId, type: "focus_minute", subject, value: AURA.focusMinute, at: now });
    if (today + 1 === STREAK_MINUTES) {
      const day = nextStreak(lastStreakDay(db, deviceId), now);
      addEvent(db, { deviceId, type: "streak", value: streakAura(day), meta: String(day), at: now });
      if (day >= STREAK_FOR_STAMP) awardStamp(db, deviceId, "LOCKED_IN", now);
    }
    return true;
  })();
}

// ---------------------------------------------------------------- stamps

/** Gives a stamp and its aura. False when the device already has it. */
export function awardStamp(db: DB, deviceId: string, stamp: StampId, now: number): boolean {
  return db.transaction((): boolean => {
    const fresh =
      db.prepare("INSERT INTO stamps (device_id, stamp, earned_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").run(deviceId, stamp, now).changes > 0;
    if (fresh) addEvent(db, { deviceId, type: "stamp", value: AURA.stamp, meta: stamp, at: now });
    return fresh;
  })();
}

export function listStamps(db: DB, deviceId: string): { stamp: StampId; earnedAt: number }[] {
  return db
    .prepare("SELECT stamp, earned_at AS earnedAt FROM stamps WHERE device_id = ? ORDER BY earned_at, stamp")
    .all(deviceId) as { stamp: StampId; earnedAt: number }[];
}
