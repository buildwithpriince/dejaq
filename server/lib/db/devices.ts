import type { DB } from "./index.js";
import { leaveAllSquads } from "./squads.js";

export type SessionDevice = {
  id: string;
  alias: string | null;
  /** Set when the device belongs to an account (accounts.ts). */
  accountId: string | null;
};

/** Looks up a device by the SHA-256 hash of its session token: an anonymous one, or a logged-in browser of an account. */
export function findDeviceBySessionHash(db: DB, sessionHash: string): SessionDevice | undefined {
  return db
    .prepare(
      `SELECT id, alias, account_id AS accountId FROM devices WHERE session_hash = ? AND account_id IS NULL
       UNION ALL
       SELECT d.id, d.alias, d.account_id FROM account_sessions s JOIN devices d ON d.id = s.device_id WHERE s.session_hash = ?`,
    )
    .get(sessionHash, sessionHash) as SessionDevice | undefined;
}

export function replaceSessionHash(db: DB, deviceId: string, sessionHash: string): void {
  db.prepare("UPDATE devices SET session_hash = ? WHERE id = ?").run(sessionHash, deviceId);
}

export type NewDevice = {
  id: string;
  sessionHash: string;
  inviteCode: string;
  createdAt: number;
  /** The device whose invite link this one opened. */
  invitedBy?: string;
};

export function createDevice(db: DB, d: NewDevice): void {
  db.transaction(() => {
    db.prepare(
      "INSERT INTO devices (id, session_hash, invite_code, invited_by, created_at) VALUES (?, ?, ?, ?, ?)",
    ).run(d.id, d.sessionHash, d.inviteCode, d.invitedBy ?? null, d.createdAt);
    if (d.invitedBy) {
      db.prepare("INSERT INTO invite_credits (inviter_id, invitee_id) VALUES (?, ?)").run(d.invitedBy, d.id);
    }
  })();
}

export type Profile = { alias: string | null; usesRealName: boolean; inviteCode: string; createdAt: number };

export function getProfile(db: DB, deviceId: string): Profile {
  const row = db
    .prepare("SELECT alias, uses_real_name AS usesRealName, invite_code AS inviteCode, created_at AS createdAt FROM devices WHERE id = ?")
    .get(deviceId) as { alias: string | null; usesRealName: number; inviteCode: string; createdAt: number };
  return { ...row, usesRealName: row.usesRealName === 1 };
}

/** Saves an alias. False when another device already has it (in any upper/lower case). */
export function setAlias(db: DB, deviceId: string, alias: string, usesRealName: boolean): boolean {
  const key = alias.toLowerCase();
  return db.transaction((): boolean => {
    if (db.prepare("SELECT 1 FROM devices WHERE alias_key = ? AND id <> ?").get(key, deviceId)) return false;
    db.prepare("UPDATE devices SET alias = ?, alias_key = ?, uses_real_name = ? WHERE id = ?").run(
      alias,
      key,
      usesRealName ? 1 : 0,
      deviceId,
    );
    return true;
  })();
}

/**
 * Deletes a device and everything that belongs to it. Most tables follow through
 * ON DELETE CASCADE. Uploads and reports would only lose their owner, so they are
 * deleted by hand. It leaves its squad first, so the squad gets a new creator or goes too.
 * Returns the names of its uploaded files: the caller deletes those from disk.
 */
export function deleteDevice(db: DB, deviceId: string, now: number): string[] {
  return db.transaction((): string[] => {
    leaveAllSquads(db, deviceId, now);
    const files = db
      .prepare("SELECT file_path FROM uploads WHERE device_id = ? AND file_path <> ''")
      .pluck()
      .all(deviceId) as string[];
    db.prepare("DELETE FROM uploads WHERE device_id = ?").run(deviceId);
    // Reports it made, and reports about its alias.
    db.prepare("DELETE FROM reports WHERE device_id = ? OR (target_type = 'alias' AND target_id = ?)").run(deviceId, deviceId);
    db.prepare("DELETE FROM devices WHERE id = ?").run(deviceId);
    db.prepare(
      `DELETE FROM squads WHERE created_by IS NULL
         AND NOT EXISTS (SELECT 1 FROM squad_members m WHERE m.squad_id = squads.id)`,
    ).run();
    return files;
  })();
}
