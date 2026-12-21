// Mocks, decks and the radar from the few papers a student's subject has.

import { describe, expect, it } from "vitest";
import { MOCK_MARKS, mockSlots, NotEnough, buildMock, tryMock } from "../shared/mock.js";
import { asSubjectFile, asSyllabus, mockFile, papersNow, type OwnPaper, type OwnSubject } from "../shared/own.js";
import { buildDeck } from "../shared/practice.js";
import { computeRadar } from "../shared/radar.js";
import type { UploadedPaper } from "../shared/upload.js";

const TOPICS = ["Heaps", "Graphs", "Tries"];
/** A paper of compulsory questions with these marks, each on the next topic. */
function paper(year: number, marks: number[], sorted = true): OwnPaper {
  const paperId = `myaaaaaaaaaa-${year}-endsem`;
  const questions = marks.map((m, i) => ({ id: `${paperId}-q${i + 1}`, paperId, qno: `${i + 1}`, text: `Question ${year} ${i}`, marks: m, style: "theory", source: "upload" }));
  const content = {
    paper: { paperId, year, session: "endsem", maxMarks: marks.reduce((a, b) => a + b, 0), sections: [{ name: "Paper", attempt: 1, of: 1 }], choiceGroups: [] },
    questions,
    matches: Object.fromEntries(questions.map((q, i) => [q.id, { options: sorted ? [{ topic: TOPICS[i % 3]!, confidence: 0.9 }] : [] }])),
  } as unknown as UploadedPaper;
  return { id: `${year}`, content, mine: true, shared: true, takenDown: false, hidden: false, confirmed: 0, confirmedByMe: false, reportedByMe: false, pages: 0 };
}
const subject = (...papers: OwnPaper[]): OwnSubject => ({
  code: "myaaaaaaaaaa", name: "X", canEdit: true, students: 1, papers, topics: asSyllabus(TOPICS.map((topic) => ({ unit: "Topics", topic }))),
});

describe("a small subject", () => {
  it("gives a mock when the questions allow one, and says so when they don't", () => {
    const one = asSubjectFile(subject(paper(2024, [10, 10, 10, 10, 10, 10])))!;
    const radar = computeRadar(one);
    const mock = tryMock(one, radar, { marks: 60, seed: "a" })!;
    expect(mockSlots(mock).reduce((sum, s) => sum + s.marks * s.attempt, 0)).toBe(60);
    expect(tryMock(one, radar, { marks: 60, seed: "a" })).toEqual(mock); // the same after a reload
    expect(tryMock(one, radar, { marks: 80, seed: "a" })).toBeNull();
    expect(() => buildMock(one, radar, { marks: 80, seed: "a" })).toThrow(NotEnough);
    expect(buildDeck(one, radar)).toHaveLength(6);
  });

  it("never copies a paper whose questions have no topic yet", () => {
    const file = asSubjectFile(subject(paper(2023, [20, 20]), paper(2024, [5, 5], false)))!;
    expect(tryMock(file, computeRadar(file), { marks: 40, seed: "a" })!.patternYear).toBe(2023);
    const none = asSubjectFile(subject(paper(2024, [20, 20], false)))!;
    for (const marks of MOCK_MARKS) expect(tryMock(none, computeRadar(none), { marks, seed: "a" })).toBeNull();
  });

  it("keeps a mock the same when the topic list changes meanwhile", () => {
    const own = subject(paper(2023, [10, 10, 10, 10]), paper(2024, [10, 10, 10, 10]));
    const papers = papersNow(own);
    const make = () => {
      const file = mockFile(own, papers);
      return tryMock(file, computeRadar(file), { marks: 40, seed: "b" });
    };
    const before = make();
    own.topics = own.topics.slice(1);
    own.papers.pop();
    expect(before).not.toBeNull();
    expect(make()).toEqual(before);
  });
});
