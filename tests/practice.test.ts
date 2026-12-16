import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NEW_SESSIONS_PER_HOUR, SESSION_COOKIE } from "../server/lib/session.js";
import { makeTestApp } from "./helpers.js";

type T = ReturnType<typeof makeTestApp>;
const Q = "ds-2026-endsem-q1a";
const Q2 = "ds-ai-q01";

const cookieOf = (res: request.Response) => (res.headers["set-cookie"] as unknown as string[])[0]!;
async function newDevice(t: T): Promise<string> {
  return cookieOf(await request(t.app).post("/api/session")).split(";")[0]!;
}
const deviceCount = (t: T) => (t.db.prepare("SELECT COUNT(*) AS n FROM devices").get() as { n: number }).n;

describe("POST /api/session", () => {
  let t: T;
  beforeAll(() => {
    t = makeTestApp();
  });
  afterAll(() => t.cleanup());

  it("creates a device, stores only the token's hash and sets a locked-down cookie", async () => {
    const res = await request(t.app).post("/api/session").send({});
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ created: true });
    const cookie = cookieOf(res);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    const token = cookie.split(";")[0]!.split("=")[1]!;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const row = t.db.prepare("SELECT * FROM devices").get() as Record<string, unknown>;
    expect(JSON.stringify(row)).not.toContain(token);
    expect(row["id"]).toMatch(/^[0-9a-f]{32}$/);
    expect(row["invite_code"]).toMatch(/^[A-Z2-7]{10}$/);
    expect(row["alias"]).toBeNull();
  });

  it("refreshes an existing session instead of making a second device", async () => {
    const cookie = await newDevice(t);
    const before = deviceCount(t);
    const res = await request(t.app).post("/api/session").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ created: false });
    expect(cookieOf(res).split(";")[0]).toBe(cookie);
    expect(deviceCount(t)).toBe(before);
  });

  it("never adopts a token the client made up", async () => {
    const fake = `${SESSION_COOKIE}=${"a".repeat(43)}`;
    const res = await request(t.app).post("/api/session").set("Cookie", fake);
    expect(res.status).toBe(201);
    expect(cookieOf(res).split(";")[0]).not.toBe(fake);
  });

  it("rejects unknown fields", async () => {
    const res = await request(t.app).post("/api/session").send({ id: "me" });
    expect(res.status).toBe(400);
  });

  it("limits new devices per IP but still refreshes existing ones", async () => {
    const own = makeTestApp();
    try {
      const cookie = await newDevice(own);
      for (let i = 1; i < NEW_SESSIONS_PER_HOUR; i++) await request(own.app).post("/api/session").expect(201);
      expect((await request(own.app).post("/api/session")).status).toBe(429);
      expect((await request(own.app).post("/api/session").set("Cookie", cookie)).status).toBe(200);
    } finally {
      own.cleanup();
    }
  });
});

describe("practice API", () => {
  let t: T;
  let mine: string;
  let theirs: string;
  const rate = (cookie: string, body: object) => request(t.app).post("/api/practice/rate").set("Cookie", cookie).send(body);
  const list = (cookie: string, code = "ds") => request(t.app).get(`/api/practice/${code}`).set("Cookie", cookie);

  beforeAll(async () => {
    t = makeTestApp();
    mine = await newDevice(t);
    theirs = await newDevice(t);
  });
  afterAll(() => t.cleanup());

  it("needs a session", async () => {
    expect((await request(t.app).get("/api/practice/ds")).status).toBe(401);
    const res = await request(t.app).post("/api/practice/rate").send({ questionId: Q, rating: "kinda" });
    expect(res.status).toBe(401);
  });

  it("saves ratings and gives them back, counting tries and streaks", async () => {
    expect((await list(mine)).body).toEqual({ states: [] });
    const first = await rate(mine, { questionId: Q, rating: "cooked" });
    expect(first.status).toBe(200);
    expect(first.body.state).toMatchObject({ questionId: Q, rating: "cooked", tries: 1, streak: 0 });
    const second = await rate(mine, { questionId: Q, rating: "nailed" });
    expect(second.body.state).toMatchObject({ rating: "nailed", tries: 2, streak: 1 });
    expect(second.body.state.dueAt).toBeGreaterThan(first.body.state.dueAt);
    await rate(mine, { questionId: Q2, rating: "kinda" });
    const res = await list(mine);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.states.map((s: { questionId: string }) => s.questionId)).toEqual([Q, Q2]);
  });

  it("keeps devices apart", async () => {
    expect((await list(theirs)).body).toEqual({ states: [] });
    await rate(theirs, { questionId: Q, rating: "kinda" });
    const row = (await list(mine)).body.states.find((s: { questionId: string }) => s.questionId === Q);
    expect(row).toMatchObject({ rating: "nailed", tries: 2 });
  });

  it("rejects bad input", async () => {
    for (const body of [
      {},
      { questionId: Q },
      { questionId: Q, rating: "mid" },
      { questionId: "' OR 1=1 --", rating: "kinda" },
      { questionId: 7, rating: "kinda" },
      { questionId: Q, rating: "kinda", deviceId: "someone-else" },
    ]) {
      expect((await rate(mine, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await rate(mine, { questionId: "ds-2026-endsem-q99", rating: "kinda" })).status).toBe(404);
  });

  it("rejects bad, locked and unready subjects", async () => {
    expect((await list(mine, "DS")).status).toBe(400);
    expect((await list(mine, "cm")).status).toBe(403);
    for (const code of ["oopj", "zz"]) expect((await list(mine, code)).status, code).toBe(404);
  });

  it("goes away with the device", () => {
    t.db.prepare("DELETE FROM devices").run();
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM practice_state").get()).toEqual({ n: 0 });
  });
});
