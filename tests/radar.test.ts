import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeRadar, wholePercents } from "../shared/radar.js";
import { SubjectFileSchema } from "../shared/subject.js";
import { fixture } from "./fixtures/subject.js";

const topic = (r: ReturnType<typeof computeRadar>, name: string) => {
  const t = r.topics.find((x) => x.topic === name);
  if (!t) throw new Error(`no topic ${name}`);
  return t;
};

describe("computeRadar on the fixture (OR pair + 'any 3 of 5')", () => {
  const r = computeRadar(fixture());

  it("reports what it is based on", () => {
    expect(r.basedOn).toEqual({ papers: 2, years: [2024, 2025] });
    expect(r.totalMaxMarks).toBe(20);
  });

  it("uses required marks, not printed marks", () => {
    // 2024 Stacks: 4 + 6×½ + 5 × 2×3/5 = 4 + 3 + 6 = 13 (printed marks would say 20)
    expect(topic(r, "Stacks").heat).toEqual({ 2024: 13, 2025: 4 });
    expect(topic(r, "Stacks").marks).toBe(17);
    expect(topic(r, "Queues").heat).toEqual({ 2024: 3, 2025: 0 });
    // every year's heat column adds up to that year's maxMarks
    for (const [year, max] of [[2024, 16], [2025, 4]] as const) {
      expect(r.topics.reduce((sum, t) => sum + t.heat[year]!, 0)).toBe(max);
    }
  });

  it("computes marks share and presence", () => {
    expect(topic(r, "Stacks").marksShare).toBeCloseTo(17 / 20);
    expect(topic(r, "Queues").marksShare).toBeCloseTo(3 / 20);
    expect(topic(r, "Stacks")).toMatchObject({ yearsAsked: 2, presence: 1 });
    expect(topic(r, "Queues")).toMatchObject({ yearsAsked: 1, presence: 0.5 });
  });

  it("lists repeat offenders with their years and marks", () => {
    expect(r.repeatOffenders).toEqual([
      expect.objectContaining({ group: "explain-stack", years: [2024, 2025], count: 2, marks: 8, topic: "Stacks" }),
    ]);
  });

  it("splits marks by style, percentages adding to 100", () => {
    const by = Object.fromEntries(r.styleSplit.map((s) => [s.style, s]));
    expect(by.theory).toMatchObject({ marks: 14, percent: 70 });
    expect(by.numerical).toMatchObject({ marks: 6, percent: 30 });
    expect(r.styleSplit.reduce((sum, s) => sum + s.percent, 0)).toBe(100);
  });

  it("side quests are current topics never asked; out-of-syllabus topics are left out", () => {
    expect(r.sideQuests.map((t) => t.topic)).toEqual(["Heaps"]);
  });

  it("clock it = highest presence, never an out-of-syllabus topic", () => {
    expect(r.clockIt?.topic).toBe("Stacks");
    const s = fixture();
    s.syllabusTopics[0]!.inCurrentSyllabus = false; // Stacks dropped from the syllabus
    expect(computeRadar(s).clockIt?.topic).toBe("Queues");
  });

  it("breaks a presence tie by marks share", () => {
    const s = fixture();
    // Make Queues appear in 2025 too, with fewer marks than Stacks.
    s.questions.push({ ...s.questions.at(-1)!, id: "xx-2025-endsem-q2", qno: "2", topic: "Queues", repeatGroup: undefined, marks: 1 });
    s.papers[1]!.maxMarks = 5;
    const r2 = computeRadar(s);
    expect(topic(r2, "Queues").presence).toBe(1);
    expect(r2.clockIt?.topic).toBe("Stacks");
  });

  it("drops repeat groups that only repeat within one year", () => {
    const s = fixture();
    s.papers[1]!.year = 2024;
    s.papers[1]!.session = "midsem";
    s.papers[1]!.paperId = "xx-2024-midsem";
    s.questions.at(-1)!.paperId = "xx-2024-midsem";
    expect(computeRadar(s).repeatOffenders).toEqual([]);
  });
});

describe("wholePercents", () => {
  it("adds up to exactly 100", () => {
    expect(wholePercents([1, 1, 1])).toEqual([34, 33, 33]);
    expect(wholePercents([2, 0, 0, 0])).toEqual([100, 0, 0, 0]);
    expect(wholePercents([0, 0])).toEqual([0, 0]);
  });
});

describe("computeRadar on data/subjects/ds.json", () => {
  const ds = SubjectFileSchema.parse(
    JSON.parse(readFileSync(new URL("../data/subjects/ds.json", import.meta.url), "utf8")),
  );
  const r = computeRadar(ds);

  it("is based on 4 papers, 280 marks", () => {
    expect(r.basedOn).toEqual({ papers: 4, years: [2023, 2024, 2025, 2026] });
    expect(r.totalMaxMarks).toBe(280);
  });

  it("every year's heat column adds up to 70", () => {
    for (const y of r.basedOn.years) {
      expect(r.topics.reduce((sum, t) => sum + t.heat[y]!, 0)).toBeCloseTo(70, 4);
    }
  });

  it("AVL trees: hand-checked heat (OR options count half)", () => {
    // 2023 Q3(1) 8 · 2024 Q3(2)(i) 10/2 · 2025 Q3(c) 7 + Q4(b)(i) 6/2 · 2026 Q2(b)(i) 6/2
    expect(topic(r, "AVL trees").heat).toEqual({ 2023: 8, 2024: 5, 2025: 10, 2026: 3 });
    expect(topic(r, "AVL trees")).toMatchObject({ marks: 26, yearsAsked: 4, presence: 1 });
  });

  it("clock it is AVL trees (4 of 4 years, beats graph representation on marks)", () => {
    expect(topic(r, "Graph terminology and representation")).toMatchObject({ yearsAsked: 4, marks: 22 });
    expect(r.clockIt?.topic).toBe("AVL trees");
  });

  it("the top repeat offender is AVL construction, asked in 3 years", () => {
    expect(r.repeatOffenders).toHaveLength(10);
    expect(r.repeatOffenders[0]).toMatchObject({ group: "avl-construct", years: [2023, 2024, 2025], count: 3 });
  });

  it("style split covers all 280 marks", () => {
    expect(r.styleSplit.reduce((sum, s) => sum + s.marks, 0)).toBeCloseTo(280, 4);
    expect(r.styleSplit.reduce((sum, s) => sum + s.percent, 0)).toBe(100);
  });

  it("side quests are the syllabus topics no paper asked", () => {
    expect(r.sideQuests.map((t) => t.topic)).toEqual(
      expect.arrayContaining(["Threaded binary trees", "Radix sort", "Deques"]),
    );
    expect(r.sideQuests.every((t) => t.yearsAsked === 0)).toBe(true);
  });
});
