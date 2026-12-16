// Anonymous device session (CLAUDE.md "Security rules").
// Reads the cookie, guards routes and issues sessions. A new device comes from
// POST /api/session, or from POST /api/invites/claim when an invite link is opened.
import { createHash, randomBytes } from "node:crypto";
import type { CookieOptions, RequestHandler, Response } from "express";
import { rateLimit } from "express-rate-limit";
import type { DB } from "./db/index.js";
import { createDevice, findDeviceBySessionHash } from "./db/devices.js";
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

/** New devices per IP per hour. Generous: a whole hostel can share one address. */
export const NEW_SESSIONS_PER_HOUR = 100;

/** Shared by every route that can create a device. Refreshing an existing one is free. */
export function newDeviceLimiter(): RequestHandler {
  return rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: NEW_SESSIONS_PER_HOUR,
    standardHeaders: false,
    legacyHeaders: false,
    skip: (req) => req.device !== null,
    handler: (_req, res) => {
      res.status(429).json({ error: "too many requests, slow down" });
    },
  });
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
/** 10 random base32 characters (50 bits), for invite links. */
const inviteCode = () => [...randomBytes(10)].map((b) => BASE32[b & 31]).join("");

/** Creates a device and gives this browser its session cookie. */
export function startSession(db: DB, env: Pick<Env, "NODE_ENV">, res: Response, invitedBy?: string): void {
  const token = randomBytes(32).toString("base64url");
  createDevice(db, {
    id: randomBytes(16).toString("hex"),
    sessionHash: hashToken(token),
    inviteCode: inviteCode(),
    createdAt: Date.now(),
    ...(invitedBy ? { invitedBy } : {}),
  });
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions(env));
}
