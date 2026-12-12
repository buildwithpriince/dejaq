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
