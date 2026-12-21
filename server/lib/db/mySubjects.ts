// Which of our ready-made subjects are on a student's list. The ones students add themselves
// are at Supabase (own.ts).

import type { DB } from "./index.js";

/** Put there with a tap, or practised or written a mock paper in since it was last taken off. */
export const mySubjects = (db: DB, deviceId: string): string[] =>
  db
    .prepare(
      `SELECT subject FROM my_subjects WHERE device_id = ? AND mine = 1
       UNION
       SELECT subject FROM events e
        WHERE device_id = ? AND type IN ('practice', 'mock') AND subject IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM my_subjects m WHERE m.device_id = e.device_id AND m.subject = e.subject AND m.mine = 0 AND m.changed_at >= e.created_at)`,
    )
    .pluck()
    .all(deviceId, deviceId) as string[];

export function setMySubject(db: DB, deviceId: string, subject: string, mine: boolean, now: number): void {
  db.prepare(
    `INSERT INTO my_subjects (device_id, subject, mine, changed_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (device_id, subject) DO UPDATE SET mine = excluded.mine, changed_at = excluded.changed_at`,
  ).run(deviceId, subject, mine ? 1 : 0, now);
}

/** Logging in joins two lists: whatever was tapped last counts. */
export function joinMySubjects(db: DB, from: string, to: string): void {
  db.prepare(
    `DELETE FROM my_subjects WHERE device_id = ? AND EXISTS (
       SELECT 1 FROM my_subjects b WHERE b.device_id = ? AND b.subject = my_subjects.subject AND b.changed_at > my_subjects.changed_at)`,
  ).run(to, from);
  db.prepare("DELETE FROM my_subjects WHERE device_id = ? AND subject IN (SELECT subject FROM my_subjects WHERE device_id = ?)").run(from, to);
  db.prepare("UPDATE my_subjects SET device_id = ? WHERE device_id = ?").run(to, from);
}
