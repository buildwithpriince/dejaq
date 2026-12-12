import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeTestApp } from "./helpers.js";

describe("GET /api/health", () => {
  let t: ReturnType<typeof makeTestApp>;
  beforeAll(() => {
    t = makeTestApp();
  });
  afterAll(() => t.cleanup());

  it("returns ok with the database up", async () => {
    const res = await request(t.app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, db: "ok" });
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("sends the strict self-only CSP and no x-powered-by", async () => {
    const res = await request(t.app).get("/api/health");
    const csp = res.headers["content-security-policy"];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toMatch(/googleapis|gstatic|unsafe-inline|unsafe-eval/);
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-frame-options"]).toBe("DENY");
  });

  it("returns 503 when the database is down", async () => {
    const down = makeTestApp();
    down.db.close();
    const res = await request(down.app).get("/api/health");
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ ok: false, db: "down" });
    down.cleanup();
  });

  it("returns a JSON 404 for unknown API routes", async () => {
    const res = await request(t.app).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not found" });
  });

  it("returns a generic 400 for malformed JSON without echoing details", async () => {
    const res = await request(t.app)
      .post("/api/health")
      .set("Content-Type", "application/json")
      .send("{not json");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "bad request" });
  });
});
