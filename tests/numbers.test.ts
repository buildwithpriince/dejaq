import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addCounts, readNumbers } from "../server/lib/db/numbers.js";
import { COUNTS_PER_IP } from "../server/routes/count.js";
import { COUNTABLE, countedPage, COUNTS_PER_REQUEST, type NumbersResponse } from "../shared/numbers.js";
import { DAY_MS, istDay } from "../shared/time.js";
import { makeTestApp } from "./helpers.js";

const ADMIN = "numbers-test-admin-token-0123456789";
let t: ReturnType<typeof makeTestApp>;
beforeEach(() => {
  t = makeTestApp({ env: { ADMIN_TOKEN: ADMIN } });
});
afterEach(() => {
  vi.useRealTimers();
  t.cleanup();
});

const visit = { screen: "phone", counts: [{ what: "visit:new", times: 1, first: true }, { what: "page:home", times: 2, first: true }] };
const post = (body: unknown) => request(t.app).post("/api/count").send(body as object);
const rows = () => t.db.prepare("SELECT * FROM daily_counts ORDER BY what").all() as Record<string, unknown>[];
const numbers = (query = "", token = ADMIN) => request(t.app).get(`/api/admin/numbers${query}`).set("x-admin-token", token);

describe("POST /api/count", () => {
  it("adds up totals, and makes no session for it", async () => {
    const first = await post(visit);
    expect(first.status).toBe(204);
    expect(first.headers["set-cookie"]).toBeUndefined();
    await post({ screen: "phone", counts: [{ what: "page:home", times: 3, first: false }] });
    expect(rows().map((r) => [r.what, r.times, r.people])).toEqual([["page:home", 5, 1], ["visit:new", 1, 1]]);
    expect(t.db.prepare("SELECT COUNT(*) FROM devices").pluck().get()).toBe(0);
  });

  it("keeps nothing that says who it was, also for somebody with a session", async () => {
    const agent = request.agent(t.app);
    await agent.post("/api/session").send({});
    await agent.post("/api/count").send(visit);
    expect(Object.keys(rows()[0]!).sort()).toEqual(["day", "hour", "people", "screen", "times", "what"]);
    const links = t.db.prepare("SELECT * FROM pragma_foreign_key_list('daily_counts')").all();
    expect(links).toEqual([]);
  });

  it.each([
    ["nothing", {}],
    ["an empty list", { screen: "pc", counts: [] }],
    ["something that is not on the list", { screen: "pc", counts: [{ what: "page:/s/ds?name=me", times: 1, first: true }] }],
    ["an own subject's code", { screen: "pc", counts: [{ what: "subject:x7abc123", times: 1, first: true }] }],
    ["an unknown field", { ...visit, alias: "chai" }],
    ["an unknown field inside", { screen: "pc", counts: [{ what: "page:home", times: 1, first: true, id: "x" }] }],
    ["too many times", { screen: "pc", counts: [{ what: "page:home", times: 51, first: true }] }],
    ["half a time", { screen: "pc", counts: [{ what: "page:home", times: 1.5, first: true }] }],
    ["another screen", { screen: "watch", counts: visit.counts }],
    ["the same thing twice", { screen: "pc", counts: [visit.counts[1], visit.counts[1]] }],
    ["two visitors in one", { screen: "pc", counts: [visit.counts[0], { what: "visit:back", times: 1, first: true }] }],
    ["a long list", { screen: "pc", counts: COUNTABLE.slice(1, COUNTS_PER_REQUEST + 2).map((what) => ({ what, times: 1, first: true })) }],
  ])("refuses %s", async (_name, body) => {
    expect((await post(body)).status).toBe(400);
    expect(rows()).toEqual([]);
  });

  it("refuses another website", async () => {
    expect((await post(visit).set("Sec-Fetch-Site", "same-site")).status).toBe(403);
    expect(rows()).toEqual([]);
  });

  it("has its own limit, and leaves the global one alone", async () => {
    for (let i = 0; i < COUNTS_PER_IP; i += 50) await Promise.all(Array.from({ length: 50 }, () => post(visit)));
    expect((await post(visit)).status).toBe(429);
    expect((await request(t.app).get("/api/subjects")).status).toBe(200);
  });
});

describe("GET /api/admin/numbers", () => {
  it("is for the owner only", async () => {
    expect((await request(t.app).get("/api/admin/numbers")).status).toBe(401);
    expect((await numbers("", "wrong")).status).toBe(401);
    const agent = request.agent(t.app);
    await agent.post("/api/session").send({});
    expect((await agent.get("/api/admin/numbers")).status).toBe(401);
  });

  it("refuses another period or field", async () => {
    expect((await numbers("?days=5000")).status).toBe(400);
    expect((await numbers("?days=7&who=me")).status).toBe(400);
  });

  it("gives the totals of the period", async () => {
    await post(visit);
    await post({ screen: "pc", counts: [{ what: "visit:back", times: 1, first: true }, { what: "page:mock", times: 1, first: true }, { what: "subject:ds", times: 1, first: true }, { what: "did:start-mock", times: 1, first: true }] });
    const res = await numbers("?days=7");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    const body = res.body as NumbersResponse;
    expect(body.days).toHaveLength(7);
    expect(body.days.at(-1)).toEqual({ day: istDay(), new: 1, back: 1 });
    expect(body.screens).toEqual({ phone: 1, pc: 1 });
    expect(body.pages).toEqual([{ name: "home", times: 2, people: 1 }, { name: "mock", times: 1, people: 1 }]);
    expect(body.subjects).toEqual([{ name: "ds", times: 1, people: 1 }]);
    expect(body.actions).toEqual([{ name: "start-mock", times: 1, people: 1 }]);
    expect(body.hours).toHaveLength(24);
    expect(body.hours.reduce((a, b) => a + b)).toBe(3);
  });

  it("counts in IST days and hours, and leaves out what is older", () => {
    const now = Date.UTC(2026, 11, 22, 19, 0); // 00:30 IST on 23 Dec
    const one = { screen: "phone" as const, counts: [{ what: "visit:new", times: 1, first: true }, { what: "page:home", times: 1, first: true }] };
    addCounts(t.db, one, now);
    addCounts(t.db, one, now - 6 * DAY_MS);
    addCounts(t.db, one, now - 7 * DAY_MS);
    const n = readNumbers(t.db, 7, now);
    expect(n.days.map((d) => d.day)).toEqual(["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23"]);
    expect(n.days.map((d) => d.new)).toEqual([1, 0, 0, 0, 0, 0, 1]);
    expect(n.hours[0]).toBe(2);
  });
});

describe("countedPage", () => {
  it.each([
    ["/", "home", null],
    ["/s/ds", "radar", "ds"],
    ["/s/DS/mock/", "mock", "ds"],
    ["/s/k3x9q2ab/papers/0123", "papers", "own"],
    ["/s/ds/nope", "not-found", null],
    ["/upload/abc", "add-paper", null],
    ["/i/SECRETCODE", "invite", null],
    ["/squad/join/ABCDEFGH", "join-squad", null],
    ["/somebody@example.com", "not-found", null],
  ])("%s is %s", (path, page, subject) => {
    expect(countedPage(path)).toEqual({ page, subject });
  });

  it("leaves out the owner's page", () => {
    expect(countedPage("/admin")).toBeNull();
  });

  it("only ever gives names that are on the list", () => {
    for (const path of ["/", "/s/ds", "/s/zz9", "/x", "/account"]) {
      const c = countedPage(path)!;
      expect(COUNTABLE).toContain(`page:${c.page}`);
      if (c.subject) expect(COUNTABLE).toContain(`subject:${c.subject}`);
    }
  });
});
