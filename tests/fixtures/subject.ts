import type { SubjectFile } from "../../shared/subject.js";

// A tiny valid subject used by the validator and radar tests.
// 2024 (16 marks): compulsory 4-mark Stacks question, an OR pair of 6-mark options
//   (Stacks | Queues, each counts 3) and "answer any 3 of 5" 2-mark Stacks parts
//   (each counts 1.2, numerical style).
// 2025 (4 marks): the 2024 Q1 asked again (repeat group "explain-stack").
// Heaps is in the syllabus but never asked; Trees is no longer in the syllabus.
export function fixture(): SubjectFile {
  return {
    code: "xx",
    name: "Fixture",
    years: [2024, 2025],
    papers: [
      {
        paperId: "xx-2024-endsem",
        year: 2024,
        session: "endsem",
        maxMarks: 16,
        sections: [{ name: "Section I", attempt: 3, of: 3 }],
        choiceGroups: [
          { id: "q2", attempt: 1, of: 2 },
          { id: "q3", attempt: 3, of: 5 },
        ],
      },
      {
        paperId: "xx-2025-endsem",
        year: 2025,
        session: "endsem",
        maxMarks: 4,
        sections: [{ name: "Section I", attempt: 1, of: 1 }],
        choiceGroups: [],
      },
    ],
    syllabusTopics: [
      { unit: "U1", topic: "Stacks", inCurrentSyllabus: true },
      { unit: "U1", topic: "Queues", inCurrentSyllabus: true },
      { unit: "U2", topic: "Trees", inCurrentSyllabus: false },
      { unit: "U2", topic: "Heaps", inCurrentSyllabus: true },
    ],
    questions: [
      q("xx-2024-endsem", "q1", { marks: 4, repeatGroup: "explain-stack" }),
      q("xx-2024-endsem", "q2-i", { marks: 6, choiceGroup: "q2" }),
      q("xx-2024-endsem", "q2-ii", { marks: 6, choiceGroup: "q2", topic: "Queues" }),
      ...["i", "ii", "iii", "iv", "v"].map((n) => q("xx-2024-endsem", `q3-${n}`, { marks: 2, choiceGroup: "q3", style: "numerical" })),
      q("xx-2025-endsem", "q1", { marks: 4, repeatGroup: "explain-stack" }),
    ],
    aiPool: [],
    keyPoints: {},
  };
}

function q(paperId: string, suffix: string, extra: Partial<SubjectFile["questions"][number]>) {
  return {
    id: `${paperId}-${suffix}`,
    paperId,
    qno: suffix,
    section: "Section I",
    text: "Explain a stack.",
    marks: 1,
    unit: "U1",
    topic: "Stacks",
    style: "theory" as const,
    source: "pyq" as const,
    ...extra,
  };
}
