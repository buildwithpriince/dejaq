import { randomBytes } from "node:crypto";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  SESSION_COOKIE,
  hashToken,
  requireSession,
  sessionCookieOptions,
  sessionMiddleware,
} from "../server/lib/session.js";
import { makeTestApp } from "./helpers.js";

describe("session middleware + requireSession", () => {
  let t: ReturnType<typeof makeTestApp>;
  let app: express.Express;
  const token = randomBytes(32).toString("base64url");

  beforeAll(() => {
    t = makeTestApp();
    // Seed a device directly: this file tests the middleware, not POST /api/session.
    t.db
      .prepare(
        "INSERT INTO devices (id, session_hash, invite_code, created_at) VALUES (?, ?, ?, ?)",
      )
      .run("dev1", hashToken(token), "inv1", Date.now());

    app = express();
    app.use(cookieParser(), sessionMiddleware(t.db));
    app.get("/guarded", requireSession, (req, res) => {
      res.json({ device: req.device?.id });
    });
  });
  afterAll(() => t.cleanup());

  it("rejects a request with no cookie", async () => {
    const res = await request(app).get("/guarded");
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "no session" });
  });

  it("rejects a malformed or unknown token", async () => {
    for (const bad of ["x", "a".repeat(43), "' OR 1=1 --"]) {
      const res = await request(app).get("/guarded").set("Cookie", `${SESSION_COOKIE}=${bad}`);
      expect(res.status).toBe(401);
    }
  });

  it("accepts a valid token and attaches the device", async () => {
    const res = await request(app).get("/guarded").set("Cookie", `${SESSION_COOKIE}=${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ device: "dev1" });
  });

  it("stores only the hash, never the raw token", () => {
    const row = t.db.prepare("SELECT session_hash FROM devices WHERE id = 'dev1'").get() as {
      session_hash: string;
    };
    expect(row.session_hash).not.toBe(token);
    expect(row.session_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("sets Secure only in production", () => {
    expect(sessionCookieOptions({ NODE_ENV: "production" }).secure).toBe(true);
    expect(sessionCookieOptions({ NODE_ENV: "development" }).secure).toBe(false);
    expect(sessionCookieOptions({ NODE_ENV: "test" })).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
    });
  });
});
