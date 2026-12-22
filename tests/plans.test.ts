import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { joinPlans } from "../server/lib/db/plans.js";
import { PLANS_PER_DEVICE } from "../shared/plan.js";
import { makeTestApp } from "./helpers.js";

const PLAN = { exam: "2027-01-20", made: "2026-12-22", skip: [], done: ["Trees|AVL trees"] };
const OWN = "myabcdefghij";

describe("/api/plans/:code", () => {
  let t: ReturnType<typeof makeTestApp>;
  beforeAll(() => {
    t = makeTestApp();
  });
  afterAll(() => t.cleanup());
  const device = async () => (await request(t.app).post("/api/session")).headers["set-cookie"]![0]!.split(";")[0]!;
  const lastId = () => {
    const ids = t.db.prepare("SELECT id FROM devices ORDER BY rowid").pluck().all() as string[];
    return ids[ids.length - 1]!; // the device made last
  };
  const get = (cookie: string | null, code = "ds") => {
    const r = request(t.app).get(`/api/plans/${code}`);
    return cookie ? r.set("Cookie", cookie) : r;
  };
  const put = (cookie: string | null, body: object, code = "ds") => {
    const r = request(t.app).put(`/api/plans/${code}`);
    return (cookie ? r.set("Cookie", cookie) : r).send(body);
  };

  it("keeps a countdown, gives it back, and forgets it", async () => {
    const me = await device();
    await get(me).expect(404);
    await put(me, PLAN).expect(204);
    expect((await get(me).expect(200)).body).toEqual(PLAN);
    await put(me, { ...PLAN, done: [] }).expect(204);
    expect((await get(me)).body.done).toEqual([]);
    await put(me, PLAN, OWN).expect(204);
    expect((await get(me, OWN)).body).toEqual(PLAN);
    await request(t.app).delete("/api/plans/ds").set("Cookie", me).expect(204);
    await get(me).expect(404);
  });

  it("refuses bad input", async () => {
    const me = await device();
    await put(me, { ...PLAN, exam: "2027-02-30" }).expect(400);
    await put(me, { ...PLAN, extra: 1 }).expect(400);
    await put(me, { ...PLAN, done: Array.from({ length: 501 }, (_, i) => `u|t${i}`) }).expect(400);
    await put(me, { ...PLAN, done: ["x".repeat(261)] }).expect(400);
    await put(me, PLAN, "nosuch").expect(400);
    await put(me, PLAN, "my-oopj").expect(400);
    await get(me, "NOSUCH").expect(400);
  });

  it("needs a session", async () => {
    await get(null).expect(401);
    await put(null, PLAN).expect(401);
    await request(t.app).delete("/api/plans/ds").expect(401);
  });

  it("never shows one student's countdown to another", async () => {
    const [me, other] = [await device(), await device()];
    await put(me, PLAN).expect(204);
    await get(other).expect(404);
    await request(t.app).delete("/api/plans/ds").set("Cookie", other).expect(204);
    expect((await get(me).expect(200)).body).toEqual(PLAN);
  });

  it("keeps at most so many countdowns, but always lets one be changed", async () => {
    const me = await device();
    const id = lastId();
    const insert = t.db.prepare("INSERT INTO plans (device_id, subject, exam, made, skip, done, changed_at) VALUES (?, ?, ?, ?, '[]', '[]', 1)");
    for (let i = 0; i < PLANS_PER_DEVICE; i++) insert.run(id, `x${i}`, PLAN.exam, PLAN.made);
    await put(me, PLAN).expect(409);
    const some = t.db.prepare("SELECT subject FROM plans WHERE device_id = ? LIMIT 1").pluck().get(id) as string;
    t.db.prepare("UPDATE plans SET subject = 'ds' WHERE device_id = ? AND subject = ?").run(id, some);
    await put(me, PLAN).expect(204);
  });

  it("logging in keeps the newer plan of a subject and moves the rest", async () => {
    await device();
    await device();
    const [from, to] = t.db.prepare("SELECT id FROM devices ORDER BY rowid DESC LIMIT 2").pluck().all().reverse() as string[];
    const row = t.db.prepare("INSERT INTO plans (device_id, subject, exam, made, skip, done, changed_at) VALUES (?, ?, ?, ?, '[]', '[]', ?)");
    row.run(from, "ds", "2027-01-01", PLAN.made, 5);
    row.run(to, "ds", "2027-02-02", PLAN.made, 9);
    row.run(from, OWN, "2027-03-03", PLAN.made, 1);
    row.run(to, "cm", "2027-04-04", PLAN.made, 1);
    joinPlans(t.db, from!, to!);
    expect(t.db.prepare("SELECT device_id AS d, subject, exam FROM plans WHERE device_id IN (?, ?) ORDER BY subject").all(from, to)).toEqual([
      { d: to, subject: "cm", exam: "2027-04-04" },
      { d: to, subject: "ds", exam: "2027-02-02" },
      { d: to, subject: OWN, exam: "2027-03-03" },
    ]);
  });
});
