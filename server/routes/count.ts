// POST /api/count: adds to today's totals. It needs no session on purpose: most visitors have none
// until they do something, and making one just to count them would keep more about them, not less.
// It never looks at the cookie, and the answer is always empty.

import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { COUNTABLE, COUNTS_PER_REQUEST, TIMES_MAX } from "../../shared/numbers.js";
import type { DB } from "../lib/db/index.js";
import { addCounts } from "../lib/db/numbers.js";

const Body = z.strictObject({
  screen: z.enum(["phone", "pc"]),
  counts: z
    .array(z.strictObject({ what: z.enum(COUNTABLE as [string, ...string[]]), times: z.int().min(1).max(TIMES_MAX), first: z.boolean() }))
    .min(1)
    .max(COUNTS_PER_REQUEST)
    // One line per thing, and a browser is either new or back: one request is at most one visitor.
    .refine((list) => new Set(list.map((c) => c.what.replace(/^visit:.*/, "visit"))).size === list.length),
});

/** Per address and 15 minutes. Apart from the global limit, so counting never uses up a hostel's requests. */
export const COUNTS_PER_IP = 600;

export function countRouter(db: DB): Router {
  const router = Router();
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: COUNTS_PER_IP,
    standardHeaders: false,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: "too many requests, slow down" });
    },
  });

  router.post("/count", limit, (req, res) => {
    const parsed = Body.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    addCounts(db, parsed.data, Date.now());
    res.status(204).end();
  });

  return router;
}
