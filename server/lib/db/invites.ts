// Invites: who opened whose link, and when that starts to count (SPEC §5).

import { AURA } from "../../../shared/aura.js";
import { COUNTED_PER_NETWORK_PER_DAY, RATINGS_TO_COUNT } from "../../../shared/invites.js";
import { DAY_MS, istDay } from "../../../shared/time.js";
import { addEvent } from "./events.js";
import type { DB } from "./index.js";

export function findInviter(db: DB, inviteCode: string): string | undefined {
  return db.prepare("SELECT id FROM devices WHERE invite_code = ?").pluck().get(inviteCode) as string | undefined;
}

/** True when this device joined through that inviter's link. */
export function wasInvitedBy(db: DB, deviceId: string, inviterId: string): boolean {
  return !!db
    .prepare("SELECT 1 FROM invite_credits WHERE invitee_id = ? AND inviter_id = ?")
    .get(deviceId, inviterId);
}

export function markRadarOpened(db: DB, deviceId: string, now: number): void {
  db.prepare("UPDATE invite_credits SET radar_opened_at = ? WHERE invitee_id = ? AND radar_opened_at IS NULL").run(
    now,
    deviceId,
  );
}

/** What a device did since it opened an invite link. Null when it wasn't invited. */
export type InviteeProgress = { alias: boolean; radar: boolean; rated: number; counted: boolean };

export function inviteeProgress(db: DB, deviceId: string): InviteeProgress | null {
  const row = db
    .prepare(
      `SELECT d.alias, c.radar_opened_at AS radar, c.counted_at AS counted,
              (SELECT COUNT(*) FROM practice_state p WHERE p.device_id = d.id) AS rated
         FROM invite_credits c JOIN devices d ON d.id = c.invitee_id
        WHERE c.invitee_id = ?`,
    )
    .get(deviceId) as { alias: string | null; radar: number | null; counted: number | null; rated: number } | undefined;
  if (!row) return null;
  return { alias: row.alias !== null, radar: row.radar !== null, rated: row.rated, counted: row.counted !== null };
}

/**
 * Counts this device's invite once it has an alias, opened a radar and rated enough
 * questions. Call it after each of those. When its network is at today's limit the
 * invite stays open, and the next rating on another day can still count it.
 */
export function countInviteIfEarned(db: DB, deviceId: string, networkHash: string, now: number): boolean {
  return db.transaction((): boolean => {
    const p = inviteeProgress(db, deviceId);
    if (!p || p.counted || !p.alias || !p.radar || p.rated < RATINGS_TO_COUNT) return false;

    purgeNetworkCounts(db, now);
    const day = istDay(now);
    const used = db
      .prepare("SELECT count FROM invite_ip_limits WHERE ip_prefix_hash = ? AND day = ?")
      .pluck()
      .get(networkHash, day) as number | undefined;
    if ((used ?? 0) >= COUNTED_PER_NETWORK_PER_DAY) return false;

    db.prepare(
      `INSERT INTO invite_ip_limits (ip_prefix_hash, day, count) VALUES (?, ?, 1)
       ON CONFLICT (ip_prefix_hash, day) DO UPDATE SET count = invite_ip_limits.count + 1`,
    ).run(networkHash, day);
    db.prepare("UPDATE invite_credits SET counted_at = ? WHERE invitee_id = ?").run(now, deviceId);
    const inviter = db.prepare("SELECT inviter_id FROM invite_credits WHERE invitee_id = ?").pluck().get(deviceId) as string;
    addEvent(db, { deviceId: inviter, type: "invite", value: AURA.invite, at: now });
    return true;
  })();
}

/** Network hashes are kept for 7 days. Runs on boot and whenever an invite is counted. */
export function purgeNetworkCounts(db: DB, now: number): void {
  db.prepare("DELETE FROM invite_ip_limits WHERE day < ?").run(istDay(now - 7 * DAY_MS));
}

/** Friends who opened this device's link: how many count, how many aren't there yet. */
export function inviteTotals(db: DB, deviceId: string): { counted: number; pending: number } {
  return db
    .prepare(
      `SELECT COUNT(counted_at) AS counted, COUNT(*) - COUNT(counted_at) AS pending
         FROM invite_credits WHERE inviter_id = ?`,
    )
    .get(deviceId) as { counted: number; pending: number };
}
