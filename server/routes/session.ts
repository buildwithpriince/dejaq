// POST /api/session: gives this browser an anonymous device session, or refreshes
// the cookie of the one it has. Nothing personal is stored (SPEC §4).

import { Router, type RequestHandler } from "express";
import { z } from "zod";
import type { SessionResponse } from "../../shared/types.js";
import type { DB } from "../lib/db/index.js";
import type { Env } from "../lib/env.js";
import { SESSION_COOKIE, sessionCookieOptions, startSession } from "../lib/session.js";

const Body = z.strictObject({}).optional();

export function sessionRouter(db: DB, env: Env, newDeviceLimit: RequestHandler): Router {
  const router = Router();

  router.post("/session", newDeviceLimit, (req, res) => {
    if (!Body.safeParse(req.body).success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const existing = req.device !== null;
    if (existing) res.cookie(SESSION_COOKIE, req.cookies[SESSION_COOKIE], sessionCookieOptions(env));
    else startSession(db, env, res);
    const body: SessionResponse = { created: !existing };
    res.set("Cache-Control", "no-store").status(existing ? 200 : 201).json(body);
  });

  return router;
}
