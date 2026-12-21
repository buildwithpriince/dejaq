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
      started: false,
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

describe("started", () => {
  it("is true for a subject this device has practised, and for nobody else", async () => {
    const t = makeTestApp();
    try {
      const device = async () => (await request(t.app).post("/api/session")).headers["set-cookie"]![0]!.split(";")[0]!;
      const [mine, other] = [await device(), await device()];
      const ds = async (cookie: string) =>
        ((await request(t.app).get("/api/subjects").set("Cookie", cookie)).body as SubjectsResponse).subjects.find((s) => s.code === "ds");
      expect((await ds(mine))?.started).toBe(false);
      await request(t.app).post("/api/practice/rate").set("Cookie", mine).send({ questionId: "ds-ai-q01", rating: "kinda" });
      expect((await ds(mine))?.started).toBe(true);
      expect((await ds(other))?.started).toBe(false);
    } finally {
      t.cleanup();
    }
  });
});
