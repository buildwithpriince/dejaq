import type { DB } from "./index.js";

export type SessionDevice = {
  id: string;
  alias: string | null;
};

/** Looks up a device by the SHA-256 hash of its session token. */
export function findDeviceBySessionHash(db: DB, sessionHash: string): SessionDevice | undefined {
  return db
    .prepare("SELECT id, alias FROM devices WHERE session_hash = ?")
    .get(sessionHash) as SessionDevice | undefined;
}

export type NewDevice = { id: string; sessionHash: string; inviteCode: string; createdAt: number };

export function createDevice(db: DB, d: NewDevice): void {
  db.prepare("INSERT INTO devices (id, session_hash, invite_code, created_at) VALUES (?, ?, ?, ?)").run(
    d.id,
    d.sessionHash,
    d.inviteCode,
    d.createdAt,
  );
}
