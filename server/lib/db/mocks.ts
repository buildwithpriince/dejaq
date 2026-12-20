// Mock papers that were started and finished. The marks are the student's own, so the
// server only checks what it can: the paper was started, once, and not a moment ago.

import { randomBytes } from "node:crypto";
import { mockAura, MOCK_MIN_MS, NOT_COOKED_PERCENT } from "../../../shared/aura.js";
import { addEvent, awardStamp } from "./events.js";
import type { DB } from "./index.js";

/** Starts a paper. One at a time: an unfinished earlier one is dropped. */
export function startMock(db: DB, deviceId: string, subject: string, now: number): string {
  const id = randomBytes(16).toString("hex");
  db.transaction(() => {
    db.prepare("DELETE FROM mock_runs WHERE device_id = ? AND finished_at IS NULL").run(deviceId);
    db.prepare("INSERT INTO mock_runs (id, device_id, subject, started_at) VALUES (?, ?, ?, ?)").run(id, deviceId, subject, now);
  })();
  return id;
}

/** Finishes a paper: "gone" when it isn't running, "too-fast" when it can't have been written. */
export function finishMock(
  db: DB,
  m: { deviceId: string; id: string; percent: number; now: number },
): "ok" | "gone" | "too-fast" {
  return db.transaction(() => {
    const run = db
      .prepare("SELECT subject, started_at AS startedAt FROM mock_runs WHERE id = ? AND device_id = ? AND finished_at IS NULL")
      .get(m.id, m.deviceId) as { subject: string; startedAt: number } | undefined;
    if (!run) return "gone";
    db.prepare("UPDATE mock_runs SET finished_at = ?, percent = ? WHERE id = ?").run(m.now, m.percent, m.id);
    if (m.now - run.startedAt < MOCK_MIN_MS) return "too-fast";
    addEvent(db, { deviceId: m.deviceId, type: "mock", subject: run.subject, value: mockAura(m.percent), meta: String(m.percent), at: m.now });
    if (m.percent >= NOT_COOKED_PERCENT) awardStamp(db, m.deviceId, "NOT_COOKED", m.now);
    return "ok";
  })();
}
