// Practice state: what this device has rated and when each card comes back.

import { Router } from "express";
import { z } from "zod";
import { SUBJECT_CODE } from "../../shared/catalog.js";
import { RATINGS } from "../../shared/practice.js";
import type { PracticeRateResponse, PracticeResponse } from "../../shared/types.js";
import type { DB } from "../lib/db/index.js";
import { listPracticeStates, ratePracticeQuestion } from "../lib/db/practice.js";
import { requireSession } from "../lib/session.js";
import type { SubjectStore } from "../lib/subjects.js";

const Params = z.strictObject({ code: z.string().regex(SUBJECT_CODE) });
const RateBody = z.strictObject({
  questionId: z.string().max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  rating: z.enum(RATINGS),
});

export function practiceRouter(db: DB, store: SubjectStore): Router {
  const router = Router();

  router.get("/practice/:code", requireSession, (req, res) => {
    const parsed = Params.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    // Only ready, open subjects have question ids, so locked ones are a 404 here.
    const ids = store.questionIds.get(parsed.data.code);
    if (!ids) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const body: PracticeResponse = {
      states: listPracticeStates(db, req.device!.id).filter((s) => ids.has(s.questionId)),
    };
    res.set("Cache-Control", "no-store").json(body);
  });

  router.post("/practice/rate", requireSession, (req, res) => {
    const parsed = RateBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const { questionId, rating } = parsed.data;
    if (![...store.questionIds.values()].some((ids) => ids.has(questionId))) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const body: PracticeRateResponse = {
      state: ratePracticeQuestion(db, { deviceId: req.device!.id, questionId, rating, now: Date.now() }),
    };
    res.set("Cache-Control", "no-store").json(body);
  });

  return router;
}
