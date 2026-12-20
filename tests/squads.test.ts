import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addEvent } from "../server/lib/db/events.js";
import { SQUAD_MAX, SQUAD_NAME } from "../shared/squad.js";
import { DAY_MS, istWeekStart } from "../shared/time.js";
import type { AdminQueueResponse, MeResponse, SquadLiveResponse } from "../shared/types.js";
import { makeTestApp } from "./helpers.js";

const START = Date.UTC(2026, 11, 23, 4, 30); // a Wednesday
const ADMIN = "test-admin-token-0123456789-0123456789";

let t: ReturnType<typeof makeTestApp>;
let n = 0;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  t = makeTestApp({ env: { ADMIN_TOKEN: ADMIN } });
});
afterEach(() => {
  t.cleanup();
  vi.useRealTimers();
});
const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

type Person = { cookie: string; id: string; alias: string | null };
async function person(alias: string | null = `flyer_${++n}`): Promise<Person> {
  const res = await request(t.app).post("/api/session");
  const cookie = (res.headers["set-cookie"] as unknown as string[])[0]!.split(";")[0]!;
  const id = t.db.prepare("SELECT id FROM devices ORDER BY rowid DESC LIMIT 1").pluck().get() as string;
  if (alias) await request(t.app).put("/api/me/alias").set("Cookie", cookie).send({ alias, usesRealName: false }).expect(200);
  return { cookie, id, alias };
}
function call(method: "get" | "post" | "delete", path: string, who: Person | null, body?: object) {
  let r = request(t.app)[method](`/api${path}`);
  if (who) r = r.set("Cookie", who.cookie);
  return body ? r.send(body) : r;
}
const create = async (who: Person, name = "the backbenchers") => (await call("post", "/squads", who, { name })).body.id as string;
const live = (id: string, who: Person | null) => call("get", `/squads/${id}/live`, who);
const board = async (id: string, who: Person) => (await live(id, who)).body as SquadLiveResponse;
const join = (code: string, who: Person) => call("post", "/squads/join", who, { code });
async function squadOf(size: number) {
  const people = [await person()];
  const id = await create(people[0]!);
  const { code } = await board(id, people[0]!);
  for (let i = 1; i < size; i++) {
    people.push(await person());
    wait(1000); // joined one after the other
    await join(code, people[i]!).expect(200);
  }
  return { id, code, people };
}
const refOf = async (id: string, viewer: Person, who: Person) =>
  (await board(id, viewer)).members.find((m) => m.alias === who.alias)!.ref;
const give = (who: Person, value: number, at = Date.now()) => addEvent(t.db, { deviceId: who.id, type: "mock", value, at });

describe("making and joining", () => {
  it("creates a squad, and a friend joins with the code", async () => {
    const { id, code, people } = await squadOf(2);
    expect(code).toMatch(/^[A-Z2-7]{8}$/);
    const seen = await board(id, people[1]!);
    expect(seen.name).toBe("the backbenchers");
    expect(seen.members.map((m) => [m.alias, m.you, m.creator])).toEqual([
      [people[0]!.alias, false, true],
      [people[1]!.alias, true, false],
    ]);
    expect((await call("get", "/squad", people[1]!)).body).toEqual({ squad: { id, name: "the backbenchers" } });
    await join(code, people[1]!).expect(200); // the link again: still in, once
    expect((await board(id, people[1]!)).members).toHaveLength(2);
  });

  it("never shows device ids", async () => {
    const { id, people } = await squadOf(2);
    const { text } = await live(id, people[0]!);
    for (const p of people) expect(text).not.toContain(p.id);
  });

  it("needs a session, an alias, a decent name and a real code", async () => {
    const [a, anon] = [await person(), await person(null)];
    const code = "A".repeat(8);
    expect((await call("post", "/squads", null, { name: "abc" })).status).toBe(401);
    expect((await call("get", "/squad", null)).status).toBe(401);
    expect((await call("post", "/squads/join", null, { code })).status).toBe(401);
    expect((await call("post", "/squads", anon, { name: "abc" })).body).toEqual({ error: "no-alias" });
    expect((await join(code, anon)).body).toEqual({ error: "no-alias" });
    for (const name of ["ab", "a".repeat(30), "  squad", "<b>hi</b>", "---"]) {
      expect((await call("post", "/squads", a, { name })).status, name).toBe(400);
    }
    expect((await call("post", "/squads", a, { name: "the b1tches" })).status).toBe(422);
    expect((await join("nope", a)).status).toBe(400);
    expect((await join(code, a)).status).toBe(404);
    expect((await call("post", "/squads", a, { name: "abc", createdBy: "x" })).status).toBe(400);
    expect(SQUAD_NAME.test("the backbenchers")).toBe(true);
  });

  it(`holds ${SQUAD_MAX}, and a device is in one squad at a time`, async () => {
    const { code, people } = await squadOf(SQUAD_MAX);
    const late = await person();
    expect((await join(code, late)).body).toEqual({ error: "full" });
    const other = await create(late);
    expect((await call("post", "/squads", late, { name: "second one" })).body).toEqual({ error: "in-squad" });
    expect((await join((await board(other, late)).code, people[3]!)).body).toEqual({ error: "in-squad" });
  });
});

describe("members only", () => {
  it("403 for everyone else, on every squad route, whether the squad exists or not", async () => {
    const { id, people } = await squadOf(2);
    const stranger = await person();
    const ref = await refOf(id, people[0]!, people[1]!);
    for (const squad of [id, "0".repeat(32)]) {
      const seen = await live(squad, stranger);
      expect(seen.status).toBe(403);
      expect(seen.body).toEqual({ error: "members only" });
      expect((await call("delete", `/squads/${squad}/members/me`, stranger)).status).toBe(403);
      expect((await call("delete", `/squads/${squad}/members/${ref}`, stranger)).status).toBe(403);
      expect((await call("post", `/squads/${squad}/rotate-code`, stranger)).status).toBe(403);
    }
    for (const res of [
      await live(id, null),
      await call("delete", `/squads/${id}/members/me`, null),
      await call("delete", `/squads/${id}/members/${ref}`, null),
      await call("post", `/squads/${id}/rotate-code`, null),
    ]) expect(res.status).toBe(401);
    expect((await live("x", stranger)).status).toBe(400);
    expect((await board(id, people[0]!)).members).toHaveLength(2);
  });

  it("the creator removes a member, which also kills the old link; members can't", async () => {
    const { id, code, people } = await squadOf(3);
    const [boss, b, c] = people as [Person, Person, Person];
    const remove = (ref: string, who: Person) => call("delete", `/squads/${id}/members/${ref}`, who);
    const refC = await refOf(id, boss, c);
    expect((await remove(refC, b)).status).toBe(403);
    expect((await call("post", `/squads/${id}/rotate-code`, b)).status).toBe(403);
    expect((await remove("nope", boss)).status).toBe(400);
    expect((await remove("0".repeat(16), boss)).status).toBe(404);
    expect((await remove(await refOf(id, boss, boss), boss)).status).toBe(404);

    expect((await remove(refC, boss)).status).toBe(204);
    expect((await live(id, c)).status).toBe(403);
    expect((await join(code, c)).status).toBe(404);
    const next = (await call("post", `/squads/${id}/rotate-code`, boss)).body.code as string;
    expect(next).not.toBe(code);
    expect((await board(id, b)).code).toBe(next);
    await join(next, c).expect(200);
  });

  it("when the creator leaves or deletes everything, the longest-standing member takes over", async () => {
    const { id, people } = await squadOf(3);
    const [a, b, c] = people as [Person, Person, Person];
    const creator = async () => (await board(id, c)).members.find((m) => m.creator)?.alias;
    await call("delete", `/squads/${id}/members/me`, a).expect(204);
    expect(await creator()).toBe(b.alias);
    expect((await call("get", "/squad", a)).body).toEqual({ squad: null });
    await call("delete", "/me", b).expect(204);
    expect(await creator()).toBe(c.alias);
    await call("delete", `/squads/${id}/members/me`, c).expect(204);
    expect(t.db.prepare("SELECT COUNT(*) FROM squads").pluck().get()).toBe(0);
  });
});

describe("the board", () => {
  it("shows a friend's focus at the next poll, then phone down, then landed", async () => {
    const { id, people } = await squadOf(2);
    const [a, b] = people as [Person, Person];
    const friend = async () => (await board(id, a)).members[1]!;
    expect((await friend()).status).toBe("landed");
    const s = (await call("post", "/focus/start", b, { kind: "focus", subject: "ds" })).body.id as string;
    expect(await friend()).toMatchObject({ status: "boarding", subject: "ds" });
    for (let i = 0; i < 5; i++) {
      wait(30_000);
      await call("post", "/focus/beat", b, { sessionId: s, activeMs: 30_000 }).expect(200);
    }
    expect(await friend()).toMatchObject({ status: "in flight", elapsedMs: 150_000, aura: 2 });
    expect((await board(id, a)).todaySeconds).toBe(150);
    await call("post", "/focus/start", b, { kind: "focus", subject: "ds", phoneDown: true }).expect(200);
    expect((await friend()).status).toBe("phone down");
    wait(91_000);
    expect(await friend()).toMatchObject({ status: "landed", subject: null, elapsedMs: 0 });
    expect((await board(id, a)).todaySeconds).toBe(120);
  });

  it("counts lifetime aura and this week, and hands out titles", async () => {
    const { id, people } = await squadOf(2);
    const [a, b] = people as [Person, Person];
    const week = istWeekStart(START);
    give(a, 500, week - 8 * DAY_MS);
    give(b, 40, week);
    await call("post", "/practice/rate", b, { questionId: "ds-ai-q01", rating: "kinda" }).expect(200);
    // The same card again before it is due: no aura, and no way to "most solved".
    for (let i = 0; i < 5; i++) await call("post", "/practice/rate", b, { questionId: "ds-ai-q01", rating: "kinda" }).expect(200);
    const { members, titles } = await board(id, a);
    expect(members.map((m) => [m.aura, m.weekAura])).toEqual([[500, 0], [45, 45]]);
    expect(titles.improved).toEqual({ ref: members[1]!.ref, value: 45 });
    expect(titles.streak).toBeNull();
    expect(titles.solved).toEqual({ ref: members[1]!.ref, value: 1 });
  });
});

describe("MAIN CHARACTER", () => {
  const stamps = async (p: Person) => ((await call("get", "/me", p)).body as MeResponse).stamps.map((s) => s.stamp);

  it("goes to #1 of a finished week in a squad of 3, once the week is over", async () => {
    const { id, people } = await squadOf(3);
    const [a, b, c] = people as [Person, Person, Person];
    give(a, 10);
    give(b, 30);
    give(c, 20);
    await live(id, a);
    expect(await stamps(b)).toEqual([]);
    vi.setSystemTime(istWeekStart(START) + 7 * DAY_MS);
    give(a, 999); // the new week doesn't change the old one
    await live(id, a);
    expect(await stamps(b)).toEqual(["MAIN_CHARACTER"]);
    expect([...(await stamps(a)), ...(await stamps(c))]).toEqual([]);
    expect((await board(id, a)).members.find((m) => m.alias === b.alias)!.aura).toBe(130);
  });

  it("not in a squad of 2, not for a quiet week, and leaving doesn't change who won", async () => {
    const [two, quiet, left] = [await squadOf(2), await squadOf(3), await squadOf(3)];
    give(two.people[0]!, 50);
    give(left.people[0]!, 50);
    wait(7 * DAY_MS);
    await call("delete", `/squads/${left.id}/members/me`, left.people[2]!).expect(204);
    expect(await stamps(left.people[0]!)).toEqual(["MAIN_CHARACTER"]);
    for (const p of [...two.people, ...quiet.people]) expect(await stamps(p)).toEqual([]);
  });
});

describe("reports", () => {
  const decide = (id: string, decision: string) =>
    request(t.app).post(`/api/admin/reports/${id}`).set("x-admin-token", ADMIN).send({ decision });
  const queue = async () =>
    ((await request(t.app).get("/api/admin/queue").set("x-admin-token", ADMIN)).body as AdminQueueResponse).reports;
  const Q = "ds-ai-q01";

  it("a flagged question reaches the admin queue once per device, and can be dismissed", async () => {
    const [a, b] = [await person(), await person()];
    const report = { targetType: "question", targetId: Q, reason: "wrong-points" };
    await call("post", "/reports", a, report).expect(204);
    await call("post", "/reports", a, { ...report, reason: "wrong-text", note: "  typo in part 2 " }).expect(204);
    await call("post", "/reports", b, report).expect(204);
    const list = await queue();
    expect(list.map((r) => [r.reason, r.note])).toEqual(
      expect.arrayContaining([["wrong-text", "typo in part 2"], ["wrong-points", null]]),
    );
    expect(list).toHaveLength(2);
    const { id } = list[0]!;
    expect((await decide(id, "reset-alias")).status).toBe(404);
    expect((await decide(id, "dismiss")).status).toBe(204);
    expect((await decide(id, "dismiss")).status).toBe(404);
    expect(await queue()).toEqual([]); // the other report was about the same question
  });

  it("a squad mate's alias can be reported and reset, a stranger's can't", async () => {
    const { id, people } = await squadOf(2);
    const [a, b] = people as [Person, Person];
    const stranger = await person();
    const report = { targetType: "alias", targetId: await refOf(id, a, b), reason: "offensive" };
    expect((await call("post", "/reports", stranger, report)).status).toBe(404);
    expect((await call("post", "/reports", b, report)).status).toBe(404); // yourself
    await call("post", "/reports", a, report).expect(204);
    const [r] = await queue();
    expect(r).toMatchObject({ targetType: "alias", target: b.alias });
    expect((await decide(r!.id, "reset-alias")).status).toBe(204);
    expect((await board(id, a)).members[1]!.alias).toBeNull();
  });

  it("needs a session, a known target and clean input; the decision needs the token", async () => {
    const a = await person();
    const ok = { targetType: "question", targetId: Q, reason: "wrong-text" };
    expect((await call("post", "/reports", null, ok)).status).toBe(401);
    expect((await call("post", "/reports", a, { ...ok, targetId: "ds-ai-q99" })).status).toBe(404);
    for (const bad of [{}, { ...ok, reason: "offensive" }, { ...ok, note: "x".repeat(600) }, { ...ok, by: "me" }, { ...ok, targetType: "squad" }]) {
      expect((await call("post", "/reports", a, bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await request(t.app).post(`/api/admin/reports/${"a".repeat(32)}`).send({ decision: "dismiss" })).status).toBe(401);
    expect((await decide("a".repeat(32), "burn")).status).toBe(400);
  });
});
