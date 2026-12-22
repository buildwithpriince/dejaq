import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDb, type DB } from "../server/lib/db/index.js";
import { migrate } from "../server/lib/db/migrate.js";

let dir: string;
let db: DB;

function fresh() {
  dir = mkdtempSync(join(tmpdir(), "dejaq-db-"));
  db = openDb(dir);
}

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const device = (id: string, aliasKey: string | null, invitedBy: string | null = null) =>
  db
    .prepare(
      "INSERT INTO devices (id, session_hash, alias, alias_key, invite_code, invited_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(id, `hash-${id}`, aliasKey, aliasKey, `inv-${id}`, invitedBy, Date.now());

describe("database", () => {
  it("sets WAL and foreign keys on the connection", () => {
    fresh();
    expect(db.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
  });

  it("applies migrations once and records them", () => {
    fresh();
    expect(migrate(db)).toEqual(["001_init.sql", "002_practice_queue.sql", "003_invites.sql", "004_uploads.sql", "005_focus_squads.sql", "006_accounts.sql", "007_own_papers.sql", "008_my_subjects.sql", "009_daily_counts.sql", "010_plans.sql"]);
    expect(migrate(db)).toEqual([]);
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .pluck()
      .all();
    expect(tables).toEqual(
      expect.arrayContaining(["devices", "events", "squads", "squad_members", "schema_migrations"]),
    );
  });

  it("enforces case-insensitive alias uniqueness through alias_key", () => {
    fresh();
    migrate(db);
    device("a", "chai_and_code");
    expect(() => device("b", "chai_and_code")).toThrow(/UNIQUE/);
  });

  it("deleting an inviter keeps the invitee (invited_by set to null)", () => {
    fresh();
    migrate(db);
    device("inviter", null);
    device("invitee", null, "inviter");
    db.prepare("DELETE FROM devices WHERE id = ?").run("inviter");
    const row = db.prepare("SELECT invited_by FROM devices WHERE id = ?").get("invitee") as {
      invited_by: string | null;
    };
    expect(row.invited_by).toBeNull();
  });
});
