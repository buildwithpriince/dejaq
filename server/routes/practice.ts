// Practice state: what this device has rated and when each card comes back.

import { Router } from "express";
import { z } from "zod";
import { CATALOG, SUBJECT_CODE } from "../../shared/catalog.js";
import { OWN_CODE } from "../../shared/own.js";
import { RATINGS } from "../../shared/practice.js";
import type { PracticeRateResponse, PracticeResponse } from "../../shared/types.js";
import { canOpen } from "../lib/access.js";
import { awardPracticeStamps, earning } from "../lib/aura.js";
import type { DB } from "../lib/db/index.js";
import { countInviteIfEarned } from "../lib/db/invites.js";
import { listPracticeStates, ratePracticeQuestion } from "../lib/db/practice.js";
import type { NetworkHash } from "../lib/network.js";
import type { OwnSubjects } from "../lib/ownSubjects.js";
import { requireSession } from "../lib/session.js";
import type { SubjectStore } from "../lib/subjects.js";

const Params = z.strictObject({ code: z.union([z.string().regex(SUBJECT_CODE), z.string().regex(OWN_CODE)]) });
const RateBody = z.strictObject({
  questionId: z.string().max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  rating: z.enum(RATINGS),
});

export function practiceRouter(db: DB, store: SubjectStore, networkHash: NetworkHash, own: OwnSubjects): Router {
  const router = Router();

  router.get("/practice/:code", requireSession, (req, res) => {
    const parsed = Params.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const { code } = parsed.data;
    if (OWN_CODE.test(code)) {
      // Only this student's own ratings: nothing in here says anything about the subject.
      const body: PracticeResponse = { states: listPracticeStates(db, req.device!.id).filter((s) => s.questionId.startsWith(`${code}-`)) };
      res.set("Cache-Control", "no-store").json(body);
      return;
    }
    const entry = CATALOG.find((c) => c.code === code);
    if (entry && !canOpen(db, req.device, entry)) {
      res.status(403).json({ error: "classified" });
      return;
    }
    const ids = store.questionIds.get(code);
    if (!ids) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const body: PracticeResponse = {
      states: listPracticeStates(db, req.device!.id).filter((s) => ids.has(s.questionId)),
    };
    res.set("Cache-Control", "no-store").json(body);
  });

  router.post("/practice/rate", requireSession, async (req, res) => {
    const parsed = RateBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const { questionId, rating } = parsed.data;
    const code = questionId.split("-")[0]!;
    const entry = CATALOG.find((c) => store.questionIds.get(c.code)?.has(questionId));
    if (!entry && !(OWN_CODE.test(code) && (await own.hasQuestion(req.device!.accountId, code, questionId)))) {
      res.status(404).json({ error: "not found" });
      return;
    }
    if (entry && !canOpen(db, req.device, entry)) {
      res.status(403).json({ error: "classified" });
      return;
    }
    const deviceId = req.device!.id;
    const now = Date.now();
    const { value: state, aura } = earning(db, deviceId, () => {
      const saved = ratePracticeQuestion(db, { deviceId, questionId, subject: entry?.code ?? code, rating, now });
      if (entry) awardPracticeStamps(db, store, deviceId, entry.code, now);
      return saved;
    });
    const body: PracticeRateResponse = { state, aura };
    countInviteIfEarned(db, deviceId, networkHash(req.ip), now);
    res.set("Cache-Control", "no-store").json(body);
  });

  return router;
}
