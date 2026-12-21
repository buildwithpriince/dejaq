// The focus timer, breaks and mock papers: everything that is measured against the clock.

import { Router, type Response } from "express";
import { z } from "zod";
import { CATALOG, SUBJECT_CODE } from "../../shared/catalog.js";
import { FOCUS_ID } from "../../shared/focus.js";
import { OWN_CODE } from "../../shared/own.js";
import { MOCK_MARKS } from "../../shared/mock.js";
import type { AuraGain, FocusResponse, MockFinishResponse, MockStartResponse } from "../../shared/types.js";
import { canOpen } from "../lib/access.js";
import { earning } from "../lib/aura.js";
import type { SessionDevice } from "../lib/db/devices.js";
import { beat, minutesSinceBreak, startSession, type FocusRow } from "../lib/db/focus.js";
import type { DB } from "../lib/db/index.js";
import { finishMock, startMock } from "../lib/db/mocks.js";
import { HOUR, MINUTE, perDevice } from "../lib/limits.js";
import type { OwnSubjects } from "../lib/ownSubjects.js";
import { requireSession } from "../lib/session.js";
import type { SubjectStore } from "../lib/subjects.js";

const Subject = z.string().regex(SUBJECT_CODE);
const AnySubject = z.union([Subject, z.string().regex(OWN_CODE)]);
const StartBody = z.strictObject({
  subject: AnySubject.nullish(),
  kind: z.enum(["focus", "break"]),
  phoneDown: z.boolean().optional(),
});
const BeatBody = z.strictObject({ sessionId: z.string().regex(FOCUS_ID), activeMs: z.number().int().min(0).max(24 * HOUR) });
const MockStartBody = z.strictObject({ subject: AnySubject });
const MockFinishBody = z
  .strictObject({
    mockId: z.string().regex(FOCUS_ID),
    marksObtained: z.number().min(0).max(80),
    marksTotal: z.literal(MOCK_MARKS),
  })
  .refine((b) => b.marksObtained <= b.marksTotal);

export function focusRouter(db: DB, store: SubjectStore, own: OwnSubjects): Router {
  const router = Router();

  /** A subject this device may open. If not, the answer is already sent. */
  const allowed = (res: Response, device: SessionDevice | null, code: string): boolean => {
    const entry = CATALOG.find((c) => c.code === code);
    if (entry && canOpen(db, device, entry)) return true;
    res.status(entry ? 403 : 404).json({ error: entry ? "classified" : "not found" });
    return false;
  };
  const answer = (res: Response, s: FocusRow, aura: AuraGain, capped = false) => {
    const body: FocusResponse = {
      id: s.id,
      kind: s.kind,
      startedAt: s.startedAt,
      elapsedMs: Math.max(0, Date.now() - s.startedAt),
      countedMs: s.countedMs,
      sinceBreak: minutesSinceBreak(db, s.deviceId),
      capped,
      aura,
    };
    res.set("Cache-Control", "no-store").json(body);
  };

  router.post("/focus/start", requireSession, perDevice(120, HOUR), async (req, res) => {
    const parsed = StartBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const { kind, phoneDown = false } = parsed.data;
    let subject = kind === "focus" ? (parsed.data.subject ?? null) : null;
    if (subject && OWN_CODE.test(subject)) {
      // The timer runs without Supabase too: then these minutes just don't say which subject.
      const mine = await own.isMine(req.device!.accountId, subject).catch(() => null);
      if (mine === false) {
        res.status(404).json({ error: "not found" });
        return;
      }
      if (mine === null) subject = null;
    } else if (subject && !allowed(res, req.device, subject)) return;
    const deviceId = req.device!.id;
    // Starting to focus can end a break on time, and that can earn a stamp.
    const { value: session, aura } = earning(db, deviceId, () =>
      startSession(db, { deviceId, subject, kind, phoneDown: kind === "focus" && phoneDown, now: Date.now() }),
    );
    if (!session) {
      res.status(403).json({ error: "not yet" });
      return;
    }
    answer(res, session, aura);
  });

  for (const end of [false, true]) {
    router.post(end ? "/focus/end" : "/focus/beat", requireSession, perDevice(20, MINUTE), (req, res) => {
      const parsed = BeatBody.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "bad request" });
        return;
      }
      const deviceId = req.device!.id;
      const { sessionId: id, activeMs } = parsed.data;
      const { value, aura } = earning(db, deviceId, () => beat(db, { deviceId, id, activeMs, end, now: Date.now() }));
      if (value.result === "ok") answer(res, value.session, aura, value.capped);
      else if (value.result === "gone") res.status(404).json({ error: "not running" });
      else res.status(429).json({ error: "too soon" });
    });
  }

  router.post("/mock/start", requireSession, perDevice(60, HOUR), async (req, res) => {
    const parsed = MockStartBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const { subject } = parsed.data;
    const isOwn = OWN_CODE.test(subject);
    if (!isOwn && !allowed(res, req.device, subject)) return;
    if (isOwn ? !(await own.isMine(req.device!.accountId, subject)) : !store.json.has(subject)) {
      res.status(404).json({ error: "not ready yet" });
      return;
    }
    const body: MockStartResponse = { id: startMock(db, req.device!.id, subject, Date.now()) };
    res.set("Cache-Control", "no-store").json(body);
  });

  router.post("/mock/finish", requireSession, perDevice(60, HOUR), (req, res) => {
    const parsed = MockFinishBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const { mockId: id, marksObtained, marksTotal } = parsed.data;
    const deviceId = req.device!.id;
    const percent = Math.round((marksObtained / marksTotal) * 100);
    const { value: result, aura } = earning(db, deviceId, () => finishMock(db, { deviceId, id, percent, now: Date.now() }));
    if (result === "gone") {
      res.status(404).json({ error: "not running" });
      return;
    }
    const body: MockFinishResponse = { result, aura };
    res.set("Cache-Control", "no-store").json(body);
  });

  return router;
}
