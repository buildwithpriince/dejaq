import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EVAL_SIZE, evalSet, scoreMatches } from "../shared/evalTopics.js";
import { SubjectFileSchema, type Question } from "../shared/subject.js";

const ds = SubjectFileSchema.parse(JSON.parse(readFileSync(new URL("../data/subjects/ds.json", import.meta.url), "utf8")));

describe("npm run eval", () => {
  it("uses 40 different real questions that cover every topic with a readable question", () => {
    const set = evalSet(ds);
    expect(set).toHaveLength(EVAL_SIZE);
    expect(new Set(set.map((q) => q.id)).size).toBe(EVAL_SIZE);
    expect(set.every((q) => q.source === "pyq")).toBe(true);
    const groups = set.flatMap((q) => q.repeatGroup ?? []);
    expect(new Set(groups).size).toBe(groups.length);
    expect(evalSet(ds)).toEqual(set);
    expect(new Set(set.map((q) => q.topic)).size).toBe(new Set(ds.questions.filter((q) => q.source === "pyq" && !q.unclear).map((q) => q.topic)).size);
  });

  it("counts right, asked, caught and missed", () => {
    const q = (topic: string, topic2?: string) => ({ id: topic, topic, ...(topic2 ? { topic2 } : {}) }) as Question;
    const r = scoreMatches(
      [q("a"), q("a"), q("a", "b"), q("a"), q("a"), q("a")],
      [
        [{ topic: "a", confidence: 0.9 }], // right
        [{ topic: "a", confidence: 0.5 }], // right, but asks
        [{ topic: "b", confidence: 0.9 }], // our second label, not asked
        [{ topic: "b", confidence: 0.6 }, { topic: "a", confidence: 0.55 }], // caught, answer offered
        [{ topic: "b", confidence: 0.6 }], // caught, answer not offered
        [], // no answer: asks
      ],
    );
    expect(r).toMatchObject({ total: 6, right: 2, rightEither: 3, asked: 4, wrong: 4, caught: 3, caughtWithAnswer: 1 });
    expect(r.missed.map((m) => m.guess)).toEqual(["b"]);
  });
});
