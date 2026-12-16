import { invitesToUnlocks } from "../../../shared/invites.js";
import type { DB } from "./index.js";
import { inviteTotals } from "./invites.js";

/** Codes of the locked subjects this device has declassified. */
export function listUnlocks(db: DB, deviceId: string): string[] {
  return db
    .prepare("SELECT subject FROM unlocks WHERE device_id = ? ORDER BY subject")
    .pluck()
    .all(deviceId) as string[];
}

export function hasUnlock(db: DB, deviceId: string, subject: string): boolean {
  return !!db.prepare("SELECT 1 FROM unlocks WHERE device_id = ? AND subject = ?").get(deviceId, subject);
}

/** Unlocks earned through invites and not used yet. */
export function unlocksAvailable(db: DB, deviceId: string): number {
  const used = db
    .prepare("SELECT COUNT(*) FROM unlocks WHERE device_id = ? AND via = 'invite'")
    .pluck()
    .get(deviceId) as number;
  // A friend who deletes their data takes their invite with them, so this can dip below 0.
  return Math.max(0, invitesToUnlocks(inviteTotals(db, deviceId).counted) - used);
}

/** Spends one earned unlock on a subject. False when there is none to spend. */
export function spendInviteUnlock(db: DB, deviceId: string, subject: string, now: number): boolean {
  return db.transaction((): boolean => {
    if (hasUnlock(db, deviceId, subject)) return true; // a second tap costs nothing
    if (unlocksAvailable(db, deviceId) < 1) return false;
    db.prepare("INSERT INTO unlocks (device_id, subject, via, created_at) VALUES (?, ?, 'invite', ?)").run(
      deviceId,
      subject,
      now,
    );
    return true;
  })();
}
