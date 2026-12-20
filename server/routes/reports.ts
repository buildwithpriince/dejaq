// "Flag this": a question or key point that is wrong, or an alias that isn't okay.

import { Router } from "express";
import { z } from "zod";
import { CATALOG } from "../../shared/catalog.js";
import { ALIAS_REASONS, MEMBER_REF, QUESTION_REASONS, REPORT_NOTE_MAX } from "../../shared/squad.js";
import { DAY_MS } from "../../shared/time.js";
import { canOpen } from "../lib/access.js";
import type { DB } from "../lib/db/index.js";
import { addReport } from "../lib/db/reports.js";
import { memberRef, mySquad, squadMembers } from "../lib/db/squads.js";
import { perDevice } from "../lib/limits.js";
import { requireSession } from "../lib/session.js";
import type { SubjectStore } from "../lib/subjects.js";

const note = z.string().trim().max(REPORT_NOTE_MAX).optional();
const Body = z.discriminatedUnion("targetType", [
  z.strictObject({
    targetType: z.literal("question"),
    targetId: z.string().max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    reason: z.enum(QUESTION_REASONS),
    note,
  }),
  z.strictObject({ targetType: z.literal("alias"), targetId: z.string().regex(MEMBER_REF), reason: z.enum(ALIAS_REASONS), note }),
]);

export const REPORTS_PER_DAY = 30;

export function reportsRouter(db: DB, store: SubjectStore): Router {
  const router = Router();

  router.post("/reports", requireSession, perDevice(REPORTS_PER_DAY, DAY_MS), (req, res) => {
    const parsed = Body.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const r = parsed.data;
    const deviceId = req.device!.id;
    let targetId: string | undefined;
    if (r.targetType === "question") {
      const entry = CATALOG.find((c) => store.questionIds.get(c.code)?.has(r.targetId));
      if (entry && canOpen(db, req.device, entry)) targetId = r.targetId;
    } else {
      // Only someone in your own squad: that is the only place you see an alias.
      const squad = mySquad(db, deviceId);
      const others = squad ? squadMembers(db, squad.id).filter((m) => m.deviceId !== deviceId) : [];
      targetId = others.find((m) => memberRef(squad!.id, m.deviceId) === r.targetId)?.deviceId;
    }
    if (!targetId) {
      res.status(404).json({ error: "not found" });
      return;
    }
    addReport(db, { deviceId, targetType: r.targetType, targetId, reason: r.reason, note: r.note || null, now: Date.now() });
    res.status(204).end();
  });

  return router;
}
