// Uploaded papers: one row per upload. The file itself is on disk (lib/uploadFiles.ts).

import type { Session } from "../../../shared/own.js";
import type { UploadProblem, UploadPurpose, UploadStatus } from "../../../shared/upload.js";
import { awardStamp } from "./events.js";
import type { DB } from "./index.js";

export type UploadRow = {
  id: string;
  deviceId: string | null;
  subject: string;
  year: number;
  /** Random file name, or "" once the file is gone. */
  file: string;
  mime: string;
  purpose: UploadPurpose;
  status: UploadStatus;
  problem: UploadProblem | null;
  /** What the AI read, as JSON. Validate before use. */
  extracted: string | null;
  createdAt: number;
};

const COLUMNS = `id, device_id AS deviceId, subject, year, file_path AS file, mime, purpose, status, problem,
  extracted_json AS extracted, created_at AS createdAt`;

export function createUpload(
  db: DB,
  u: Pick<UploadRow, "id" | "subject" | "year" | "file" | "mime" | "purpose" | "createdAt"> & { deviceId: string; hash: string; session?: Session; shared?: boolean },
): void {
  db.prepare(
    `INSERT INTO uploads (id, device_id, subject, year, file_path, file_hash, mime, purpose, status, created_at, session, shared)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'processing', ?, ?, ?)`,
  ).run(u.id, u.deviceId, u.subject, u.year, u.file, u.hash, u.mime, u.purpose, u.createdAt, u.session ?? null, u.shared ? 1 : 0);
}

/** An upload, but only for the device it belongs to. */
export function getOwnUpload(db: DB, deviceId: string, id: string): UploadRow | undefined {
  return db.prepare(`SELECT ${COLUMNS} FROM uploads WHERE id = ? AND device_id = ?`).get(id, deviceId) as UploadRow | undefined;
}

/** This device's uploads for our own subjects, newest first. */
export function listOwnUploads(db: DB, deviceId: string, limit: number): UploadRow[] {
  return db
    .prepare(`SELECT ${COLUMNS} FROM uploads WHERE device_id = ? AND session IS NULL ORDER BY created_at DESC, id LIMIT ?`)
    .all(deviceId, limit) as UploadRow[];
}

/** Papers for a subject this student is in that aren't read yet, or couldn't be. */
export function listJobs(db: DB, deviceId: string, subject: string): UploadRow[] {
  return db
    .prepare(`SELECT ${COLUMNS} FROM uploads WHERE device_id = ? AND subject = ? AND status <> 'ready' ORDER BY created_at DESC, id LIMIT 20`)
    .all(deviceId, subject) as UploadRow[];
}

/** What this device has left of a subject it is done with. A paper being read then has nowhere to go. */
export function forgetSubject(db: DB, deviceId: string, subject: string): void {
  db.transaction(() => {
    db.prepare("DELETE FROM uploads WHERE device_id = ? AND subject = ?").run(deviceId, subject);
    db.prepare("DELETE FROM practice_state WHERE device_id = ? AND question_id LIKE ?").run(deviceId, `${subject}-%`);
  })();
}

export function getUpload(db: DB, id: string): UploadRow | undefined {
  return db.prepare(`SELECT ${COLUMNS} FROM uploads WHERE id = ?`).get(id) as UploadRow | undefined;
}

/** Ends the "processing" state. Does nothing if the upload was deleted in the meantime. */
export function finishUpload(
  db: DB,
  id: string,
  r: { status: UploadStatus; extracted?: string; problem?: UploadProblem },
): void {
  db.prepare("UPDATE uploads SET status = ?, extracted_json = ?, problem = ? WHERE id = ? AND status = 'processing'").run(
    r.status,
    r.extracted ?? null,
    r.problem ?? null,
    id,
  );
}

export function saveExtracted(db: DB, id: string, extracted: string): void {
  db.prepare("UPDATE uploads SET extracted_json = ? WHERE id = ?").run(extracted, id);
}

export function markFileGone(db: DB, id: string): void {
  db.prepare("UPDATE uploads SET file_path = '' WHERE id = ?").run(id);
}

export function deleteUpload(db: DB, id: string): void {
  db.prepare("DELETE FROM uploads WHERE id = ?").run(id);
}

/** Contributed papers waiting for a decision. */
export function contributionTotals(db: DB, deviceId: string): { pending: number; approved: number } {
  return db
    .prepare(
      `SELECT COUNT(CASE WHEN status IN ('processing', 'pending_review') THEN 1 END) AS pending,
              COUNT(CASE WHEN status = 'approved' THEN 1 END) AS approved
         FROM uploads WHERE device_id = ? AND purpose = 'contribution'`,
    )
    .get(deviceId) as { pending: number; approved: number };
}

/** True when the very same file was already contributed and not turned down. */
export function alreadyContributed(db: DB, hash: string): boolean {
  return !!db
    .prepare("SELECT 1 FROM uploads WHERE file_hash = ? AND purpose = 'contribution' AND status <> 'rejected'")
    .get(hash);
}

/** The admin review queue, oldest first. */
export function reviewQueue(db: DB): UploadRow[] {
  return db
    .prepare(`SELECT ${COLUMNS} FROM uploads WHERE status = 'pending_review' ORDER BY created_at, id LIMIT 100`)
    .all() as UploadRow[];
}

/** Approve = one unlock (counted from the row) and the LEGEND stamp. False when it isn't waiting. */
export function decideUpload(db: DB, id: string, decision: "approve" | "reject", now: number): boolean {
  return db.transaction((): boolean => {
    const row = getUpload(db, id);
    if (row?.status !== "pending_review") return false;
    db.prepare("UPDATE uploads SET status = ?, decided_at = ? WHERE id = ?").run(
      decision === "approve" ? "approved" : "rejected",
      now,
      id,
    );
    if (decision === "approve" && row.deviceId) awardStamp(db, row.deviceId, "LEGEND", now);
    return true;
  })();
}

/** After a restart nothing is being read anymore: contributions go to review unread, the rest failed. */
export function closeInterrupted(db: DB): void {
  db.transaction(() => {
    db.prepare("UPDATE uploads SET status = 'pending_review' WHERE status = 'processing' AND purpose = 'contribution'").run();
    db.prepare("UPDATE uploads SET status = 'failed', problem = 'interrupted', file_path = '' WHERE status = 'processing'").run();
  })();
}

/** Every file name a row still points at. Anything else in the folder is a leftover. */
export function filesInUse(db: DB): Set<string> {
  return new Set(db.prepare("SELECT file_path FROM uploads WHERE file_path <> ''").pluck().all() as string[]);
}

// ---------------------------------------------------------------- AI calls per day

export function aiCallsToday(db: DB, day: string): number {
  return (db.prepare("SELECT calls FROM ai_usage WHERE day = ?").pluck().get(day) as number | undefined) ?? 0;
}

/** Books one AI call. False when today's calls are used up. */
export function takeAiCall(db: DB, day: string, cap: number): boolean {
  if (cap < 1) return false;
  return (
    db
      .prepare(
        `INSERT INTO ai_usage (day, calls) VALUES (?, 1)
         ON CONFLICT (day) DO UPDATE SET calls = ai_usage.calls + 1 WHERE ai_usage.calls < ?`,
      )
      .run(day, cap).changes > 0
  );
}
