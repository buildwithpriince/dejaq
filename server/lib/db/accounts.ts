// Accounts in our own database: which device row belongs to one, its logged-in browsers, and
// moving what an anonymous browser collected into it. The student's course and college are
// at Supabase (profiles.ts).

import { AURA, FOCUS_MAX_PER_DAY, MOCK_MIN_MS } from "../../../shared/aura.js";
import { istDay } from "../../../shared/time.js";
import { createDevice, type NewDevice, type SessionDevice } from "./devices.js";
import { MINUTE_GUARD_MS } from "./focus.js";
import type { DB } from "./index.js";
import { joinMySubjects } from "./mySubjects.js";
import { joinPlans } from "./plans.js";
import { mySquad, removeMember } from "./squads.js";

/** Logged-in browsers per account. The oldest one is logged out. */
export const SESSIONS_PER_ACCOUNT = 10;

/** Not a SHA-256, so no cookie can ever match it. */
const closed = (deviceId: string) => `closed:${deviceId}`;

/**
 * Logs a browser in. A new account takes over the anonymous device of this browser. An
 * account that already exists gets that device's data added to its own.
 */
export function signIn(
  db: DB,
  s: { accountId: string; from: SessionDevice | null; oldSessionHash: string | null; fresh: NewDevice; now: number },
): void {
  db.transaction(() => {
    const anonymous = s.from && s.from.accountId === null ? s.from.id : null;
    let owner = db.prepare("SELECT id FROM devices WHERE account_id = ?").pluck().get(s.accountId) as string | undefined;
    if (owner) {
      if (anonymous) mergeDevice(db, anonymous, owner, s.now);
    } else {
      owner = anonymous ?? s.fresh.id;
      if (!anonymous) createDevice(db, s.fresh);
      db.prepare("UPDATE devices SET account_id = ?, session_hash = ? WHERE id = ?").run(s.accountId, closed(owner), owner);
    }
    if (s.oldSessionHash) endSession(db, s.oldSessionHash); // this browser was logged in as somebody else
    db.prepare("INSERT INTO account_sessions (session_hash, device_id, created_at) VALUES (?, ?, ?)").run(s.fresh.sessionHash, owner, s.now);
    db.prepare(
      `DELETE FROM account_sessions WHERE device_id = ? AND session_hash NOT IN
         (SELECT session_hash FROM account_sessions WHERE device_id = ? ORDER BY created_at DESC, session_hash LIMIT ?)`,
    ).run(owner, owner, SESSIONS_PER_ACCOUNT);
  })();
}

/** Logs one browser out. */
export function endSession(db: DB, sessionHash: string): void {
  db.prepare("DELETE FROM account_sessions WHERE session_hash = ?").run(sessionHash);
}

/** Every table that points at a device, so a new one can't be forgotten in the merge (tests/accounts.test.ts). */
export const MERGED_TABLES = [
  "account_sessions", "devices", "events", "invite_credits", "mock_runs", "my_subjects", "plans", "practice_state", "reports", "sessions_focus",
  "squad_members", "squads", "stamps", "unlocks", "uploads",
];

/**
 * Moves everything of device `from` to `to` and deletes `from`. Nothing counts twice: the
 * limits that hold for one device (focus minutes a day, one squad, each stamp once) still
 * hold afterwards, or logging in from many browsers would be free aura.
 */
export function mergeDevice(db: DB, from: string, to: string, now: number): void {
  db.transaction(() => {
    const run = (sql: string, ...args: (string | number)[]) => db.prepare(sql).run(...args);
    const row = (id: string) =>
      db.prepare("SELECT alias, alias_key AS aliasKey, uses_real_name AS real, created_at AS createdAt FROM devices WHERE id = ?").get(id) as {
        alias: string | null;
        aliasKey: string | null;
        real: number;
        createdAt: number;
      };
    const [a, b] = [row(from), row(to)];

    joinSquads(db, from, to, now);
    joinFocus(db, from, to);
    joinPractice(db, from, to);
    joinMocks(db, from, to);
    joinInvites(db, from, to);
    joinMySubjects(db, from, to);
    joinPlans(db, from, to);

    run("DELETE FROM events WHERE device_id = ? AND type = 'stamp' AND meta IN (SELECT stamp FROM stamps WHERE device_id = ?)", from, to);
    run("DELETE FROM stamps WHERE device_id = ? AND stamp IN (SELECT stamp FROM stamps WHERE device_id = ?)", from, to);
    // Paid for twice: the unlock it cost here is free again.
    run("DELETE FROM unlocks WHERE device_id = ? AND subject IN (SELECT subject FROM unlocks WHERE device_id = ?)", from, to);
    for (const table of ["stamps", "unlocks", "events", "uploads", "reports"]) {
      run(`UPDATE ${table} SET device_id = ? WHERE device_id = ?`, to, from); // names from the line above only
    }

    const takesAlias = b.alias === null && a.alias !== null;
    if (takesAlias) run("UPDATE reports SET target_id = ? WHERE target_type = 'alias' AND target_id = ?", to, from);
    else run("DELETE FROM reports WHERE target_type = 'alias' AND target_id = ?", from);

    run("DELETE FROM devices WHERE id = ?", from);
    if (takesAlias) run("UPDATE devices SET alias = ?, alias_key = ?, uses_real_name = ? WHERE id = ?", a.alias!, a.aliasKey!, a.real, to);
    run("UPDATE devices SET created_at = ? WHERE id = ?", Math.min(a.createdAt, b.createdAt), to);
  })();
}

/** One squad per student: the account's own squad wins, the other one is left properly. */
function joinSquads(db: DB, from: string, to: string, now: number): void {
  for (let squad = mySquad(db, from); squad; squad = mySquad(db, from)) {
    const theirs = mySquad(db, to);
    if (theirs && theirs.id !== squad.id) {
      removeMember(db, squad, from, now);
      continue;
    }
    if (theirs) db.prepare("DELETE FROM squad_members WHERE squad_id = ? AND device_id = ?").run(squad.id, from);
    else db.prepare("UPDATE squad_members SET device_id = ? WHERE squad_id = ? AND device_id = ?").run(to, squad.id, from);
    db.prepare("UPDATE squads SET created_by = ? WHERE id = ? AND created_by = ?").run(to, squad.id, from);
  }
}

function joinFocus(db: DB, from: string, to: string): void {
  const minutes = (id: string) =>
    db.prepare("SELECT id, created_at AS at FROM events WHERE device_id = ? AND type = 'focus_minute' ORDER BY created_at").all(id) as { id: number; at: number }[];
  const theirs = minutes(to).map((m) => m.at);
  const perDay = new Map<string, number>();
  for (const at of theirs) perDay.set(istDay(at), (perDay.get(istDay(at)) ?? 0) + 1);
  const drop = db.prepare("DELETE FROM events WHERE id = ?");
  let next = 0; // both lists are in time order
  for (const { id, at } of minutes(from)) {
    while (next < theirs.length && theirs[next]! <= at - MINUTE_GUARD_MS) next += 1;
    const sameMinute = next < theirs.length && theirs[next]! < at + MINUTE_GUARD_MS;
    const used = perDay.get(istDay(at)) ?? 0;
    if (sameMinute || used >= FOCUS_MAX_PER_DAY) drop.run(id);
    else perDay.set(istDay(at), used + 1);
  }

  // One streak bonus a day.
  const streaks = (id: string) =>
    db.prepare("SELECT id, created_at AS at FROM events WHERE device_id = ? AND type = 'streak'").all(id) as { id: number; at: number }[];
  const had = new Set(streaks(to).map((s) => istDay(s.at)));
  for (const s of streaks(from)) if (had.has(istDay(s.at))) drop.run(s.id);

  // One open timer per student.
  if (db.prepare("SELECT 1 FROM sessions_focus WHERE device_id = ? AND ended_at IS NULL").get(to)) {
    db.prepare("UPDATE sessions_focus SET ended_at = last_beat_at WHERE device_id = ? AND ended_at IS NULL").run(from);
  }
  db.prepare("UPDATE sessions_focus SET device_id = ? WHERE device_id = ?").run(to, from);
}

/** A card rated in both places keeps the state with more tries, and earns its aura once. */
function joinPractice(db: DB, from: string, to: string): void {
  const both = db
    .prepare(
      `SELECT a.question_id AS id, a.tries > b.tries AS newer FROM practice_state a
         JOIN practice_state b ON b.question_id = a.question_id AND b.device_id = ? WHERE a.device_id = ?`,
    )
    .all(to, from) as { id: string; newer: number }[];
  const forget = db.prepare("DELETE FROM practice_state WHERE device_id = ? AND question_id = ?");
  for (const { id, newer } of both) forget.run(newer ? to : from, id);
  db.prepare("DELETE FROM events WHERE id IN (SELECT id FROM events WHERE device_id = ? AND type = 'practice' ORDER BY created_at DESC, id DESC LIMIT ?)").run(
    from,
    both.length,
  );
  db.prepare("UPDATE practice_state SET device_id = ? WHERE device_id = ?").run(to, from);
}

/**
 * One mock paper at a time (startMock), so papers written at the same moment in two browsers
 * earn aura once. Of the papers still running only the newest stays, and none that began
 * before another one was handed in.
 */
function joinMocks(db: DB, from: string, to: string): void {
  db.prepare(
    `DELETE FROM events WHERE device_id = ? AND type = 'mock' AND EXISTS (
       SELECT 1 FROM mock_runs a JOIN mock_runs b ON b.device_id = ? AND b.started_at < a.finished_at AND b.finished_at > a.started_at
        WHERE a.device_id = events.device_id AND a.finished_at = events.created_at AND b.finished_at - b.started_at >= ?)`,
  ).run(from, to, MOCK_MIN_MS);
  db.prepare("UPDATE mock_runs SET device_id = ? WHERE device_id = ?").run(to, from);
  const newest = db.prepare("SELECT id FROM mock_runs WHERE device_id = ? AND finished_at IS NULL ORDER BY started_at DESC, id LIMIT 1").pluck().get(to) ?? "";
  db.prepare(
    `DELETE FROM mock_runs WHERE device_id = ? AND finished_at IS NULL
       AND (id <> ? OR started_at < (SELECT MAX(finished_at) FROM mock_runs WHERE device_id = ?))`,
  ).run(to, newest, to);
}

/** Friends this browser brought come along. Inviting yourself never counted, so that goes. */
function joinInvites(db: DB, from: string, to: string): void {
  const self = db
    .prepare(
      `SELECT inviter_id AS inviter, invitee_id AS invitee, counted_at AS countedAt FROM invite_credits
        WHERE (inviter_id = ? AND invitee_id = ?) OR (inviter_id = ? AND invitee_id = ?)`,
    )
    .all(from, to, to, from) as { inviter: string; invitee: string; countedAt: number | null }[];
  for (const s of self) {
    db.prepare("DELETE FROM invite_credits WHERE invitee_id = ?").run(s.invitee);
    if (s.countedAt !== null) {
      db.prepare(
        "DELETE FROM events WHERE id = (SELECT MIN(id) FROM events WHERE device_id = ? AND type = 'invite' AND value = ? AND created_at = ?)",
      ).run(s.inviter, AURA.invite, s.countedAt);
    }
  }
  db.prepare("UPDATE invite_credits SET inviter_id = ? WHERE inviter_id = ?").run(to, from);
  db.prepare("UPDATE devices SET invited_by = ? WHERE invited_by = ? AND id <> ?").run(to, from, to);
  // Whoever invited `from` invited somebody who was already here: that credit goes with the row.
}
