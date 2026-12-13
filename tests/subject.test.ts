import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { paperRequiredMarks, validateSubject, type SubjectFile } from "../shared/subject.js";
import { fixture } from "./fixtures/subject.js";


describe("required marks", () => {
  it("counts an OR pair as half each and 'any 3 of 5' as 3/5 each", () => {
    const s = fixture();
    // 4 + (6 + 6) × 1/2 + (5 × 2) × 3/5 = 4 + 6 + 6
    expect(paperRequiredMarks(s.papers[0]!, s.questions)).toBe(16);
  });

  it("a valid fixture has no errors", () => {
    expect(validateSubject(fixture()).errors).toEqual([]);
  });
});

describe("validateSubject rejects", () => {
  const errorsFor = (mutate: (s: SubjectFile) => void) => {
    const s = fixture();
    mutate(s);
    return validateSubject(s).errors.join("\n");
  };

  it("required marks that don't match maxMarks", () => {
    expect(errorsFor((s) => (s.papers[0]!.maxMarks = 22))).toMatch(/required marks 16 ≠ maxMarks 22/);
  });

  it("a topic that isn't in the syllabus list", () => {
    expect(errorsFor((s) => (s.questions[0]!.topic = "Graphs"))).toMatch(/not in the syllabus list/);
  });

  it("a unit that doesn't match the topic's unit", () => {
    expect(errorsFor((s) => (s.questions[0]!.unit = "U2"))).toMatch(/should be "U1"/);
  });

  it("duplicate question ids", () => {
    expect(errorsFor((s) => (s.questions[1]!.id = s.questions[0]!.id))).toMatch(/duplicate id/);
  });

  it("duplicate paper ids and ids not built from subject-year-session", () => {
    expect(errorsFor((s) => (s.papers[1]!.paperId = "xx-2024-endsem"))).toMatch(/duplicate paperId/);
    expect(errorsFor((s) => (s.papers[0]!.paperId = "xx-paper-1"))).toMatch(/paperId must be xx-2024-endsem/);
  });

  it("a repeat group inside one paper only", () => {
    expect(errorsFor((s) => delete s.questions.at(-1)!.repeatGroup)).toMatch(/appears in only one paper/);
  });

  it("a choice group with the wrong number of options or mixed marks", () => {
    expect(errorsFor((s) => s.questions.splice(3, 1))).toMatch(/has 4 questions, expected 5/);
    expect(errorsFor((s) => (s.questions[2]!.marks = 5))).toMatch(/different marks/);
  });

  it("[?] in the text without unclear, and unclear without [?]", () => {
    expect(errorsFor((s) => (s.questions[0]!.text = "Explain a [?]."))).toMatch(/unclear is not true/);
    expect(errorsFor((s) => (s.questions[0]!.unclear = true))).toMatch(/no \[\?\]/);
  });

  it("unknown fields", () => {
    expect(errorsFor((s) => Object.assign(s.questions[0]!, { importance: "high" }))).toMatch(/schema/);
  });

  it("key points outside 3–5 bullets", () => {
    expect(errorsFor((s) => (s.keyPoints[s.questions[0]!.id] = ["one", "two"]))).toMatch(/needs 3–5 points/);
  });
});

describe("data/subjects/*.json", () => {
  const dir = new URL("../data/subjects/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));

  it("includes ds.json", () => {
    expect(files).toContain("ds.json");
  });

  for (const file of files) {
    const data: unknown = JSON.parse(readFileSync(new URL(file, dir), "utf8"));

    it(`${file} passes validation`, () => {
      expect(validateSubject(data).errors).toEqual([]);
    });

    it(`${file}: every figureCrop is a file in public/`, () => {
      const s = data as SubjectFile;
      for (const q of [...s.questions, ...s.aiPool]) {
        if (!q.figureCrop) continue;
        expect(q.figureCrop).toMatch(/^\/figures\/[a-z0-9]+\/[a-z0-9-]+\.(jpg|png|webp)$/);
        expect(existsSync(new URL(`../public${q.figureCrop}`, import.meta.url))).toBe(true);
      }
    });
  }
});
