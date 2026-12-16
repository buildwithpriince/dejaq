// The "not sure" rule, and an uploaded paper in the radar and in mocks.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildMock, mockSlots, slotMarks } from "../shared/mock.js";
import { computeRadar } from "../shared/radar.js";
import { SubjectFileSchema } from "../shared/subject.js";
import { alreadyHave, notSure, openPicks, personalRadar, withUploads, type UploadedPaper } from "../shared/upload.js";

const ds = SubjectFileSchema.parse(JSON.parse(readFileSync(new URL("../data/subjects/ds.json", import.meta.url), "utf8")));
const m = (topic: string, confidence: number) => ({ topic, confidence });

/** 20 marks: AVL 5, quick OR merge 5, and a 10-mark near-tie. */
function upload(year = 2022): UploadedPaper {
  const paperId = `ds-${year}-endsem`;
  const q = (n: number, marks: number, choiceGroup?: string) => ({
    id: `${paperId}-q${n}`, paperId, qno: String(n), text: `uploaded question ${n}`, marks,
    style: "theory" as const, source: "upload" as const, ...(choiceGroup ? { choiceGroup } : {}),
  });
  return {
    paper: { paperId, year, session: "endsem", maxMarks: 20, sections: [{ name: "Paper", attempt: 1, of: 1 }], choiceGroups: [{ id: "c1", attempt: 1, of: 2 }] },
    questions: [q(1, 5), q(2, 5, "c1"), q(3, 5, "c1"), q(4, 10)],
    matches: {
      [`${paperId}-q1`]: { options: [m("AVL trees", 0.95)] },
      [`${paperId}-q2`]: { options: [m("Quick sort", 0.9)] },
      [`${paperId}-q3`]: { options: [m("Merge sort", 0.9)] },
      [`${paperId}-q4`]: { options: [m("General trees", 0.75), m("AVL trees", 0.7)] },
    },
  };
}

describe("not sure: X or Y?", () => {
  it.each([
    [[m("a", 0.9)], false],
    [[m("a", 0.7)], false],
    [[m("a", 0.69)], true],
    [[m("a", 0.9), m("b", 0.8)], true], // exactly 0.1 apart, despite floating point
    [[m("a", 0.9), m("b", 0.79)], false],
    [[], true],
  ])("%j → %s", (options, asks) => expect(notSure(options)).toBe(asks));

  it("the student's pick closes the question and wins over a confident guess", () => {
    const u = upload();
    expect(openPicks(u).map((q) => q.qno)).toEqual(["4"]);
    u.matches["ds-2022-endsem-q4"]!.picked = "Radix sort";
    u.matches["ds-2022-endsem-q1"]!.picked = "General trees";
    expect(openPicks(u)).toEqual([]);
    const heat = (t: string) => personalRadar(ds, u).topics.find((x) => x.topic === t)!.heat[2022];
    expect([heat("Radix sort"), heat("General trees"), heat("AVL trees")]).toEqual([10, 5, 0]);
  });
});

describe("personal radar", () => {
  it("adds the paper's required marks as one more year and changes nothing else", () => {
    const [before, after] = [computeRadar(ds), personalRadar(ds, upload())];
    expect(after.basedOn).toEqual({ papers: before.basedOn.papers + 1, years: [2022, ...before.basedOn.years] });
    expect(after.totalMaxMarks).toBe(before.totalMaxMarks + 20);
    expect(after.topics.reduce((sum, t) => sum + t.heat[2022]!, 0)).toBe(20);
    expect(after.topics.find((t) => t.topic === "Quick sort")!.heat[2022]).toBe(2.5); // half of an OR pair
    for (const t of before.topics) expect(after.topics.find((x) => x.topic === t.topic)!.heat).toMatchObject(t.heat);
  });

  it("never counts a paper twice", () => {
    expect(alreadyHave(ds, upload(2025))).toBe(true);
    expect(withUploads(ds, [upload(2025)])).toBe(ds);
    expect(withUploads(ds, [upload(), upload()]).papers).toHaveLength(ds.papers.length + 1);
  });
});

describe("uploads in mocks", () => {
  it("can appear, marked as yours, without changing the paper's structure or total", () => {
    const u = upload(2026 + 1); // newer than any paper of ours: still not the template
    const subject = withUploads(ds, [u], { sureOnly: true });
    const radar = computeRadar(subject);
    let seen = 0;
    for (let i = 0; i < 150; i++) {
      const mock = buildMock(subject, radar, { marks: 60, seed: `u${i}` });
      expect(mock.patternYear).toBe(Math.max(...ds.years));
      expect(mockSlots(mock).reduce((sum, s) => sum + slotMarks(s), 0)).toBeCloseTo(60);
      for (const o of mockSlots(mock).flatMap((s) => s.options)) {
        if (o.question.source !== "upload") continue;
        seen++;
        expect(o.source).toEqual({ kind: "upload", year: 2027 });
        expect(o.question.qno).not.toBe("4"); // its topic is still open
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
