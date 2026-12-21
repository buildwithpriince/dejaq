// Anonymous device session (CLAUDE.md "Security rules").
// Reads the cookie, guards routes and issues sessions. A new device comes from
// POST /api/session, from POST /api/invites/claim when an invite link is opened, or from a
// first Google login (routes/account.ts).
import { createHash, randomBytes } from "node:crypto";
import type { CookieOptions, Request, RequestHandler, Response } from "express";
import { rateLimit } from "express-rate-limit";
import type { DB } from "./db/index.js";
import { createDevice, findDeviceBySessionHash, replaceSessionHash, type NewDevice, type SessionDevice } from "./db/devices.js";
import type { Env } from "./env.js";

/** The name over plain http (local dev and tests), and the live name until Phase 8. */
export const SESSION_COOKIE = "dq_sid";

/**
 * Live, the name starts with "__Host-": browsers then only take the cookie from this exact
 * address. Without it any other app on *.embarko.app could plant its own session here
 * (embarko.app is not on the public suffix list).
 */
export const sessionCookieName = (env: Pick<Env, "NODE_ENV">) =>
  env.NODE_ENV === "production" ? `__Host-${SESSION_COOKIE}` : SESSION_COOKIE;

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
export function sessionMiddleware(db: DB, env: Pick<Env, "NODE_ENV">): RequestHandler {
  const name = sessionCookieName(env);
  return (req, _res, next) => {
    req.device = deviceOf(db, req.cookies?.[name]);
    next();
  };
}

const deviceOf = (db: DB, token: unknown) =>
  typeof token === "string" && TOKEN_FORMAT.test(token) ? (findDeviceBySessionHash(db, hashToken(token)) ?? null) : null;

/** This browser's session as it is right now, for routes that waited for something in between. */
export function sessionOf(db: DB, env: Pick<Env, "NODE_ENV">, req: Request): { device: SessionDevice | null; hash: string | null } {
  const token: unknown = req.cookies?.[sessionCookieName(env)];
  const device = deviceOf(db, token);
  return { device, hash: device ? hashToken(token as string) : null };
}

/**
 * Keeps devices from before the "__Host-" name: their old cookie is swapped for a new one.
 * The old token stops working, so one that somebody planted is worth nothing to them.
 * Goes in front of every route that can create a device.
 */
export function keepOldSession(db: DB, env: Pick<Env, "NODE_ENV">): RequestHandler {
  const name = sessionCookieName(env);
  return (req, res, next) => {
    if (name === SESSION_COOKIE || req.device) return next();
    const device = deviceOf(db, req.cookies?.[SESSION_COOKIE]);
    // Accounts never used the old name: one that shows up there was planted.
    if (device && device.accountId === null) {
      const token = newToken();
      replaceSessionHash(db, device.id, hashToken(token));
      req.device = device;
      req.cookies[name] = token;
      res.cookie(name, token, sessionCookieOptions(env));
      res.clearCookie(SESSION_COOKIE, { path: "/" });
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

const newToken = () => randomBytes(32).toString("base64url");

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
/** 10 random base32 characters (50 bits), for invite links. */
const inviteCode = () => [...randomBytes(10)].map((b) => BASE32[b & 31]).join("");

/** A new token and the device that could go with it. Nothing is stored yet. */
export function newSession(): { token: string; device: NewDevice } {
  const token = newToken();
  return { token, device: { id: randomBytes(16).toString("hex"), sessionHash: hashToken(token), inviteCode: inviteCode(), createdAt: Date.now() } };
}

/** Creates a device and gives this browser its session cookie. */
export function startSession(db: DB, env: Pick<Env, "NODE_ENV">, res: Response, invitedBy?: string): void {
  const { token, device } = newSession();
  createDevice(db, { ...device, ...(invitedBy ? { invitedBy } : {}) });
  res.cookie(sessionCookieName(env), token, sessionCookieOptions(env));
}
