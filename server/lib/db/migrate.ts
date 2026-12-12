import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MIGRATIONS_DIR } from "../paths.js";
import type { DB } from "./index.js";

const MIGRATION_FILE = /^\d{3}_[a-z0-9_]+\.sql$/;

/**
 * Applies server/migrations/NNN_name.sql files in name order, each in its own
 * transaction, and records them in schema_migrations. Returns the names it applied.
 * Already-applied files are never re-run, so never edit a migration once it ships:
 * add a new one instead.
 */
export function migrate(db: DB, dir: string = MIGRATIONS_DIR): string[] {
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)",
  );

  const applied = new Set(
    db.prepare("SELECT name FROM schema_migrations").pluck().all() as string[],
  );
  const files = readdirSync(dir)
    .filter((f) => MIGRATION_FILE.test(f))
    .sort();

  const record = db.prepare("INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)");
  const done: string[] = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = readFileSync(join(dir, file), "utf8");
    db.transaction(() => {
      db.exec(sql);
      record.run(file, Date.now());
    })();
    done.push(file);
  }
  return done;
}
