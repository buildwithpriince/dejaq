import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadSubjects } from "../server/lib/subjects.js";
import type { SubjectsResponse } from "../shared/types.js";
import { fixture } from "./fixtures/subject.js";
import { makeTestApp } from "./helpers.js";

describe("GET /api/subjects", () => {
  let t: ReturnType<typeof makeTestApp>;
  beforeAll(() => {
    t = makeTestApp();
  });
  afterAll(() => t.cleanup());

  it("lists all six subjects with their status, without a session", async () => {
    const res = await request(t.app).get("/api/subjects");
    expect(res.status).toBe(200);
    const { subjects, alias } = res.body as SubjectsResponse;
    expect(alias).toBeNull();
    expect(res.headers["cache-control"]).toBe("private, no-cache");
    expect(subjects.map((s) => [s.code, s.status])).toEqual([
      ["ds", "open"],
      ["oopj", "soon"],
      ["am3", "soon"],
      ["cm", "locked"],
      ["elec", "locked"],
      ["comm", "locked"],
    ]);
  });

  it("gives counts for a ready subject and none for the others", async () => {
    const { subjects } = (await request(t.app).get("/api/subjects")).body as SubjectsResponse;
    expect(subjects[0]).toMatchObject({
      code: "ds",
      papers: 4,
      years: [2023, 2024, 2025, 2026],
      questions: 62,
      clockIt: "AVL trees",
      repeats: 10,
      mine: false,
    });
    expect(subjects[3]).toEqual({ code: "cm", name: "Combinatorial Methods", shortName: "CM", status: "locked" });
  });
});

describe("GET /api/subjects/:code", () => {
  let t: ReturnType<typeof makeTestApp>;
  beforeAll(() => {
    t = makeTestApp();
  });
  afterAll(() => t.cleanup());

  it("returns an open subject's data without a session", async () => {
    const res = await request(t.app).get("/api/subjects/ds");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.headers["cache-control"]).toBe("private, no-cache");
    expect(res.body.code).toBe("ds");
    expect(res.body.questions).toHaveLength(62);
  });

  it("revalidates with an ETag", async () => {
    const first = await request(t.app).get("/api/subjects/ds");
    const etag = first.headers["etag"];
    expect(etag).toBeTruthy();
    const second = await request(t.app).get("/api/subjects/ds").set("If-None-Match", etag!);
    expect(second.status).toBe(304);
  });

  it("rejects a malformed code with a generic 400", async () => {
    for (const bad of ["DS", "d", "ds.json", "a-b", "x".repeat(9)]) {
      const res = await request(t.app).get(`/api/subjects/${bad}`);
      expect(res.status, bad).toBe(400);
      expect(res.body).toEqual({ error: "bad request" });
    }
  });

  it("404s an unknown subject", async () => {
    const res = await request(t.app).get("/api/subjects/zz");
    expect(res.status).toBe(404);
  });

  it("403s a locked subject", async () => {
    const res = await request(t.app).get("/api/subjects/cm");
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "classified" });
  });

  it("404s an open subject whose data isn't ready", async () => {
    const res = await request(t.app).get("/api/subjects/oopj");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not ready yet" });
  });
});

describe("loadSubjects", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "dejaq-subjects-"));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("skips (and logs) a file that fails validation instead of crashing", () => {
    const bad = { ...fixture(), code: "ds" }; // fixture paperIds start with xx-, so ds fails
    writeFileSync(join(dir, "ds.json"), JSON.stringify(bad));
    writeFileSync(join(dir, "oopj.json"), "{not json");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const store = loadSubjects(dir);
    expect(store.json.size).toBe(0);
    expect(store.summaries(new Set()).find((s) => s.code === "ds")?.status).toBe("soon");
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
});

describe("the student's own list", () => {
  let t: ReturnType<typeof makeTestApp>;
  beforeAll(() => {
    t = makeTestApp();
  });
  afterAll(() => t.cleanup());
  const device = async () => (await request(t.app).post("/api/session")).headers["set-cookie"]![0]!.split(";")[0]!;
  const mine = async (cookie: string) =>
    ((await request(t.app).get("/api/subjects").set("Cookie", cookie)).body as SubjectsResponse).subjects.filter((s) => s.mine).map((s) => s.code);
  const put = (cookie: string | null, body: object, code = "ds") => {
    const r = request(t.app).put(`/api/subjects/${code}/mine`);
    return (cookie ? r.set("Cookie", cookie) : r).send(body);
  };

  it("takes a subject with a tap and lets go of it again, for this student only", async () => {
    const [me, other] = [await device(), await device()];
    expect(await mine(me)).toEqual([]);
    await put(me, { mine: true }).expect(204);
    await put(me, { mine: true }).expect(204); // twice is once
    expect(await mine(me)).toEqual(["ds"]);
    expect(await mine(other)).toEqual([]);
    await put(other, { mine: false }).expect(204);
    expect(await mine(me)).toEqual(["ds"]);
    await put(me, { mine: false }).expect(204);
    expect(await mine(me)).toEqual([]);
  });

  it("practising puts it there too, also after it was taken off", async () => {
    const me = await device();
    const rate = (questionId: string) => request(t.app).post("/api/practice/rate").set("Cookie", me).send({ questionId, rating: "kinda" }).expect(200);
    await rate("ds-ai-q01");
    expect(await mine(me)).toEqual(["ds"]);
    await put(me, { mine: false }).expect(204);
    expect(await mine(me)).toEqual([]);
    await new Promise((r) => setTimeout(r, 5)); // the next card is later than the tap
    await rate("ds-ai-q02");
    expect(await mine(me)).toEqual(["ds"]);
  });

  it("needs a session, a clean body and a subject this student can open", async () => {
    const me = await device();
    await put(null, { mine: true }).expect(401);
    for (const bad of [{}, { mine: 1 }, { mine: true, extra: 1 }]) await put(me, bad).expect(400);
    await put(me, { mine: true }, "DS").expect(400);
    await put(me, { mine: true }, "cm").expect(403); // locked
    await put(me, { mine: true }, "oopj").expect(404); // no papers yet
    await put(me, { mine: true }, "zz").expect(404);
    expect(await mine(me)).toEqual([]);
  });
});
