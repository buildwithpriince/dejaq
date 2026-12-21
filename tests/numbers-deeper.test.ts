// The deeper numbers: where visits came from, how long pages stayed open, speed, errors, the period
// before, one thing day by day, and the app's own totals.
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addCounts, readAppTotals, readNumbers } from "../server/lib/db/numbers.js";
import { APP_TOTALS, COUNTABLE, sourceOf, speedBand, stayBand, type NumbersResponse, type TrendResponse } from "../shared/numbers.js";
import { DAY_MS, istDay } from "../shared/time.js";
import { makeTestApp } from "./helpers.js";

const ADMIN = "numbers-test-admin-token-0123456789";
let t: ReturnType<typeof makeTestApp>;
beforeEach(() => {
  t = makeTestApp({ env: { ADMIN_TOKEN: ADMIN } });
});
afterEach(() => t.cleanup());

const post = (body: unknown) => request(t.app).post("/api/count").send(body as object);
const trend = (query: string, token = ADMIN) => request(t.app).get(`/api/admin/numbers/trend${query}`).set("x-admin-token", token);
const line = (what: string, first = true) => ({ what, times: 1, first });

describe("sourceOf", () => {
  const PHONE = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36";
  it.each([
    ["", PHONE, null, "typed"],
    ["https://dejaq.embarko.app/s/ds", PHONE, null, "typed"],
    ["not an address", PHONE, null, "typed"],
    ["https://www.google.com/", PHONE, null, "google"],
    ["https://www.google.co.in/", PHONE, null, "google"],
    ["android-app://com.google.android.googlequicksearchbox/", PHONE, null, "google"],
    ["android-app://com.whatsapp/", PHONE, null, "whatsapp"],
    ["https://l.wl.co/", PHONE, null, "whatsapp"],
    ["https://web.whatsapp.com/", PHONE, null, "whatsapp"],
    ["https://l.instagram.com/", PHONE, null, "instagram"],
    ["", `${PHONE} Instagram 360.0.0`, null, "instagram"],
    ["", `${PHONE} [FBAN/FB4A;FBAV/450]`, null, "other-social"],
    ["https://m.youtube.com/", PHONE, null, "youtube"],
    ["https://duckduckgo.com/", PHONE, null, "other-search"],
    ["https://t.co/abc", PHONE, null, "other-social"],
    ["https://www.reddit.com/r/msu", PHONE, null, "other-social"],
    ["https://someblog.example/post", PHONE, null, "other-site"],
    ["https://notgoogle.com/", PHONE, null, "other-site"],
    ["", PHONE, "share", "shared-link"],
    ["https://www.google.com/", PHONE, "share", "shared-link"],
    ["", PHONE, "instagram", "instagram"],
    ["", PHONE, "whatever-someone-typed", "typed"],
  ])("%s %s from=%s is %s", (referrer, agent, from, is) => {
    expect(sourceOf(referrer, agent, from, "dejaq.embarko.app")).toBe(is);
  });

  it("only ever gives a word that can be counted", () => {
    for (const r of ["", "https://a.b/", "android-app://x/", "https://google.evil.example/"])
      expect(COUNTABLE).toContain(`from:${sourceOf(r, "", null, "x")}`);
  });
});

describe("bands", () => {
  it("cuts time on a page at 10 seconds and 1 minute", () => {
    expect([0, 9_999, 10_000, 59_999, 60_000, 3_600_000].map(stayBand)).toEqual(["short", "short", "mid", "mid", "long", "long"]);
  });
  it("cuts speed at 1, 3 and 10 seconds", () => {
    expect([200, 999, 1000, 2999, 3000, 9999, 39_000].map(speedBand)).toEqual(["fast", "fast", "ok", "ok", "slow", "slow", "very-slow"]);
  });
});

describe("POST /api/count, the new kinds", () => {
  it("takes a source, a stay, a speed and an error", async () => {
    const res = await post({
      screen: "phone",
      counts: [line("visit:new"), line("page:radar"), line("from:whatsapp"), line("stay:home:long"), line("speed:slow"), line("error:recovered")],
    });
    expect(res.status).toBe(204);
  });

  it.each([
    ["an address as the source", "from:https://wa.me/123"],
    ["a source not on the list", "from:tiktok"],
    ["a stay band not on the list", "stay:home:forever"],
    ["a stay of a page not on the list", "stay:admin:long"],
    ["a speed in ms", "speed:1234"],
    ["an error message", "error:TypeError: x is undefined"],
  ])("refuses %s", async (_name, what) => {
    expect((await post({ screen: "pc", counts: [line(what)] })).status).toBe(400);
  });
});

describe("GET /api/admin/numbers, deeper", () => {
  it("gives sources, stays, speed per screen and errors", async () => {
    await post({ screen: "phone", counts: [line("visit:new"), line("from:whatsapp"), line("speed:fast"), line("stay:radar:short"), line("stay:radar:long")] });
    await post({ screen: "pc", counts: [line("visit:back"), line("from:google"), line("speed:very-slow"), line("error:crash"), line("stay:mock:mid")] });
    await post({ screen: "phone", counts: [line("stay:radar:short", false)] });
    const res = await request(t.app).get("/api/admin/numbers?days=7").set("x-admin-token", ADMIN);
    const n = res.body as NumbersResponse;
    expect(n.sources).toEqual([
      { name: "google", times: 1, people: 1 },
      { name: "whatsapp", times: 1, people: 1 },
    ]);
    expect(n.stays).toEqual([
      { page: "radar", short: 2, mid: 0, long: 1 },
      { page: "mock", short: 0, mid: 1, long: 0 },
    ]);
    expect(n.speed).toEqual({ phone: { fast: 1, ok: 0, slow: 0, "very-slow": 0 }, pc: { fast: 0, ok: 0, slow: 0, "very-slow": 1 } });
    expect(n.errors).toEqual([{ name: "crash", times: 1, people: 1 }]);
    // Stays and sources are not pages: the page list stays what it was.
    expect(n.pages).toEqual([]);
  });

  it("gives the same length of time just before, and only that", () => {
    const now = Date.UTC(2026, 11, 22, 8, 0);
    const one = (what: string, screen: "phone" | "pc" = "phone") => ({ screen, counts: [line(what)] });
    addCounts(t.db, one("visit:new"), now);
    addCounts(t.db, one("visit:new"), now - 7 * DAY_MS);
    addCounts(t.db, one("visit:back", "pc"), now - 13 * DAY_MS);
    addCounts(t.db, one("page:mock"), now - 10 * DAY_MS);
    addCounts(t.db, one("visit:new"), now - 14 * DAY_MS); // older than both periods
    const n = readNumbers(t.db, 7, now);
    expect(n.before).toEqual({ new: 1, back: 1, phone: 1, people: { "visit:new": 1, "visit:back": 1, "page:mock": 1 } });
    expect(n.days.reduce((s, d) => s + d.new, 0)).toBe(1);
  });
});

describe("GET /api/admin/numbers/trend", () => {
  it("is for the owner only", async () => {
    expect((await request(t.app).get("/api/admin/numbers/trend?what=page:home")).status).toBe(401);
    expect((await trend("?what=page:home", "wrong")).status).toBe(401);
    const agent = request.agent(t.app);
    await agent.post("/api/session").send({});
    expect((await agent.get("/api/admin/numbers/trend?what=page:home")).status).toBe(401);
  });

  it.each([
    ["no thing", "?days=7"],
    ["a thing not on the list", "?what=page:/s/ds?me=1"],
    ["another period", "?what=page:home&days=3"],
    ["an unknown field", "?what=page:home&device=x"],
    ["two things", "?what=page:home&what=page:mock"],
  ])("refuses %s", async (_name, query) => {
    expect((await trend(query)).status).toBe(400);
  });

  it("gives one thing per day, quiet days included", async () => {
    await post({ screen: "phone", counts: [line("visit:new"), { what: "page:mock", times: 3, first: true }] });
    await post({ screen: "pc", counts: [line("visit:back"), line("page:mock")] });
    const res = await trend("?what=page:mock&days=7");
    expect(res.status).toBe(200);
    const body = res.body as TrendResponse;
    expect(body.what).toBe("page:mock");
    expect(body.days).toHaveLength(7);
    expect(body.days.at(-1)).toEqual({ day: istDay(), times: 4, people: 2 });
    expect(body.days[0]).toEqual({ day: istDay(Date.now() - 6 * DAY_MS), times: 0, people: 0 });
  });
});

describe("app totals", () => {
  it("counts what the app keeps, all time and in the period", async () => {
    const now = Date.now();
    for (let i = 0; i < 3; i++) await request.agent(t.app).post("/api/session").send({});
    const ids = t.db.prepare("SELECT id FROM devices").pluck().all() as string[];
    t.db.prepare("UPDATE devices SET alias = 'chai_lover', alias_key = 'chai_lover' WHERE id = ?").run(ids[0]);
    t.db.prepare("UPDATE devices SET created_at = ? WHERE id = ?").run(now - 40 * DAY_MS, ids[1]);
    t.db.prepare("INSERT INTO squads (id, name, join_code, created_by, created_at) VALUES ('s1', 'x', 'ABCDEFGH', ?, ?)").run(ids[0], now);
    t.db.prepare("INSERT INTO squad_members (squad_id, device_id, joined_at) VALUES ('s1', ?, ?)").run(ids[0], now);
    t.db.prepare("INSERT INTO mock_runs (id, device_id, subject, started_at, finished_at, percent) VALUES ('m1', ?, 'ds', ?, ?, 70)").run(ids[0], now, now);
    t.db.prepare("INSERT INTO mock_runs (id, device_id, subject, started_at) VALUES ('m2', ?, 'ds', ?)").run(ids[1], now - 40 * DAY_MS);

    const app = readAppTotals(t.db, now - 7 * DAY_MS);
    expect(app.map((a) => a.name)).toEqual([...APP_TOTALS]);
    const get = (name: string) => app.find((a) => a.name === name);
    expect(get("browsers")).toEqual({ name: "browsers", total: 3, recent: 2 });
    expect(get("aliases")).toEqual({ name: "aliases", total: 1, recent: null });
    expect(get("accounts")).toEqual({ name: "accounts", total: 0, recent: null });
    expect(get("squads")).toEqual({ name: "squads", total: 1, recent: 1 });
    expect(get("mocks-started")).toEqual({ name: "mocks-started", total: 2, recent: 1 });
    expect(get("mocks-finished")).toEqual({ name: "mocks-finished", total: 1, recent: 1 });
    expect(get("focus-minutes")).toEqual({ name: "focus-minutes", total: 0, recent: 0 });
  });

  it("are in the owner's numbers, as plain counts", async () => {
    const res = await request(t.app).get("/api/admin/numbers?days=30").set("x-admin-token", ADMIN);
    const app = (res.body as NumbersResponse).app;
    expect(app).toHaveLength(APP_TOTALS.length);
    for (const a of app) expect(Object.keys(a).sort()).toEqual(["name", "recent", "total"]);
  });
});
