// Exam countdowns (migration 010): one per subject per device. A logged-in student's browsers share
// one device, so the plan is the same on the phone and the laptop.

import { PLANS_PER_DEVICE, SavedPlanSchema, type SavedPlan } from "../../../shared/plan.js";
import type { DB } from "./index.js";

type Row = { exam: string; made: string; skip: string; done: string };

export function getPlan(db: DB, deviceId: string, subject: string): SavedPlan | null {
  const row = db.prepare("SELECT exam, made, skip, done FROM plans WHERE device_id = ? AND subject = ?").get(deviceId, subject) as Row | undefined;
  if (!row) return null;
  try {
    return SavedPlanSchema.safeParse({ exam: row.exam, made: row.made, skip: JSON.parse(row.skip), done: JSON.parse(row.done) }).data ?? null;
  } catch {
    return null;
  }
}

/** false = this device already keeps the most countdowns it may and this is a new one. */
export function putPlan(db: DB, deviceId: string, subject: string, plan: SavedPlan, now: number): boolean {
  return db.transaction(() => {
    const exists = db.prepare("SELECT 1 FROM plans WHERE device_id = ? AND subject = ?").get(deviceId, subject) !== undefined;
    const count = db.prepare("SELECT COUNT(*) FROM plans WHERE device_id = ?").pluck().get(deviceId) as number;
    if (!exists && count >= PLANS_PER_DEVICE) return false;
    db.prepare(
      `INSERT INTO plans (device_id, subject, exam, made, skip, done, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (device_id, subject) DO UPDATE
         SET exam = excluded.exam, made = excluded.made, skip = excluded.skip, done = excluded.done, changed_at = excluded.changed_at`,
    ).run(deviceId, subject, plan.exam, plan.made, JSON.stringify(plan.skip), JSON.stringify(plan.done), now);
    return true;
  })();
}

export function deletePlan(db: DB, deviceId: string, subject: string): void {
  db.prepare("DELETE FROM plans WHERE device_id = ? AND subject = ?").run(deviceId, subject);
}

/** Logging in: the newer plan of a subject wins, and the account never ends up with more than it may keep. */
export function joinPlans(db: DB, from: string, to: string): void {
  db.prepare(
    `DELETE FROM plans WHERE device_id = ? AND EXISTS (
       SELECT 1 FROM plans b WHERE b.device_id = ? AND b.subject = plans.subject AND b.changed_at > plans.changed_at)`,
  ).run(to, from);
  db.prepare("DELETE FROM plans WHERE device_id = ? AND subject IN (SELECT subject FROM plans WHERE device_id = ?)").run(from, to);
  const room = PLANS_PER_DEVICE - (db.prepare("SELECT COUNT(*) FROM plans WHERE device_id = ?").pluck().get(to) as number);
  db.prepare(
    `DELETE FROM plans WHERE device_id = ? AND subject NOT IN (
       SELECT subject FROM plans WHERE device_id = ? ORDER BY changed_at DESC LIMIT ?)`,
  ).run(from, from, Math.max(0, room));
  db.prepare("UPDATE plans SET device_id = ? WHERE device_id = ?").run(to, from);
}
