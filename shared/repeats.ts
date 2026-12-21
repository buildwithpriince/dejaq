// Finds questions that came back in another paper, for subjects students add. Our own subjects
// have theirs marked by hand. No AI: two questions are the same when they are about the same
// topic and share most of their words, and rare words count for more.
//
// Measured on our hand-marked Data Structures papers (tests/repeats.test.ts): everything it finds
// is right, but it finds only the close wordings, 5 of 12 pairs. Missing one is better than
// telling a student that something repeats when it doesn't.

import type { Question } from "./subject.js";

export const SAME_QUESTION = 0.6;
const PER_TOPIC_MAX = 400; // comparing each with each: more than this would be felt on a phone

const FILLER = new Set(
  `a an and any are as at be by can do does each following for from give given how in into is it its of on or show that the
   their them then there these this to two three four using used use what when where which with write your you explain describe
   define discuss state brief briefly short note suitable example examples neat help detail i ii iii worked step steps every
   draw construct create implement find`.split(/\s+/),
);
const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ations?|ings?|ied|ies|ed|es|s)$/, "") : w);
const wordsOf = (text: string) =>
  new Set((text.toLowerCase().match(/\p{L}[\p{L}\p{M}]*|\p{N}+/gu) ?? []).filter((w) => !FILLER.has(w)).map(stem));

/** How alike two texts are, 0 to 1. `texts` is everything they are compared with: it says which words are rare. */
function measure(texts: readonly string[]) {
  const words = texts.map(wordsOf);
  const seenIn = new Map<string, number>();
  for (const set of words) for (const w of set) seenIn.set(w, (seenIn.get(w) ?? 0) + 1);
  // The numbers in "sort 38, 27, 43" say little about what is asked.
  const weight = (w: string) => (/^\p{N}+$/u.test(w) ? 0.35 : 1) * Math.log(1 + texts.length / seenIn.get(w)!);
  const total = words.map((set) => [...set].reduce((sum, w) => sum + weight(w), 0));
  return (a: number, b: number): number => {
    let shared = 0;
    for (const w of words[a]!) if (words[b]!.has(w)) shared += weight(w);
    const all = total[a]! + total[b]!;
    return all === 0 ? 0 : (2 * shared) / all;
  };
}

/** The questions with a repeatGroup on the ones that are asked again in another paper. */
export function markRepeats(questions: readonly Question[]): Question[] {
  const alike = measure(questions.map((q) => q.text));
  const group = questions.map((_, i) => i);
  const top = (i: number): number => (group[i] === i ? i : (group[i] = top(group[i]!)));

  const byTopic = new Map<string, number[]>();
  questions.forEach((q, i) => byTopic.set(q.topic, [...(byTopic.get(q.topic) ?? []), i]));
  for (const all of byTopic.values()) {
    const list = all.slice(0, PER_TOPIC_MAX);
    list.forEach((a, n) => {
      for (const b of list.slice(n + 1)) {
        if (questions[a]!.paperId !== questions[b]!.paperId && alike(a, b) >= SAME_QUESTION) group[top(b)] = top(a);
      }
    });
  }
  const size = new Map<number, number>();
  questions.forEach((_, i) => size.set(top(i), (size.get(top(i)) ?? 0) + 1));
  return questions.map(({ repeatGroup: _old, ...q }, i) => (size.get(top(i))! > 1 ? { ...q, repeatGroup: `r${top(i) + 1}` } : q));
}

/**
 * Do these two readings come from the same printed paper? Most questions of the shorter one have to
 * be in the other. The AI can copy a word differently, so it doesn't ask for equal texts.
 */
export function samePaper(a: readonly { text: string }[], b: readonly { text: string }[]): boolean {
  const [few, many] = a.length <= b.length ? [a, b] : [b, a];
  if (few.length < 3 || few.length < many.length / 2) return false;
  const alike = measure([...few, ...many].map((q) => q.text));
  const found = few.filter((_, i) => many.some((_, j) => alike(i, few.length + j) >= 0.8)).length;
  return found >= Math.ceil(few.length * 0.7);
}
