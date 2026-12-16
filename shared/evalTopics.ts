// What `npm run eval` measures: how often the topic matching on uploads agrees with
// our hand-made labels, and how many of its mistakes the "not sure: X or Y?" picker
// would have caught. Pure functions, tested in tests/eval.test.ts.

import type { Question, SubjectFile } from "./subject.js";
import { notSure, type TopicMatch } from "./upload.js";

export const EVAL_SIZE = 40;

/**
 * The same 40 real questions every time: one per topic first, in syllabus order, then
 * a second one per topic, and so on. Only past papers count, never AI-written ones.
 * Repeats of a question count once: matching the same words twice proves nothing.
 */
export function evalSet(subject: SubjectFile, size = EVAL_SIZE): Question[] {
  const groups = new Set<string>();
  const usable = subject.questions.filter((q) => {
    if (q.source !== "pyq" || q.unclear) return false;
    if (!q.repeatGroup) return true;
    if (groups.has(q.repeatGroup)) return false;
    groups.add(q.repeatGroup);
    return true;
  });
  const byTopic = subject.syllabusTopics.map((t) => usable.filter((q) => q.topic === t.topic));
  const out: Question[] = [];
  for (let pass = 0; out.length < size && byTopic.some((list) => list[pass]); pass++) {
    for (const list of byTopic) if (list[pass] && out.length < size) out.push(list[pass]!);
  }
  return out;
}

export type EvalResult = {
  total: number;
  /** The first guess was our label. */
  right: number;
  /** The first guess was our label or the second topic we noted for a question that fits two. */
  rightEither: number;
  /** Sent to the picker. */
  asked: number;
  wrong: number;
  /** Wrong first guesses that went to the picker, so the student is asked instead of misled. */
  caught: number;
  /** …of those, how many offered the right topic as one of the two buttons. */
  caughtWithAnswer: number;
  /** The mistakes nobody is asked about. */
  missed: { question: Question; guess: string }[];
};

export function scoreMatches(questions: readonly Question[], options: readonly TopicMatch[][]): EvalResult {
  const r: EvalResult = { total: questions.length, right: 0, rightEither: 0, asked: 0, wrong: 0, caught: 0, caughtWithAnswer: 0, missed: [] };
  questions.forEach((q, i) => {
    const mine = options[i] ?? [];
    const guess = mine[0]?.topic;
    const asks = notSure(mine);
    if (asks) r.asked++;
    if (guess === q.topic) {
      r.right++;
      r.rightEither++;
      return;
    }
    if (guess !== undefined && guess === q.topic2) r.rightEither++;
    r.wrong++;
    if (asks) {
      r.caught++;
      if (mine.some((m) => m.topic === q.topic)) r.caughtWithAnswer++;
    } else r.missed.push({ question: q, guess: guess ?? "nothing" });
  });
  return r;
}
