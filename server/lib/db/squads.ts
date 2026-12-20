// Squads: who is in which one, and who was the main character of a finished week.
// A device is in one squad at a time.

import { createHash, randomBytes } from "node:crypto";
import { SQUAD_FOR_STAMP } from "../../../shared/aura.js";
import { SQUAD_MAX } from "../../../shared/squad.js";
import { DAY_MS, istWeekStart } from "../../../shared/time.js";
import { auraBetween, awardStamp } from "./events.js";
import type { DB } from "./index.js";

export type SquadRow = { id: string; name: string; code: string; createdBy: string | null; createdAt: number; settledWeek: number };
export type MemberRow = { deviceId: string; alias: string | null; joinedAt: number };

const COLUMNS = `s.id, s.name, s.join_code AS code, s.created_by AS createdBy, s.created_at AS createdAt, s.settled_week AS settledWeek`;
const WEEK_MS = 7 * DAY_MS;
/** Weeks looked back on when nobody opened the squad for a while. */
const SETTLE_MAX_WEEKS = 8;

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const joinCode = () => [...randomBytes(8)].map((b) => BASE32[b & 31]).join("");

/** How a squad refers to a member, so device ids never leave the server. */
export const memberRef = (squadId: string, deviceId: string) =>
  createHash("sha256").update(`${squadId}:${deviceId}`).digest("hex").slice(0, 16);

export const mySquad = (db: DB, deviceId: string) =>
  db.prepare(`SELECT ${COLUMNS} FROM squads s JOIN squad_members m ON m.squad_id = s.id WHERE m.device_id = ? ORDER BY m.joined_at LIMIT 1`).get(deviceId) as
    | SquadRow
    | undefined;

/** The squad, but only for someone who is in it. */
export const squadOf = (db: DB, squadId: string, deviceId: string) =>
  db.prepare(`SELECT ${COLUMNS} FROM squads s JOIN squad_members m ON m.squad_id = s.id WHERE s.id = ? AND m.device_id = ?`).get(squadId, deviceId) as
    | SquadRow
    | undefined;

export const squadMembers = (db: DB, squadId: string) =>
  db
    .prepare(
      `SELECT m.device_id AS deviceId, d.alias, m.joined_at AS joinedAt
         FROM squad_members m JOIN devices d ON d.id = m.device_id WHERE m.squad_id = ? ORDER BY m.joined_at, m.device_id`,
    )
    .all(squadId) as MemberRow[];

export const findByCode = (db: DB, code: string) =>
  db.prepare(`SELECT ${COLUMNS} FROM squads s WHERE s.join_code = ?`).get(code) as SquadRow | undefined;

const addMember = (db: DB, squadId: string, deviceId: string, now: number) =>
  db.prepare("INSERT INTO squad_members (squad_id, device_id, joined_at) VALUES (?, ?, ?)").run(squadId, deviceId, now);

/** Null when the device is already in a squad. */
export function createSquad(db: DB, deviceId: string, name: string, now: number): string | null {
  return db.transaction((): string | null => {
    if (mySquad(db, deviceId)) return null;
    const id = randomBytes(16).toString("hex");
    db.prepare("INSERT INTO squads (id, name, join_code, created_by, created_at, settled_week) VALUES (?, ?, ?, ?, ?, ?)").run(
      id,
      name,
      joinCode(),
      deviceId,
      now,
      istWeekStart(now),
    );
    addMember(db, id, deviceId, now);
    return id;
  })();
}

export function joinSquad(db: DB, deviceId: string, code: string, now: number): { id: string } | "unknown" | "full" | "in-squad" {
  return db.transaction(() => {
    const squad = findByCode(db, code);
    if (!squad) return "unknown";
    const mine = mySquad(db, deviceId);
    if (mine) return mine.id === squad.id ? { id: squad.id } : "in-squad";
    settleWeeks(db, squad, now); // before the line-up changes
    if (squadMembers(db, squad.id).length >= SQUAD_MAX) return "full";
    addMember(db, squad.id, deviceId, now);
    return { id: squad.id };
  })();
}

export function rotateCode(db: DB, squadId: string): string {
  const code = joinCode();
  db.prepare("UPDATE squads SET join_code = ? WHERE id = ?").run(code, squadId);
  return code;
}

/**
 * Takes someone out. When the creator goes, whoever has been in longest takes over, so
 * there is always someone who can remove a member. An empty squad is deleted.
 */
export function removeMember(db: DB, squad: SquadRow, deviceId: string, now: number): void {
  db.transaction(() => {
    settleWeeks(db, squad, now);
    db.prepare("DELETE FROM squad_members WHERE squad_id = ? AND device_id = ?").run(squad.id, deviceId);
    const next = squadMembers(db, squad.id)[0];
    if (!next) db.prepare("DELETE FROM squads WHERE id = ?").run(squad.id);
    else if (squad.createdBy === deviceId || squad.createdBy === null) {
      db.prepare("UPDATE squads SET created_by = ? WHERE id = ?").run(next.deviceId, squad.id);
    }
  })();
}

/** Takes a device out of every squad it is in (before its data is deleted). */
export function leaveAllSquads(db: DB, deviceId: string, now: number): void {
  for (let s = mySquad(db, deviceId); s; s = mySquad(db, deviceId)) removeMember(db, s, deviceId, now);
}

/**
 * Gives MAIN CHARACTER to whoever had the most aura in each finished week that wasn't
 * looked at yet. There is no timer on the server, so this runs when the squad is read
 * or changes. A tie crowns everyone in it.
 */
export function settleWeeks(db: DB, squad: Pick<SquadRow, "id" | "settledWeek">, now: number): void {
  const thisWeek = istWeekStart(now);
  if (squad.settledWeek >= thisWeek) return;
  db.transaction(() => {
    const members = squadMembers(db, squad.id);
    for (let week = Math.max(squad.settledWeek, thisWeek - SETTLE_MAX_WEEKS * WEEK_MS); week < thisWeek; week += WEEK_MS) {
      const there = members.filter((m) => m.joinedAt < week + WEEK_MS);
      if (there.length < SQUAD_FOR_STAMP) continue;
      const gained = there.map((m) => ({ ...m, aura: auraBetween(db, m.deviceId, week, week + WEEK_MS) }));
      const top = Math.max(...gained.map((g) => g.aura));
      if (top > 0) for (const g of gained) if (g.aura === top) awardStamp(db, g.deviceId, "MAIN_CHARACTER", now);
    }
    db.prepare("UPDATE squads SET settled_week = ? WHERE id = ?").run(thisWeek, squad.id);
  })();
}
