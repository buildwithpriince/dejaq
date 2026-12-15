// POST /api/session: gives this browser an anonymous device session, or refreshes
// the cookie of the one it has. Nothing personal is stored (SPEC §4).

import { randomBytes } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { SessionResponse } from "../../shared/types.js";
import type { DB } from "../lib/db/index.js";
import { createDevice } from "../lib/db/devices.js";
import type { Env } from "../lib/env.js";
import { hashToken, SESSION_COOKIE, sessionCookieOptions } from "../lib/session.js";

const Body = z.strictObject({}).optional();

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
/** 10 random base32 characters (50 bits), for invite links. */
const inviteCode = () => [...randomBytes(10)].map((b) => BASE32[b & 31]).join("");

/** New devices per IP per hour. Generous: a whole hostel can share one address. */
export const NEW_SESSIONS_PER_HOUR = 100;

export function sessionRouter(db: DB, env: Env): Router {
  const router = Router();

  const newDeviceLimit = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: NEW_SESSIONS_PER_HOUR,
    standardHeaders: false,
    legacyHeaders: false,
    skip: (req) => req.device !== null, // refreshing is free
    handler: (_req, res) => {
      res.status(429).json({ error: "too many requests, slow down" });
    },
  });

  router.post("/session", newDeviceLimit, (req, res) => {
    if (!Body.safeParse(req.body).success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const existing = req.device;
    const token: string = existing ? req.cookies[SESSION_COOKIE] : randomBytes(32).toString("base64url");
    if (!existing) {
      createDevice(db, {
        id: randomBytes(16).toString("hex"),
        sessionHash: hashToken(token),
        inviteCode: inviteCode(),
        createdAt: Date.now(),
      });
    }
    const body: SessionResponse = { created: !existing };
    res
      .cookie(SESSION_COOKIE, token, sessionCookieOptions(env))
      .set("Cache-Control", "no-store")
      .status(existing ? 200 : 201)
      .json(body);
  });

  return router;
}
