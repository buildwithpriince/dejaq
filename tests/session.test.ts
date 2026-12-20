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
    app.use(cookieParser(), sessionMiddleware(t.db, t.env));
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

describe("other apps on the same host (*.embarko.app is one site to a browser)", () => {
  let t: ReturnType<typeof makeTestApp>;
  beforeAll(() => {
    t = makeTestApp({ env: { NODE_ENV: "production" } });
  });
  afterAll(() => t.cleanup());
  const cookieOf = (res: request.Response) => (res.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
  const start = () => request(t.app).post("/api/session").send({});
  const devices = () => t.db.prepare("SELECT COUNT(*) FROM devices").pluck().get();

  it("the live cookie can only be set by our own address", async () => {
    const [cookie] = cookieOf(await start().expect(201));
    expect(cookie).toMatch(/^__Host-dq_sid=[\w-]{43};/);
    expect(cookie).toMatch(/; Path=\/;/);
    expect(cookie).toMatch(/; HttpOnly; Secure; SameSite=Lax$/);
    expect(cookie).not.toMatch(/Domain/i);
  });

  it("a planted cookie with the plain name is no session", async () => {
    const token = cookieOf(await start())[0]!.split(";")[0]!.split("=")[1];
    await request(t.app).get("/api/me").set("Cookie", `dq_sid=${token}`).expect(401);
    await request(t.app).get("/api/me").set("Cookie", `__Host-dq_sid=${token}`).expect(200);
  });

  it("a device from before the new name keeps everything, and its old token dies", async () => {
    for (const open of ["/api/session", "/api/invites/claim"]) {
      const old = randomBytes(32).toString("base64url");
      const id = `old${open.length}`;
      t.db.prepare("INSERT INTO devices (id, session_hash, invite_code, created_at) VALUES (?, ?, ?, ?)").run(id, hashToken(old), id, Date.now());
      const code = t.db.prepare("SELECT invite_code FROM devices WHERE LENGTH(invite_code) = 10 LIMIT 1").pluck().get();
      const before = devices();
      const res = await request(t.app)
        .post(open)
        .set("Cookie", `dq_sid=${old}`)
        .send(open.endsWith("claim") ? { code } : {})
        .expect(200);
      if (open.endsWith("claim")) expect(res.body).toEqual({ status: "known" }); // not a new friend
      const now = cookieOf(res).find((c) => c.startsWith("__Host-dq_sid="))!.split(";")[0]!;
      expect(now).not.toContain(old);
      await request(t.app).get("/api/me").set("Cookie", now).expect(200);
      expect(devices()).toBe(before);
      await request(t.app).post("/api/session").set("Cookie", `dq_sid=${old}`).send({}).expect(201); // a stranger now
    }
  });

  it("deleting your data clears the live cookie", async () => {
    const cookie = cookieOf(await start())[0]!.split(";")[0]!;
    const res = await request(t.app).delete("/api/me").set("Cookie", cookie).expect(204);
    expect(cookieOf(res)[0]).toMatch(/^__Host-dq_sid=;.*Expires=Thu, 01 Jan 1970.*Secure/);
  });

  it.each(["same-site", "cross-site", "none"])("a change asked for by a %s page is refused, reading is not", async (from) => {
    const before = devices();
    await start().set("Sec-Fetch-Site", from).expect(403, { error: "not allowed" });
    await request(t.app).post("/api/upload").set("Sec-Fetch-Site", from).field("subject", "ds").expect(403);
    await request(t.app).delete("/api/me").set("Sec-Fetch-Site", from).expect(403);
    expect(devices()).toBe(before);
    await request(t.app).get("/api/subjects").set("Sec-Fetch-Site", from).expect(200);
  });

  it("our own page may", async () => {
    await start().set("Sec-Fetch-Site", "same-origin").expect(201);
  });
});
