import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { awardStamp } from "../server/lib/db/events.js";
import { beat, startSession } from "../server/lib/db/focus.js";
import { AURA, liveStreak, mockAura, nextStreak, nextTier, streakAura, tierOf } from "../shared/aura.js";
import { boardStatus } from "../shared/focus.js";
import { DAY_MS, istDayStart } from "../shared/time.js";
import type { FocusResponse, MeResponse } from "../shared/types.js";
import { makeTestApp, subjectsWithCm } from "./helpers.js";

const store = subjectsWithCm();
const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
/** A Wednesday, 10:00 IST. */
const START = Date.UTC(2026, 11, 23, 4, 30);

let t: ReturnType<typeof makeTestApp>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  t = makeTestApp({ subjects: store });
});
afterEach(() => {
  t.cleanup();
  vi.useRealTimers();
});
const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

const cookieOf = (res: request.Response) => (res.headers["set-cookie"] as unknown as string[])[0]!.split(";")[0]!;
const newDevice = async () => cookieOf(await request(t.app).post("/api/session"));
const post = (path: string, cookie: string | null, body: object) => {
  const r = request(t.app).post(`/api${path}`);
  return (cookie ? r.set("Cookie", cookie) : r).send(body);
};
const me = async (cookie: string) => (await request(t.app).get("/api/me").set("Cookie", cookie)).body as MeResponse;
const idOf = (n = 0) => t.db.prepare("SELECT id FROM devices ORDER BY rowid").pluck().all()[n] as string;
const start = async (cookie: string, body: object = { kind: "focus", subject: "ds" }) =>
  (await post("/focus/start", cookie, body)).body as FocusResponse;

/** Focuses for `minutes`, straight through the database functions. */
function focus(deviceId: string, minutes: number) {
  const s = startSession(t.db, { deviceId, subject: "ds", kind: "focus", phoneDown: false, now: Date.now() })!;
  for (let i = 0; i < minutes * 2; i++) {
    wait(30 * SEC);
    beat(t.db, { deviceId, id: s.id, activeMs: 30 * SEC, now: Date.now(), end: i === minutes * 2 - 1 });
  }
}

describe("rules", () => {
  it("tiers, bonuses and streaks", () => {
    expect([0, 499, 500, 1500, 4000, 9999, 10000].map(tierOf)).toEqual([
      "NPC", "NPC", "side character", "plot armor", "final boss", "final boss", "aura god",
    ]);
    expect(nextTier(499)?.from).toBe(500);
    expect(nextTier(10_000)).toBeNull();
    expect([0, 75, 100].map(mockAura)).toEqual([40, 78, 90]);
    expect([1, 9, 10, 40].map(streakAura)).toEqual([10, 90, 100, 100]);
    const lateYesterday = { day: 3, at: istDayStart(START) - 1 };
    expect(nextStreak(lateYesterday, START)).toBe(4);
    expect(nextStreak({ day: 3, at: istDayStart(START) - DAY_MS - 1 }, START)).toBe(1);
    expect(liveStreak(lateYesterday, START)).toBe(3);
    expect(liveStreak(lateYesterday, START + DAY_MS)).toBe(0);
  });

  it("the board reads a session like SPEC §6 says", () => {
    const s = { kind: "focus" as const, phoneDown: false, startedAt: 0, lastBeatAt: 0, endedAt: null };
    expect(boardStatus(null, 0)).toBe("landed");
    expect(boardStatus(s, 89 * SEC)).toBe("boarding");
    expect(boardStatus(s, 91 * SEC)).toBe("landed");
    expect(boardStatus({ ...s, lastBeatAt: 2 * MIN }, 2 * MIN)).toBe("in flight");
    expect(boardStatus({ ...s, lastBeatAt: 2 * MIN, phoneDown: true }, 2 * MIN)).toBe("phone down");
    expect(boardStatus({ ...s, lastBeatAt: 2 * MIN, endedAt: 2 * MIN }, 2 * MIN)).toBe("landed");
    expect(boardStatus({ ...s, kind: "break" }, 14 * MIN)).toBe("break");
    expect(boardStatus({ ...s, kind: "break" }, 16 * MIN + 1)).toBe("landed");
  });
});

describe("focus timer", () => {
  it("needs a session and a clean body", async () => {
    for (const path of ["/focus/start", "/focus/beat", "/focus/end", "/mock/start", "/mock/finish"]) {
      expect((await post(path, null, {})).status, path).toBe(401);
    }
    const cookie = await newDevice();
    const sessionId = "a".repeat(32);
    for (const [path, body] of [
      ["/focus/start", {}],
      ["/focus/start", { kind: "nap" }],
      ["/focus/start", { kind: "focus", subject: "DS" }],
      ["/focus/start", { kind: "focus", minutes: 300 }],
      ["/focus/beat", { sessionId }],
      ["/focus/beat", { sessionId: "x", activeMs: 1 }],
      ["/focus/beat", { sessionId, activeMs: -1 }],
      ["/focus/end", { sessionId, activeMs: 1, aura: 9 }],
    ] as const) {
      expect((await post(path, cookie, body)).status, `${path} ${JSON.stringify(body)}`).toBe(400);
    }
    expect((await post("/focus/start", cookie, { kind: "focus", subject: "cm" })).status).toBe(403);
    expect((await post("/focus/start", cookie, { kind: "focus", subject: "zz" })).status).toBe(404);
    expect((await post("/focus/beat", cookie, { sessionId, activeMs: 1 })).status).toBe(404);
  });

  it("10 minutes phone-down with a beat every 30 s is 10 aura", async () => {
    const cookie = await newDevice();
    const { id } = await start(cookie, { kind: "focus", subject: "ds", phoneDown: true });
    for (let i = 1; i <= 20; i++) {
      wait(30 * SEC);
      const res = await post("/focus/beat", cookie, { sessionId: id, activeMs: 30 * SEC });
      expect(res.status).toBe(200);
      expect(res.body.aura).toEqual({ gained: i % 2 ? 0 : 1, total: Math.floor(i / 2), stamps: [] });
    }
    expect(await me(cookie)).toMatchObject({ aura: { total: 10, week: 10 }, focus: { today: 10, sinceBreak: 10 } });
  });

  it("never believes more time than really passed", async () => {
    const cookie = await newDevice();
    const { id } = await start(cookie);
    const claim = () => post("/focus/beat", cookie, { sessionId: id, activeMs: HOUR });
    expect((await claim()).status).toBe(429); // too soon
    for (let i = 0; i < 4; i++) {
      wait(30 * SEC);
      await claim();
    }
    expect((await me(cookie)).aura.total).toBe(2);
    wait(HOUR); // hidden for an hour, then claims all of it
    expect((await claim()).body).toMatchObject({ countedMs: 2 * MIN + 90 * SEC, aura: { gained: 1 } });
  });

  it("doesn't count the time the tab was hidden", async () => {
    const cookie = await newDevice();
    const { id } = await start(cookie);
    wait(80 * SEC);
    const res = await post("/focus/beat", cookie, { sessionId: id, activeMs: 10 * SEC });
    expect(res.body.countedMs).toBe(10 * SEC);
  });

  it("keeps one session per device, and another device can't touch it", async () => {
    const [mine, theirs] = [await newDevice(), await newDevice()];
    const first = await start(mine);
    wait(30 * SEC);
    expect((await start(mine)).id).toBe(first.id); // a reload carries on
    expect((await start(mine, { kind: "focus", subject: "ds", phoneDown: true })).id).toBe(first.id);
    expect((await post("/focus/beat", theirs, { sessionId: first.id, activeMs: 1 })).status).toBe(404);
    const second = await start(mine, { kind: "focus" });
    expect(second.id).not.toBe(first.id);
    wait(30 * SEC);
    expect((await post("/focus/beat", mine, { sessionId: first.id, activeMs: 30 * SEC })).status).toBe(404);
    expect((await post("/focus/end", mine, { sessionId: second.id, activeMs: 30 * SEC })).status).toBe(200);
    expect((await post("/focus/end", mine, { sessionId: second.id, activeMs: 0 })).status).toBe(404);
  });

  it("stops at 300 minutes a day and goes on the next IST day", async () => {
    const cookie = await newDevice();
    focus(idOf(), 305);
    const day1 = 300 + streakAura(1);
    expect((await me(cookie)).aura.total).toBe(day1);
    wait(DAY_MS);
    focus(idOf(), 2);
    expect((await me(cookie)).aura.total).toBe(day1 + 2);
  });

  it("heartbeats have their own limit, so a hostel on one wifi isn't locked out", async () => {
    const sessionId = "a".repeat(32);
    for (let i = 0; i < 320; i++) await post("/focus/beat", null, { sessionId, activeMs: 0 }).expect(401);
    expect((await request(t.app).get("/api/health")).status).toBe(200);
  });

  it("limits heartbeats per device", async () => {
    const cookie = await newDevice();
    const codes: number[] = [];
    for (let i = 0; i < 21; i++) codes.push((await post("/focus/beat", cookie, { sessionId: "a".repeat(32), activeMs: 0 })).status);
    expect(codes.filter((c) => c === 404)).toHaveLength(20);
    expect(codes.at(-1)).toBe(429);
  });
});

describe("streak and LOCKED IN", () => {
  it("25 minutes a day for 7 IST days", async () => {
    const cookie = await newDevice();
    const id = idOf();
    const day = (d: number) => vi.setSystemTime(START + d * DAY_MS);
    focus(id, 24);
    expect((await me(cookie)).streak).toBe(0);
    for (let d = 1; d <= 6; d++) {
      day(d);
      focus(id, 26);
    }
    expect(await me(cookie)).toMatchObject({ streak: 6, stamps: [], progress: { LOCKED_IN: { done: 6, of: 7 } } });
    day(7);
    focus(id, 25);
    const now = await me(cookie);
    expect(now.streak).toBe(7);
    expect(now.stamps.map((s) => s.stamp)).toEqual(["LOCKED_IN"]);
    const bonus = [1, 2, 3, 4, 5, 6, 7].reduce((sum, n) => sum + streakAura(n), 0);
    expect(now.aura.total).toBe(24 + 6 * 26 + 25 + bonus + AURA.stamp);
    day(9); // a day off
    expect((await me(cookie)).streak).toBe(0);
    focus(id, 25);
    expect((await me(cookie)).streak).toBe(1);
  });
});

describe("breaks and TOUCH GRASS", () => {
  it("opens after 45 focus minutes, and 5 ended on time earn the stamp", async () => {
    const cookie = await newDevice();
    const id = idOf();
    const takeBreak = () => post("/focus/start", cookie, { kind: "break" });
    focus(id, 44);
    expect((await takeBreak()).status).toBe(403);
    focus(id, 1);
    for (let i = 1; i <= 6; i++) {
      const b = await takeBreak();
      expect(b.status).toBe(200);
      expect(b.body.sinceBreak).toBe(0);
      wait(i === 1 ? 17 * MIN : 15 * MIN); // the first one runs late
      const end = await post("/focus/end", cookie, { sessionId: b.body.id, activeMs: 0 });
      expect(end.body.aura.stamps).toEqual(i === 6 ? ["TOUCH_GRASS"] : []);
      expect((await takeBreak()).status).toBe(403); // not twice in a row
      // Under the 300 minutes a day, so every minute counts.
      if (i === 3) wait(DAY_MS);
      if (i < 6) focus(id, 45);
    }
  });

  it("a break started again elsewhere keeps its clock", async () => {
    const cookie = await newDevice();
    focus(idOf(), 45);
    const first = await start(cookie, { kind: "break" });
    expect(first.elapsedMs).toBe(0);
    wait(6 * MIN);
    const again = await start(cookie, { kind: "break" });
    expect([again.id, again.elapsedMs]).toEqual([first.id, 6 * MIN]);
  });

  it("locking back in ends a break too", async () => {
    const cookie = await newDevice();
    focus(idOf(), 45);
    await post("/focus/start", cookie, { kind: "break" });
    wait(5 * MIN);
    await start(cookie);
    expect((await me(cookie)).progress.TOUCH_GRASS).toEqual({ done: 1, of: 5 });
  });
});

describe("mock papers and NOT COOKED", () => {
  const begin = async (cookie: string) => (await post("/mock/start", cookie, { subject: "ds" })).body.id as string;
  const finish = (cookie: string, mockId: string, marksObtained: number, marksTotal = 80) =>
    post("/mock/finish", cookie, { mockId, marksObtained, marksTotal });

  it("pays 40 + half the score, once, and stamps 75%", async () => {
    const cookie = await newDevice();
    const first = await begin(cookie);
    wait(90 * MIN);
    expect((await finish(cookie, first, 59)).body).toEqual({ result: "ok", aura: { gained: 77, total: 77, stamps: [] } });
    expect((await finish(cookie, first, 80)).status).toBe(404);
    const second = await begin(cookie);
    wait(90 * MIN);
    expect((await finish(cookie, second, 60)).body.aura).toEqual({ gained: 78 + AURA.stamp, total: 255, stamps: ["NOT_COOKED"] });
  });

  it("pays nothing for a paper finished in under 10 minutes", async () => {
    const cookie = await newDevice();
    const quick = await begin(cookie);
    wait(9 * MIN);
    expect((await finish(cookie, quick, 80)).body).toMatchObject({ result: "too-fast", aura: { gained: 0, stamps: [] } });
  });

  it("rejects bad marks, locked subjects and someone else's paper", async () => {
    const [mine, theirs] = [await newDevice(), await newDevice()];
    const id = await begin(mine);
    wait(HOUR);
    expect((await finish(theirs, id, 80)).status).toBe(404);
    for (const [got, of] of [[81, 80], [-1, 80], [10, 50]] as const) expect((await finish(mine, id, got, of)).status).toBe(400);
    expect((await post("/mock/start", mine, { subject: "cm" })).status).toBe(403);
    expect((await post("/mock/start", mine, { subject: "oopj" })).status).toBe(404);
    expect((await post("/mock/start", mine, {})).status).toBe(400);
  });
});

describe("practice aura and its stamps", () => {
  const rate = (cookie: string, questionId: string, rating = "kinda") => post("/practice/rate", cookie, { questionId, rating });
  const [Q1, Q2] = [...store.questionIds.get("ds")!] as [string, string];

  it("5 each, 5 more for nailing it on the second try, nothing for a card that isn't due", async () => {
    const cookie = await newDevice();
    expect((await rate(cookie, Q1, "cooked")).body.aura.gained).toBe(5);
    expect((await rate(cookie, Q1, "nailed")).body.aura.gained).toBe(0); // straight away
    await rate(cookie, Q2, "cooked");
    wait(DAY_MS);
    expect((await rate(cookie, Q2, "nailed")).body.aura).toMatchObject({ gained: 10, total: 20 });
  });

  it.each([["LORE_KEEPER", "repeats"], ["SIDE_QUEST_HERO", "sideQuests"]] as const)(
    "%s once every one of the %s is practised",
    async (stamp, goal) => {
      const cookie = await newDevice();
      const goals = store.goals.get("ds")![goal];
      expect(goals.length).toBeGreaterThan(0);
      const earned: string[][] = [];
      for (const ids of goals) earned.push((await rate(cookie, ids[0]!)).body.aura.stamps);
      expect(earned.at(-1)).toContain(stamp);
      expect(earned.slice(0, -1).flat()).not.toContain(stamp);
      expect((await me(cookie)).progress[stamp]).toEqual({ done: goals.length, of: goals.length });
    },
  );

  it("every stamp goal of DS can be reached in practice mode", () => {
    const { repeats, sideQuests } = store.goals.get("ds")!;
    const ids = store.questionIds.get("ds")!;
    const all = [...repeats, ...sideQuests];
    expect(all.every((g) => g.length > 0 && g.every((id) => ids.has(id)))).toBe(true);
  });
});

describe("aura totals", () => {
  it("are the sum of the events, and a stamp pays once", async () => {
    const cookie = await newDevice();
    expect(awardStamp(t.db, idOf(), "LEGEND", START)).toBe(true);
    expect(awardStamp(t.db, idOf(), "LEGEND", START)).toBe(false);
    expect((await me(cookie)).aura.total).toBe(AURA.stamp);
    expect((await request(t.app).get("/api/subjects").set("Cookie", cookie)).body.aura).toBe(AURA.stamp);
    wait(7 * DAY_MS);
    expect((await me(cookie)).aura).toEqual({ total: AURA.stamp, week: 0 });
  });
});
