import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { purgeNetworkCounts } from "../server/lib/db/invites.js";
import { ALIAS_TRIES_PER_HOUR } from "../server/routes/me.js";
import { DAY_MS, istDay } from "../shared/time.js";
import type { MeResponse, SubjectsResponse } from "../shared/types.js";
import { makeTestApp, subjectsWithCm } from "./helpers.js";

const store = subjectsWithCm();
const QUESTIONS = ["ds-2026-endsem-q1a", "ds-ai-q01", "ds-ai-q02"];

let t: ReturnType<typeof makeTestApp>;
beforeEach(() => {
  t = makeTestApp({ subjects: store });
});
afterEach(() => t.cleanup());

const cookieOf = (res: request.Response) => (res.headers["set-cookie"] as unknown as string[])[0]!.split(";")[0]!;
/** Embarko's two proxies: the client's address comes first, then the edge. */
const from = (ip: string) => `${ip}, 10.0.0.1`;

type Who = { cookie?: string; ip?: string };
function call(method: "get" | "post" | "put" | "delete", path: string, { cookie, ip = "198.51.100.1" }: Who = {}, body?: object) {
  let r = request(t.app)[method](`/api${path}`).set("X-Forwarded-For", from(ip));
  if (cookie) r = r.set("Cookie", cookie);
  return body ? r.send(body) : r;
}
const newDevice = async () => cookieOf(await call("post", "/session"));
const me = async (cookie: string) => (await call("get", "/me", { cookie })).body as MeResponse;
const setAlias = (cookie: string, alias: string, ip?: string) =>
  call("put", "/me/alias", { cookie, ip }, { alias, usesRealName: false });
const claim = (code: string, cookie?: string) => call("post", "/invites/claim", { cookie }, { code });

let n = 0;
/** A new friend opens the link and does what an invite needs, minus `skip`. */
async function friend(code: string, opts: { ip?: string; skip?: "alias" | "radar" | "rating" } = {}) {
  const ip = opts.ip ?? `10.${++n}.0.1`;
  const cookie = cookieOf(await claim(code));
  if (opts.skip !== "alias") await setAlias(cookie, `friend_${++n}`, ip).expect(200);
  if (opts.skip !== "radar") await call("get", "/subjects/ds", { cookie, ip }).expect(200);
  for (const questionId of opts.skip === "rating" ? QUESTIONS.slice(1) : QUESTIONS) {
    await call("post", "/practice/rate", { cookie, ip }, { questionId, rating: "kinda" }).expect(200);
  }
  return cookie;
}
const friends = async (code: string, count: number) => {
  for (let i = 0; i < count; i++) await friend(code);
};
const unlock = (cookie: string, subject = "cm") => call("post", "/unlocks", { cookie }, { subject });

describe("GET /api/me", () => {
  it("needs a session", async () => {
    expect((await call("get", "/me")).status).toBe(401);
  });

  it("starts empty and is never cached", async () => {
    const res = await call("get", "/me", { cookie: await newDevice() });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual({
      signedIn: false,
      alias: null,
      usesRealName: false,
      inviteCode: expect.stringMatching(/^[A-Z2-7]{10}$/),
      invites: { counted: 0, pending: 0 },
      contributions: { pending: 0, approved: 0 },
      unlocksAvailable: 0,
      unlocked: [],
      invited: null,
      aura: { total: 0, week: 0 },
      streak: 0,
      passport: { number: expect.stringMatching(/^DJQ-\d{4}$/), issuedAt: expect.any(Number) },
      stamps: [],
      progress: {
        LOCKED_IN: { done: 0, of: 7 },
        TOUCH_GRASS: { done: 0, of: 5 },
        LORE_KEEPER: { done: 0, of: expect.any(Number) },
        SIDE_QUEST_HERO: { done: 0, of: expect.any(Number) },
      },
      focus: { today: 0, sinceBreak: 0 },
    });
  });
});

describe("PUT /api/me/alias", () => {
  it("saves an alias and shows it to this device only", async () => {
    const [mine, theirs] = [await newDevice(), await newDevice()];
    const res = await call("put", "/me/alias", { cookie: mine }, { alias: "Chai_And_Code", usesRealName: true });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ alias: "Chai_And_Code", usesRealName: true });
    expect(await me(mine)).toMatchObject({ alias: "Chai_And_Code", usesRealName: true });
    expect(((await call("get", "/subjects", { cookie: mine })).body as SubjectsResponse).alias).toBe("Chai_And_Code");
    expect((await me(theirs)).alias).toBeNull();
    expect(((await call("get", "/subjects", { cookie: theirs })).body as SubjectsResponse).alias).toBeNull();
  });

  it("needs a session", async () => {
    expect((await call("put", "/me/alias", {}, { alias: "chai_owl", usesRealName: false })).status).toBe(401);
  });

  it("rejects bad input", async () => {
    const cookie = await newDevice();
    for (const body of [
      {},
      { alias: "chai_owl" },
      { alias: "ab", usesRealName: false },
      { alias: "a".repeat(21), usesRealName: false },
      { alias: "chai owl", usesRealName: false },
      { alias: "<b>chai</b>", usesRealName: false },
      { alias: "चाय_owl", usesRealName: false },
      { alias: "chai_owl\n", usesRealName: false },
      { alias: "chai_owl", usesRealName: "no" },
      { alias: "chai_owl", usesRealName: false, id: "someone-else" },
    ]) {
      expect((await call("put", "/me/alias", { cookie }, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await setAlias(cookie, "b1tch_07")).status).toBe(422);
    expect((await me(cookie)).alias).toBeNull();
  });

  it("keeps aliases unique in any upper or lower case, and frees the old one on a change", async () => {
    const [a, b] = [await newDevice(), await newDevice()];
    await setAlias(a, "sleepy_owl").expect(200);
    const taken = await setAlias(b, "SLEEPY_Owl");
    expect(taken.status).toBe(409);
    expect(taken.body).toEqual({ error: "taken" });
    await setAlias(a, "Sleepy_Owl").expect(200); // your own, recased
    await setAlias(a, "quiet_chai").expect(200);
    await setAlias(b, "sleepy_owl").expect(200);
  });

  it("limits tries per device", async () => {
    const [a, b] = [await newDevice(), await newDevice()];
    for (let i = 0; i < ALIAS_TRIES_PER_HOUR; i++) await setAlias(a, "x").expect(400);
    expect((await setAlias(a, "sleepy_owl")).status).toBe(429);
    await setAlias(b, "sleepy_owl").expect(200);
  });
});

describe("POST /api/invites/claim", () => {
  it("gives a new device a session tied to the inviter", async () => {
    const mine = await newDevice();
    const { inviteCode } = await me(mine);
    const res = await claim(inviteCode);
    expect(res.body).toEqual({ status: "welcome" });
    const friendCookie = cookieOf(res);
    expect((await me(friendCookie)).invited).toEqual({ alias: false, radar: false, rated: 0, counted: false });
    expect((await me(mine)).invites).toEqual({ counted: 0, pending: 1 });
    // Reloading the link changes nothing.
    expect((await claim(inviteCode, friendCookie)).body).toEqual({ status: "welcome" });
    expect((await me(mine)).invites).toEqual({ counted: 0, pending: 1 });
  });

  it("ignores your own link", async () => {
    const mine = await newDevice();
    const { inviteCode } = await me(mine);
    expect((await claim(inviteCode, mine)).body).toEqual({ status: "own" });
    expect((await me(mine)).invites).toEqual({ counted: 0, pending: 0 });
  });

  it("ignores a device that already used déjà q, or joined through someone else", async () => {
    const [a, b, old] = [await newDevice(), await newDevice(), await newDevice()];
    const [codeA, codeB] = [(await me(a)).inviteCode, (await me(b)).inviteCode];
    expect((await claim(codeA, old)).body).toEqual({ status: "known" });
    const joined = cookieOf(await claim(codeA));
    expect((await claim(codeB, joined)).body).toEqual({ status: "known" });
    expect((await me(a)).invites.pending).toBe(1);
    expect((await me(b)).invites.pending).toBe(0);
  });

  it("rejects bad and unknown codes without making a device", async () => {
    for (const body of [{}, { code: "short" }, { code: "abcdefghij" }, { code: "A".repeat(10), inviter: "x" }]) {
      expect((await call("post", "/invites/claim", {}, body)).status, JSON.stringify(body)).toBe(400);
    }
    const res = await claim("A".repeat(10));
    expect(res.status).toBe(404);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});

describe("when an invite counts", () => {
  it.each(["alias", "radar", "rating"] as const)("not without the %s", async (skip) => {
    const mine = await newDevice();
    await friend((await me(mine)).inviteCode, { skip });
    expect((await me(mine)).invites).toEqual({ counted: 0, pending: 1 });
  });

  it("after an alias, a radar and 3 different questions, in any order", async () => {
    const mine = await newDevice();
    const { inviteCode } = await me(mine);
    const noAlias = await friend(inviteCode, { skip: "alias" });
    await setAlias(noAlias, "late_alias").expect(200);
    const noRadar = await friend(inviteCode, { skip: "radar" });
    await call("get", "/subjects/ds", { cookie: noRadar }).expect(200);
    const twoRated = await friend(inviteCode, { skip: "rating" });
    await call("post", "/practice/rate", { cookie: twoRated }, { questionId: QUESTIONS[1], rating: "nailed" }); // same one again
    expect((await me(mine)).invites).toEqual({ counted: 2, pending: 1 });
    expect((await me(noAlias)).invited).toEqual({ alias: true, radar: true, rated: 3, counted: true });
  });

  it("at most 3 a day from one network; the next one counts on another day", async () => {
    const mine = await newDevice();
    const { inviteCode } = await me(mine);
    for (let i = 1; i <= 3; i++) await friend(inviteCode, { ip: `203.0.113.${i}` });
    const fourth = await friend(inviteCode, { ip: "203.0.113.4" });
    expect((await me(mine)).invites).toEqual({ counted: 3, pending: 1 });
    await friend(inviteCode, { ip: "203.0.114.4" }); // another network
    expect((await me(mine)).invites).toEqual({ counted: 4, pending: 1 });

    // A day later: move today's counts into yesterday instead of waiting.
    t.db.prepare("UPDATE invite_ip_limits SET day = ?").run(istDay(Date.now() - DAY_MS));
    await call("post", "/practice/rate", { cookie: fourth, ip: "203.0.113.4" }, { questionId: QUESTIONS[0], rating: "nailed" });
    expect((await me(mine)).invites).toEqual({ counted: 5, pending: 0 });
  });

  it("stores no IP address and drops network hashes after 7 days", async () => {
    const mine = await newDevice();
    await friend((await me(mine)).inviteCode, { ip: "203.0.113.9" });
    const rows = () => t.db.prepare("SELECT * FROM invite_ip_limits").all() as { ip_prefix_hash: string }[];
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.ip_prefix_hash).toMatch(/^[0-9a-f]{64}$/);
    purgeNetworkCounts(t.db, Date.now() + 7 * DAY_MS);
    expect(rows()).toHaveLength(1);
    purgeNetworkCounts(t.db, Date.now() + 8 * DAY_MS);
    expect(rows()).toHaveLength(0);
  });
});

describe("POST /api/unlocks", () => {
  it("two counted invites open one locked subject, for that device only", async () => {
    const [mine, theirs] = [await newDevice(), await newDevice()];
    const { inviteCode } = await me(mine);
    await friends(inviteCode, 1);
    expect((await unlock(mine)).status).toBe(403);
    expect((await call("get", "/subjects/cm", { cookie: mine })).status).toBe(403);
    await friends(inviteCode, 1);
    expect((await me(mine)).unlocksAvailable).toBe(1);

    const res = await unlock(mine);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ unlocked: ["cm"], unlocksAvailable: 0 });
    expect((await unlock(mine)).body).toEqual({ unlocked: ["cm"], unlocksAvailable: 0 }); // a double tap

    const cm = await call("get", "/subjects/cm", { cookie: mine });
    expect(cm.status).toBe(200);
    expect(cm.headers["cache-control"]).toMatch(/private/);
    expect((await call("get", "/practice/cm", { cookie: mine })).status).toBe(200);
    const status = async (cookie?: string) =>
      ((await call("get", "/subjects", { cookie })).body as SubjectsResponse).subjects.find((s) => s.code === "cm");
    expect(await status(mine)).toMatchObject({ status: "open", questions: 9, mine: true }); // and it is on their list
    // Everyone else learns that there are papers, and nothing about what is in them.
    expect(await status()).toEqual({ code: "cm", name: "Combinatorial Methods", shortName: "CM", status: "locked", papers: 2 });

    expect((await call("get", "/subjects/cm", { cookie: theirs })).status).toBe(403);
    expect((await call("get", "/subjects/cm")).status).toBe(403);
    expect((await call("get", "/practice/cm", { cookie: theirs })).status).toBe(403);
    const rate = { questionId: "cm-2024-endsem-q1", rating: "kinda" };
    expect((await call("post", "/practice/rate", { cookie: theirs }, rate)).status).toBe(403);
    expect((await call("post", "/practice/rate", { cookie: mine }, rate)).status).toBe(200);
  });

  it("caps unlocks at 3, however many friends come", async () => {
    const mine = await newDevice();
    await friends((await me(mine)).inviteCode, 8);
    expect(await me(mine)).toMatchObject({ invites: { counted: 8 }, unlocksAvailable: 3 });
    await unlock(mine).expect(200);
    expect((await me(mine)).unlocksAvailable).toBe(2);
  });

  it("never spends an unlock on a subject without papers", async () => {
    const mine = await newDevice();
    await friends((await me(mine)).inviteCode, 2);
    const res = await unlock(mine, "elec");
    expect(res.status).toBe(409);
    expect((await me(mine)).unlocksAvailable).toBe(1);
  });

  it("needs a session and a locked subject", async () => {
    expect((await call("post", "/unlocks", {}, { subject: "cm" })).status).toBe(401);
    const cookie = await newDevice();
    for (const subject of ["ds", "zz"]) expect((await unlock(cookie, subject)).status, subject).toBe(404);
    for (const body of [{}, { subject: "CM" }, { subject: "cm", via: "contribution" }]) {
      expect((await call("post", "/unlocks", { cookie }, body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it("a friend who deletes everything and comes back is not a second friend", async () => {
    const mine = await newDevice();
    const { inviteCode } = await me(mine);
    await friends(inviteCode, 1);
    const second = await friend(inviteCode);
    await unlock(mine).expect(200);
    await call("delete", "/me", { cookie: second }).expect(204);
    expect((await me(mine)).unlocksAvailable).toBe(0);
    await friends(inviteCode, 1);
    expect(await me(mine)).toMatchObject({ invites: { counted: 2 }, unlocksAvailable: 0, unlocked: ["cm"] });
  });
});

describe("DELETE /api/me", () => {
  it("removes every row of this device, and nobody else's", async () => {
    const mine = await newDevice();
    const { inviteCode } = await me(mine);
    await setAlias(mine, "gone_soon").expect(200);
    await friends(inviteCode, 2);
    await unlock(mine).expect(200);
    await call("post", "/practice/rate", { cookie: mine }, { questionId: QUESTIONS[0], rating: "kinda" }).expect(200);
    const { id } = t.db.prepare("SELECT id FROM devices WHERE alias = 'gone_soon'").get() as { id: string };

    // Every other table that can name this device: a row straight into the database.
    const run = (sql: string, ...args: unknown[]) => t.db.prepare(sql).run(...args);
    run("INSERT INTO squads (id, name, join_code, created_by, created_at) VALUES ('solo', 's', 'c1', ?, 0), ('shared', 's', 'c2', ?, 0)", id, id);
    const other = t.db.prepare("SELECT id FROM devices WHERE id <> ?").pluck().get(id) as string;
    run("INSERT INTO squad_members VALUES ('solo', ?, 0), ('shared', ?, 0), ('shared', ?, 0)", id, id, other);
    run("INSERT INTO sessions_focus (id, device_id, kind, started_at, last_beat_at) VALUES ('f', ?, 'focus', 0, 0)", id);
    run("INSERT INTO mock_runs (id, device_id, subject, started_at) VALUES ('m', ?, 'ds', 0)", id);
    run("INSERT INTO my_subjects VALUES (?, 'ds', 1, 0)", id);
    run("INSERT INTO events (device_id, type, created_at) VALUES (?, 'practice', 0)", id);
    run("INSERT INTO stamps VALUES (?, 'LEGEND', 0)", id);
    run("INSERT INTO uploads (id, device_id, subject, file_path, mime, purpose, status, created_at) VALUES ('u', ?, 'ds', 'x', 'x', 'personal', 'ready', 0)", id);
    run("INSERT INTO reports (id, device_id, target_type, target_id, reason, created_at) VALUES ('r', ?, 'question', 'q', 'x', 0), ('about', ?, 'alias', ?, 'x', 0)", id, other, id);

    const tables = t.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all() as string[];
    const mentions = () =>
      tables.filter((name) => t.db.prepare(`SELECT * FROM "${name}"`).all().some((row) => JSON.stringify(row).includes(id)));
    expect(mentions().sort()).toEqual(
      ["devices", "events", "invite_credits", "mock_runs", "my_subjects", "practice_state", "reports", "sessions_focus", "squad_members", "squads", "stamps", "unlocks", "uploads"],
    );

    const res = await call("delete", "/me", { cookie: mine });
    expect(res.status).toBe(204);
    expect((res.headers["set-cookie"] as unknown as string[])[0]).toMatch(/^dq_sid=;.*Expires=Thu, 01 Jan 1970/);
    expect(mentions()).toEqual([]);
    for (const [table, left] of [["uploads", 0], ["reports", 0], ["squads", 1], ["devices", 2], ["practice_state", 6]] as const) {
      expect(t.db.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get(), table).toBe(left);
    }

    expect((await call("get", "/me", { cookie: mine })).status).toBe(401); // the old cookie is dead
    expect((await claim(inviteCode)).status).toBe(404); // and so is the link
    await setAlias(await newDevice(), "gone_soon").expect(200); // the alias is free again
  });

  it("needs a session and takes no fields", async () => {
    expect((await call("delete", "/me")).status).toBe(401);
    const cookie = await newDevice();
    expect((await call("delete", "/me", { cookie }, { id: "someone-else" })).status).toBe(400);
    expect((await call("get", "/me", { cookie })).status).toBe(200);
  });
});
