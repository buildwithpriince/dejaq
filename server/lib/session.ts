// Anonymous device session (CLAUDE.md "Security rules").
// Phase 0: read the cookie and guard routes. Issuing sessions (POST /api/session)
// arrives in Phase 4 and must use sessionCookieOptions() and hashToken().
import { createHash } from "node:crypto";
import type { CookieOptions, RequestHandler } from "express";
import type { DB } from "./db/index.js";
import { findDeviceBySessionHash } from "./db/devices.js";
import type { Env } from "./env.js";

export const SESSION_COOKIE = "dq_sid";

// 32 random bytes, base64url without padding = 43 characters.
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

/** Only this hash is stored; the raw token lives only in the user's cookie. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sessionCookieOptions(env: Pick<Env, "NODE_ENV">): CookieOptions {
  return {
    httpOnly: true,
    // Secure only in production so local dev and supertest work over http.
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 400 * 24 * 60 * 60 * 1000, // browsers cap cookie lifetime at 400 days
  };
}

/** Attaches req.device (or null). Never rejects: use requireSession for that. */
export function sessionMiddleware(db: DB): RequestHandler {
  return (req, _res, next) => {
    req.device = null;
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token === "string" && TOKEN_FORMAT.test(token)) {
      req.device = findDeviceBySessionHash(db, hashToken(token)) ?? null;
    }
    next();
  };
}

export const requireSession: RequestHandler = (req, res, next) => {
  if (!req.device) {
    res.status(401).json({ error: "no session" });
    return;
  }
  next();
};
