import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("005 gives earlier practice, counted invites and stamps their aura", () => {
  const db = new Database(":memory:");
  const run = (name: string) => db.exec(readFileSync(new URL(`../server/migrations/${name}`, import.meta.url), "utf8"));
  for (const name of ["001_init.sql", "002_practice_queue.sql", "003_invites.sql", "004_uploads.sql"]) run(name);
  const columns = (table: string) =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string; type: string; notnull: number; dflt_value: string | null }[]);
  /** Fills the columns a row must have, plus the ones given. */
  const insert = (table: string, values: Record<string, unknown>) => {
    const row: Record<string, unknown> = { ...values };
    for (const c of columns(table)) if (c.notnull && c.dflt_value === null && !(c.name in row)) row[c.name] = c.type === "TEXT" ? "x" : 0;
    const names = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`).run(...Object.values(row));
  };
  for (const [id, n] of [["a", 1], ["b", 2], ["c", 3]] as const) insert("devices", { id, session_hash: `h${n}`, invite_code: `i${n}`, created_at: n });
  insert("practice_state", { device_id: "a", question_id: "q1", tries: 3 });
  insert("practice_state", { device_id: "a", question_id: "q2", tries: 1 });
  insert("invite_credits", { inviter_id: "a", invitee_id: "b", counted_at: 50 });
  insert("invite_credits", { inviter_id: "a", invitee_id: "c", counted_at: null });
  insert("stamps", { device_id: "a", stamp: "LEGEND", earned_at: 60 });
  run("005_focus_squads.sql");
  expect(db.prepare("SELECT device_id, type, SUM(value) AS aura FROM events GROUP BY device_id, type ORDER BY type").all()).toEqual([
    { device_id: "a", type: "invite", aura: 25 },
    { device_id: "a", type: "practice", aura: 20 },
    { device_id: "a", type: "stamp", aura: 100 },
  ]);
});
