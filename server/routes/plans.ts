// Exam countdowns: GET, PUT and DELETE /api/plans/:code. Each student sees only their own:
// a plan is found by the device of the session, never by anything in the address.

import { Router } from "express";
import { z } from "zod";
import { CATALOG } from "../../shared/catalog.js";
import { OWN_CODE } from "../../shared/own.js";
import { SavedPlanSchema } from "../../shared/plan.js";
import type { DB } from "../lib/db/index.js";
import { deletePlan, getPlan, putPlan } from "../lib/db/plans.js";
import { HOUR, perDevice } from "../lib/limits.js";
import { requireSession } from "../lib/session.js";

const Params = z.strictObject({
  code: z.string().refine((c) => OWN_CODE.test(c) || CATALOG.some((s) => s.code === c)),
});

export function plansRouter(db: DB): Router {
  const router = Router();
  // A tick is one save: a long revision evening is a few hundred at most.
  const saves = perDevice(600, HOUR);

  router.get("/plans/:code", requireSession, (req, res) => {
    const params = Params.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const plan = getPlan(db, req.device!.id, params.data.code);
    if (!plan) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.set("Cache-Control", "no-store").json(plan);
  });

  router.put("/plans/:code", requireSession, saves, (req, res) => {
    const params = Params.safeParse(req.params);
    const body = SavedPlanSchema.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!putPlan(db, req.device!.id, params.data.code, body.data, Date.now())) {
      res.status(409).json({ error: "too many countdowns" });
      return;
    }
    res.status(204).end();
  });

  router.delete("/plans/:code", requireSession, saves, (req, res) => {
    const params = Params.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    deletePlan(db, req.device!.id, params.data.code);
    res.status(204).end();
  });

  return router;
}
