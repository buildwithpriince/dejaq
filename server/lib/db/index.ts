// The only place that opens the database. Routes never import better-sqlite3;
// they call the functions in this folder (one file per area).
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";

export type DB = Database.Database;

export function openDb(dataDir: string): DB {
  mkdirSync(dataDir, { recursive: true });
  const db = new Database(join(dataDir, "dejaq.db"));
  // Connection settings live here, never in migrations (see CLAUDE.md).
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  return db;
}

/** Writes a consistent copy of the live database to `file` (SQLite's online backup). */
export async function backupDb(db: DB, file: string): Promise<void> {
  await db.backup(file);
}

/** Cheap liveness check for /api/health. */
export function dbIsUp(db: DB): boolean {
  try {
    const row = db.prepare("SELECT 1 AS ok").get() as { ok: number } | undefined;
    return row?.ok === 1;
  } catch {
    return false;
  }
}
