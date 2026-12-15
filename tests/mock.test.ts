import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildMock, mockSlots, MOCK_MARKS, scoreMock, slotMarks, type Mock } from "../shared/mock.js";
import { computeRadar } from "../shared/radar.js";
import { SubjectFileSchema } from "../shared/subject.js";

const ds = SubjectFileSchema.parse(JSON.parse(readFileSync(new URL("../data/subjects/ds.json", import.meta.url), "utf8")));
const radar = computeRadar(ds);
const SEEDS = Array.from({ length: 200 }, (_, i) => `seed-${i}`);
const total = (m: Mock) => mockSlots(m).reduce((sum, s) => sum + slotMarks(s), 0);
const options = (m: Mock) => mockSlots(m).flatMap((s) => s.options);
const all = MOCK_MARKS.flatMap((marks) => SEEDS.map((seed) => buildMock(ds, radar, { marks, seed })));

describe("buildMock on the real DS data (200 seeds × 40/60/80)", () => {
  it("adds up to exactly the marks asked for, overall and per section", () => {
    for (const m of all) {
      expect(total(m), m.seed).toBe(m.marks);
      for (const s of m.sections) {
        expect(s.questions.flatMap((q) => q.slots).reduce((sum, x) => sum + slotMarks(x), 0)).toBe(s.marks);
      }
    }
  });

  it("always has at least one side quest, labelled as one", () => {
    const never = new Set(radar.sideQuests.map((t) => t.topic));
    for (const m of all) {
      const side = options(m).filter((o) => o.source.kind === "side-quest");
      expect(side.length, `${m.marks} ${m.seed}`).toBeGreaterThanOrEqual(1);
      for (const o of options(m)) expect(o.source.kind === "side-quest").toBe(never.has(o.question.topic));
    }
  });

  it("never repeats a question or two askings of the same one", () => {
    for (const m of all) {
      const keys = options(m).map((o) => o.question.repeatGroup ?? o.question.id);
      expect(new Set(keys).size, m.seed).toBe(keys.length);
    }
  });

  it("prints every question with the marks it really carried, and no unreadable ones", () => {
    for (const m of all) {
      for (const s of mockSlots(m)) for (const o of s.options) expect(o.question.marks).toBe(s.marks);
      expect(options(m).some((o) => o.question.unclear)).toBe(false);
    }
  });

  it("copies the latest paper: same sections, balanced, with its OR pairs", () => {
    for (const m of all) {
      expect(m.patternYear).toBe(2026);
      expect(m.sections.map((s) => s.name)).toEqual(["Section I", "Section II"]);
      expect(m.sections.map((s) => s.marks)).toEqual([m.marks / 2, m.marks / 2]);
      const pairs = mockSlots(m).filter((s) => s.options.length > 1);
      expect(pairs.length).toBeGreaterThan(0);
      for (const p of pairs) expect([p.attempt, p.options.length]).toEqual([1, 2]);
    }
  });

  it("is mostly past questions with roughly a quarter from the AI pool", () => {
    for (const marks of MOCK_MARKS) {
      const share = { pyq: 0, ai: 0, "side-quest": 0 };
      const mocks = all.filter((m) => m.marks === marks);
      for (const m of mocks) {
        for (const s of mockSlots(m)) for (const o of s.options) share[o.source.kind] += slotMarks(s) / s.options.length / marks / mocks.length;
      }
      expect(share.pyq, `${marks} pyq`).toBeGreaterThan(0.55);
      expect(share.ai, `${marks} ai`).toBeGreaterThan(0.17);
      expect(share.ai, `${marks} ai`).toBeLessThan(0.33);
    }
  });

  it("labels repeat offenders with every year they were asked", () => {
    const o = all.flatMap(options).find((x) => x.question.repeatGroup === "avl-construct")!;
    expect(o.source).toEqual({ kind: "pyq", years: [2023, 2024, 2025] });
  });

  it("same seed gives the same paper, another seed a different one", () => {
    const ids = (seed: string) => options(buildMock(ds, radar, { marks: 60, seed })).map((o) => o.question.id);
    expect(ids("a")).toEqual(ids("a"));
    expect(ids("a")).not.toEqual(ids("b"));
  });

  it("keeps topics that left the syllabus out", () => {
    const old = structuredClone(ds);
    old.syllabusTopics.find((t) => t.topic === "AVL trees")!.inCurrentSyllabus = false;
    const r = computeRadar(old);
    for (const seed of SEEDS.slice(0, 50)) {
      expect(options(buildMock(old, r, { marks: 80, seed })).some((o) => o.question.topic === "AVL trees")).toBe(false);
    }
  });
});

describe("scoreMock", () => {
  const m = buildMock(ds, radar, { marks: 60, seed: "score" });

  it("gives full marks when every answer is full, counting one option per OR", () => {
    const full = Object.fromEntries(mockSlots(m).flatMap((s) => s.options.map((o) => [o.question.id, s.marks])));
    expect(scoreMock(m, full)).toEqual({ obtained: 60, total: 60, percent: 100 });
  });

  it("counts the best option of a choice, clamps bad input and treats blanks as 0", () => {
    expect(scoreMock(m, {})).toEqual({ obtained: 0, total: 60, percent: 0 });
    const pair = mockSlots(m).find((s) => s.options.length === 2)!;
    const [a, b] = pair.options.map((o) => o.question.id) as [string, string];
    expect(scoreMock(m, { [a]: 1, [b]: 2.5 }).obtained).toBe(2.5);
    expect(scoreMock(m, { [a]: 999, [b]: -4 }).obtained).toBe(pair.marks);
  });
});
