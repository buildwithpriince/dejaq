import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { markRepeats, samePaper } from "../shared/repeats.js";
import type { Question, SubjectFile } from "../shared/subject.js";

const ds = JSON.parse(readFileSync(new URL("../data/subjects/ds.json", import.meta.url), "utf8")) as SubjectFile;
const pairs = (questions: readonly Question[]) => {
  const out = new Set<string>();
  for (const a of questions)
    for (const b of questions) if (a.id < b.id && a.paperId !== b.paperId && a.repeatGroup && a.repeatGroup === b.repeatGroup) out.add(`${a.id} ${b.id}`);
  return out;
};

describe("finding repeats without AI", () => {
  it("on our hand-marked papers: finds 5 of 12, and nothing that isn't one", () => {
    const real = pairs(ds.questions);
    const found = pairs(markRepeats(ds.questions));
    expect(real.size).toBe(12);
    expect([...found].filter((p) => !real.has(p))).toEqual([]);
    expect(found.size).toBe(5);
  });

  it("only across papers and only on the same topic", () => {
    const q = (id: string, paperId: string, topic: string) => ({ ...ds.questions[0]!, id, paperId, topic, text: "Trace Dijkstra's algorithm from node A." });
    expect(pairs(markRepeats([q("a", "p1", "Graphs"), q("b", "p2", "Graphs")])).size).toBe(1);
    expect(markRepeats([q("a", "p1", "Graphs"), q("b", "p1", "Graphs"), q("c", "p2", "Trees")]).some((x) => x.repeatGroup)).toBe(false);
  });

  it("copes with texts that have no words at all", () => {
    const q = (id: string) => ({ ...ds.questions[0]!, id, paperId: id, text: "?" });
    expect(markRepeats([q("a"), q("b")]).some((x) => x.repeatGroup)).toBe(false);
    expect(markRepeats([])).toEqual([]);
  });
});

describe("the same paper from two students", () => {
  const paper = (id: string) => ds.questions.filter((q) => q.paperId === id);
  const [a, b] = [paper("ds-2025-endsem"), paper("ds-2026-endsem")];
  it("knows it with a missing question and small reading mistakes", () => {
    expect(samePaper(a, a.slice(1).map((q) => ({ text: q.text.replace("the", "teh").toUpperCase() })))).toBe(true);
  });
  it("doesn't take another year, a fragment or almost nothing for it", () => {
    expect(samePaper(a, b)).toBe(false);
    expect(samePaper(a, a.slice(0, 4))).toBe(false);
    expect(samePaper(a.slice(0, 2), a.slice(0, 2))).toBe(false);
  });
});
