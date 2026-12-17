import { invitesToUnlocks } from "../../../shared/invites.js";
import type { DB } from "./index.js";
import { inviteTotals } from "./invites.js";
import { contributionTotals } from "./uploads.js";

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

type Via = "invite" | "contribution";

/** Unlocks earned one way and not used yet. */
function left(db: DB, deviceId: string, via: Via): number {
  const used = db
    .prepare("SELECT COUNT(*) FROM unlocks WHERE device_id = ? AND via = ?")
    .pluck()
    .get(deviceId, via) as number;
  const earned =
    via === "invite" ? invitesToUnlocks(inviteTotals(db, deviceId).counted) : contributionTotals(db, deviceId).approved;
  // A friend who deletes their data takes their invite with them, so this can dip below 0.
  return Math.max(0, earned - used);
}

/** Unlocks earned (2 friends, or an approved paper) and not used yet. */
export function unlocksAvailable(db: DB, deviceId: string): number {
  return left(db, deviceId, "invite") + left(db, deviceId, "contribution");
}

/** Spends one earned unlock on a subject. False when there is none to spend. */
export function spendUnlock(db: DB, deviceId: string, subject: string, now: number): boolean {
  return db.transaction((): boolean => {
    if (hasUnlock(db, deviceId, subject)) return true; // a second tap costs nothing
    const via = (["invite", "contribution"] as const).find((v) => left(db, deviceId, v) > 0);
    if (!via) return false;
    db.prepare("INSERT INTO unlocks (device_id, subject, via, created_at) VALUES (?, ?, ?, ?)").run(deviceId, subject, via, now);
    return true;
  })();
}
