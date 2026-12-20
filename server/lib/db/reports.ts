// "Flag this" reports on questions and aliases, for the admin queue.

import { randomBytes } from "node:crypto";
import type { ReportReason } from "../../../shared/squad.js";
import type { DB } from "./index.js";

export type ReportRow = {
  id: string;
  targetType: "question" | "alias";
  targetId: string;
  reason: ReportReason;
  note: string | null;
  createdAt: number;
  /** The reported device's alias right now, for alias reports. */
  alias: string | null;
};

/** Files a report. The same device reporting the same thing twice stays one report. */
export function addReport(
  db: DB,
  r: { deviceId: string; targetType: "question" | "alias"; targetId: string; reason: ReportReason; note: string | null; now: number },
): void {
  db.transaction(() => {
    const open = db
      .prepare("SELECT id FROM reports WHERE device_id = ? AND target_type = ? AND target_id = ? AND status = 'open'")
      .pluck()
      .get(r.deviceId, r.targetType, r.targetId) as string | undefined;
    if (open) {
      db.prepare("UPDATE reports SET reason = ?, note = ? WHERE id = ?").run(r.reason, r.note, open);
      return;
    }
    db.prepare(
      "INSERT INTO reports (id, device_id, target_type, target_id, reason, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(randomBytes(16).toString("hex"), r.deviceId, r.targetType, r.targetId, r.reason, r.note, r.now);
  })();
}

export function openReports(db: DB): ReportRow[] {
  return db
    .prepare(
      `SELECT r.id, r.target_type AS targetType, r.target_id AS targetId, r.reason, r.note, r.created_at AS createdAt, d.alias
         FROM reports r LEFT JOIN devices d ON r.target_type = 'alias' AND d.id = r.target_id
        WHERE r.status = 'open' ORDER BY r.created_at, r.id LIMIT 100`,
    )
    .all() as ReportRow[];
}

/**
 * Closes a report and every other open one about the same thing. `reset` also takes the
 * reported alias away: that student picks a new one. False when it isn't open.
 */
export function closeReport(db: DB, id: string, reset: boolean): boolean {
  return db.transaction((): boolean => {
    const r = db.prepare("SELECT target_type AS type, target_id AS target FROM reports WHERE id = ? AND status = 'open'").get(id) as
      | { type: string; target: string }
      | undefined;
    if (!r || (reset && r.type !== "alias")) return false;
    if (reset) db.prepare("UPDATE devices SET alias = NULL, alias_key = NULL, uses_real_name = 0 WHERE id = ?").run(r.target);
    db.prepare("UPDATE reports SET status = ? WHERE target_type = ? AND target_id = ? AND status = 'open'").run(
      reset ? "acted" : "dismissed",
      r.type,
      r.target,
    );
    return true;
  })();
}
