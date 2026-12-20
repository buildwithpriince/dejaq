// Focus and break sessions. A device has at most one open session, so time can't be
// counted twice, and the server's own clock limits what a client can claim.

import { randomBytes } from "node:crypto";
import { BEAT_MIN_MS, BREAK_AFTER_MINUTES, BREAK_GRACE_MS, BREAK_MS, LANDED_AFTER_MS, type BoardSession } from "../../../shared/focus.js";
import { BREAKS_FOR_STAMP } from "../../../shared/aura.js";
import { addFocusMinute, awardStamp, focusMinutesSince } from "./events.js";
import type { DB } from "./index.js";

export type FocusRow = BoardSession & { id: string; deviceId: string; subject: string | null; countedMs: number; minutes: number };

const COLUMNS = `id, device_id AS deviceId, subject, kind, phone_down AS phoneDown, started_at AS startedAt,
  last_beat_at AS lastBeatAt, ended_at AS endedAt, counted_ms AS countedMs, minutes`;
type Raw = Omit<FocusRow, "phoneDown"> & { phoneDown: number };
const row = (r: unknown): FocusRow | null => (r ? { ...(r as Raw), phoneDown: (r as Raw).phoneDown === 1 } : null);

/** One focus minute per 60 s; beats arrive a little early or late. */
export const MINUTE_GUARD_MS = 55_000;

export const latestSession = (db: DB, deviceId: string): FocusRow | null =>
  row(db.prepare(`SELECT ${COLUMNS} FROM sessions_focus WHERE device_id = ? ORDER BY started_at DESC, CASE WHEN ended_at IS NULL THEN 0 ELSE 1 END, id LIMIT 1`).get(deviceId));

const openSession = (db: DB, deviceId: string): FocusRow | null =>
  row(
    db
      .prepare(`SELECT ${COLUMNS} FROM sessions_focus WHERE device_id = ? AND ended_at IS NULL ORDER BY started_at DESC, id DESC LIMIT 1`)
      .get(deviceId),
  );

/** Focus minutes since the last break began. */
export function minutesSinceBreak(db: DB, deviceId: string): number {
  const last = db
    .prepare("SELECT COALESCE(MAX(started_at), 0) FROM sessions_focus WHERE device_id = ? AND kind = 'break'")
    .pluck()
    .get(deviceId) as number;
  return focusMinutesSince(db, deviceId, last + 1);
}

/** Breaks that were ended by hand before the time was up. */
export function breaksOnTime(db: DB, deviceId: string): number {
  return db
    .prepare("SELECT COUNT(*) FROM sessions_focus WHERE device_id = ? AND kind = 'break' AND ended_at - started_at <= ?")
    .pluck()
    .get(deviceId, BREAK_MS + BREAK_GRACE_MS) as number;
}

function close(db: DB, s: FocusRow, now: number): void {
  db.prepare("UPDATE sessions_focus SET ended_at = ? WHERE id = ?").run(now, s.id);
  if (s.kind === "break" && breaksOnTime(db, s.deviceId) >= BREAKS_FOR_STAMP) awardStamp(db, s.deviceId, "TOUCH_GRASS", now);
}

/**
 * Starts a session, or carries on with the open one when it is the same thing (a reload,
 * or the phone going face-down). Anything else that is open ends.
 * Null when a break isn't earned yet.
 */
export function startSession(
  db: DB,
  s: { deviceId: string; subject: string | null; kind: "focus" | "break"; phoneDown: boolean; now: number },
): FocusRow | null {
  return db.transaction((): FocusRow | null => {
    const open = openSession(db, s.deviceId);
    const alive = open && (open.kind === "break" ? s.now - open.startedAt < BREAK_MS : s.now - open.lastBeatAt < LANDED_AFTER_MS);
    if (open && alive && open.kind === s.kind && open.subject === s.subject) {
      db.prepare("UPDATE sessions_focus SET phone_down = ? WHERE id = ?").run(s.phoneDown ? 1 : 0, open.id);
      return { ...open, phoneDown: s.phoneDown };
    }
    if (s.kind === "break" && minutesSinceBreak(db, s.deviceId) < BREAK_AFTER_MINUTES) return null;
    if (open) close(db, open, s.now);
    const id = randomBytes(16).toString("hex");
    db.prepare(
      "INSERT INTO sessions_focus (id, device_id, subject, kind, phone_down, started_at, last_beat_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(id, s.deviceId, s.subject, s.kind, s.phoneDown ? 1 : 0, s.now, s.now);
    return row(db.prepare(`SELECT ${COLUMNS} FROM sessions_focus WHERE id = ?`).get(id));
  })();
}

/**
 * Takes a report from the timer: `activeMs` is the time it was on screen since the last
 * one. It can't be more than the time that really passed, nor more than 90 s.
 */
export function beat(
  db: DB,
  b: { deviceId: string; id: string; activeMs: number; now: number; end: boolean },
): { result: "ok"; session: FocusRow; capped: boolean } | { result: "gone" | "too-soon" } {
  return db.transaction(() => {
    const s = row(db.prepare(`SELECT ${COLUMNS} FROM sessions_focus WHERE id = ? AND device_id = ?`).get(b.id, b.deviceId));
    if (!s || s.endedAt !== null) return { result: "gone" as const };
    const passed = b.now - s.lastBeatAt;
    if (!b.end && passed < BEAT_MIN_MS) return { result: "too-soon" as const };
    let { countedMs, minutes } = s;
    let capped = false;
    if (s.kind === "focus") {
      countedMs += Math.max(0, Math.min(b.activeMs, passed, LANDED_AFTER_MS));
      const last = db
        .prepare("SELECT COALESCE(MAX(created_at), 0) FROM events WHERE device_id = ? AND type = 'focus_minute'")
        .pluck()
        .get(b.deviceId) as number;
      if (countedMs >= (minutes + 1) * 60_000 && b.now - last >= MINUTE_GUARD_MS) {
        minutes += 1;
        capped = !addFocusMinute(db, b.deviceId, s.subject, b.now);
      }
    }
    db.prepare("UPDATE sessions_focus SET last_beat_at = ?, counted_ms = ?, minutes = ? WHERE id = ?").run(b.now, countedMs, minutes, s.id);
    if (b.end) close(db, s, b.now);
    return { result: "ok" as const, session: { ...s, countedMs, minutes, lastBeatAt: b.now, endedAt: b.end ? b.now : null }, capped };
  })();
}
