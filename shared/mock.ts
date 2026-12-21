// Mock paper builder (SPEC §6 "Mock paper"). Pure: the same subject, marks and
// seed always give the same paper, so a reload or a print shows what you started.
//
// 1. Template: the slots of the latest real paper (sections, OR pairs, "any k of n").
// 2. Fit: per section, keep (or repeat) slots until required marks hit the target
//    exactly, nudging a slot by a mark when the real marks can't add up to it.
// 3. Fill: side quests first (at least one), then ~25% AI pool, the rest past
//    questions: repeat offenders first, then weighted by each topic's marks share.

import { wholePercents, type Radar } from "./radar.js";
import { roundMarks, type Paper, type Question, type SubjectFile } from "./subject.js";

export const MOCK_MARKS = [40, 60, 80] as const;
export type MockMarks = (typeof MOCK_MARKS)[number];

const MINUTES_PER_MARK = 2; // 60 marks = 2 hours
const AI_SHARE = 0.25;
const SIDE_QUEST_SHARE = 0.1; // and never fewer than one question
const MAX_SUBSETS_PER_SUM = 24;
const COMMON_MARKS_MIN = 5; // enough questions with these marks to fill an OR pair and still vary

export type MockSource =
  | { kind: "pyq"; years: number[] }
  /** From a paper this student uploaded (the subject went through withUploads). */
  | { kind: "upload"; year: number }
  | { kind: "ai" }
  /** Topic never asked in the papers we have. Those questions are always AI-written. */
  | { kind: "side-quest" };

export type MockOption = { question: Question; source: MockSource };

export type MockSlot = {
  id: string; // "1a", unique in the mock
  label: string; // "(a)", or "" when the question has a single part
  marks: number; // marks for ONE option
  attempt: number; // answer this many…
  options: MockOption[]; // …of these (1 of 1 = compulsory)
};

export type MockQuestion = { number: number; slots: MockSlot[] };
export type MockSection = { name: string; marks: number; questions: MockQuestion[] };

export type Mock = {
  code: string;
  marks: number;
  minutes: number;
  seed: string;
  patternYear: number; // the real paper whose structure this copies
  sections: MockSection[];
};

export const slotMarks = (s: Pick<MockSlot, "marks" | "attempt">) => s.marks * s.attempt;
export const mockSlots = (m: Mock) => m.sections.flatMap((s) => s.questions.flatMap((q) => q.slots));

// ---------------------------------------------------------------- template

type TemplateSlot = { section: string; main: string; marks: number; attempt: number; of: number };

function template(subject: SubjectFile): { paper: Paper; slots: TemplateSlot[] } {
  // The structure always comes from a paper we checked by hand, never from an upload.
  const uploaded = new Set(subject.questions.filter((q) => q.source === "upload").map((q) => q.paperId));
  // One without a single sorted question has no structure to copy (it can happen with students' papers).
  const sorted = new Set(subject.questions.map((q) => q.paperId));
  const paper = subject.papers.filter((p) => !uploaded.has(p.paperId) && sorted.has(p.paperId)).sort(
    (a, b) => b.year - a.year || Number(b.session === "endsem") - Number(a.session === "endsem"),
  )[0];
  if (!paper) throw new NotEnough("no paper to copy");
  const slots: TemplateSlot[] = [];
  const seen = new Set<string>();
  for (const q of subject.questions) {
    if (q.paperId !== paper.paperId) continue;
    let attempt = 1;
    let of = 1;
    if (q.choiceGroup) {
      if (seen.has(q.choiceGroup)) continue;
      seen.add(q.choiceGroup);
      const g = paper.choiceGroups.find((c) => c.id === q.choiceGroup)!;
      attempt = g.attempt;
      of = g.of;
    }
    const main = /^\d+/.exec(q.qno)?.[0] ?? q.qno;
    slots.push({ section: q.section ?? paper.sections[0]!.name, main, marks: q.marks, attempt, of });
  }
  return { paper, slots };
}

// ---------------------------------------------------------------- fitting marks

/** Index sets of `slots` grouped by their total required marks (a few per total, for variety). */
function subsetsBySum(slots: TemplateSlot[], rng: Rng): Map<number, number[][]> {
  let sums = new Map<number, number[][]>([[0, [[]]]]);
  for (const i of shuffled(slots.map((_, n) => n), rng)) {
    const next = new Map<number, number[][]>([...sums].map(([k, v]) => [k, [...v]]));
    for (const [sum, sets] of sums) {
      const key = roundMarks(sum + slotMarks(slots[i]!));
      const list = next.get(key) ?? [];
      for (const set of sets) if (list.length < MAX_SUBSETS_PER_SUM) list.push([...set, i]);
      next.set(key, list);
    }
    sums = next;
  }
  return sums;
}

/** Moves slot marks by a mark at a time until `slots` add up to `target`. Null if it can't be done. */
function nudge(slots: TemplateSlot[], target: number, common: Set<number>, rng: Rng): TemplateSlot[] | null {
  const out = slots.map((s) => ({ ...s }));
  const moved = out.map(() => 0);
  for (let guard = 0; guard < 500; guard++) {
    const diff = roundMarks(target - out.reduce((sum, s) => sum + slotMarks(s), 0));
    if (diff === 0) return out;
    const step = Math.sign(diff) * Math.min(1, Math.abs(diff));
    const options = out
      .map((s, i) => ({ i, marks: roundMarks(s.marks + step), attempt: s.attempt }))
      .filter((c) => c.attempt === 1 && c.marks > 0);
    if (options.length === 0) return null;
    // Spread the change out, and prefer marks that plenty of questions carry.
    const cost = (c: (typeof options)[number]) => moved[c.i]! * 10 + (common.has(c.marks) ? 0 : 1);
    const best = Math.min(...options.map(cost));
    const chosen = pickOne(options.filter((c) => cost(c) === best), rng);
    out[chosen.i]!.marks = chosen.marks;
    moved[chosen.i]! += 1;
  }
  return null;
}

function fitSection(slots: TemplateSlot[], target: number, common: Set<number>, rng: Rng): TemplateSlot[] {
  const total = roundMarks(slots.reduce((sum, s) => sum + slotMarks(s), 0));
  const copies = Math.floor(target / total);
  const rest = roundMarks(target - copies * total);

  const sums = [...subsetsBySum(slots, rng)].filter(([sum]) => copies > 0 || sum > 0);
  sums.sort(([a], [b]) => Math.abs(a - rest) - Math.abs(b - rest) || b - a);
  for (const [, sets] of sums) {
    for (const set of shuffled(sets, rng)) {
      const keep = slots.flatMap((s, i) => Array<TemplateSlot>(copies + (set.includes(i) ? 1 : 0)).fill(s));
      const fitted = nudge(keep, target, common, rng);
      if (fitted) return fitted;
    }
  }
  throw new NotEnough(`can't fit ${target} marks into this section`);
}

// ---------------------------------------------------------------- filling with questions

type Candidate = MockOption & { weight: number; repeats: number };
type Unit = { slot: number; marks: number; required: number; compulsory: boolean };

/** This subject has too few questions for a paper like this. Never happens with ours. */
export class NotEnough extends Error {}

const TRIES = 8;
/** buildMock for a subject that may be small: null when no paper of these marks can be made from it. */
export function tryMock(subject: SubjectFile, radar: Radar, opts: { marks: MockMarks; seed: string }): Mock | null {
  // Which questions are picked first decides if the rest still fits, so another seed can work.
  for (let i = 0; i < TRIES; i++) {
    try {
      return { ...buildMock(subject, radar, { ...opts, seed: i === 0 ? opts.seed : `${opts.seed}-${i}` }), seed: opts.seed };
    } catch (err) {
      if (!(err instanceof NotEnough)) throw err;
    }
  }
  return null;
}

export function canUseInMock(q: Question): boolean {
  return !q.unclear && (!q.hasFigure || !!q.figureCrop);
}

export function buildMock(subject: SubjectFile, radar: Radar, opts: { marks: MockMarks; seed: string }): Mock {
  const rng = makeRng(`${subject.code}:${opts.marks}:${opts.seed}`);
  const { paper, slots: printed } = template(subject);

  const topics = new Map(radar.topics.map((t) => [t.topic, t]));
  const sideTopics = new Set(radar.sideQuests.map((t) => t.topic));
  const groupYears = new Map(radar.repeatOffenders.map((o) => [o.group, o.years]));
  const yearOf = new Map(subject.papers.map((p) => [p.paperId, p.year]));

  const usable = (q: Question) => canUseInMock(q) && topics.get(q.topic)?.inCurrentSyllabus === true;
  const pyq: Candidate[] = subject.questions.filter(usable).map((question) => {
    const years = (question.repeatGroup && groupYears.get(question.repeatGroup)) || [yearOf.get(question.paperId)!];
    return {
      question,
      source: question.source === "upload" ? { kind: "upload", year: years[0]! } : { kind: "pyq", years },
      weight: topics.get(question.topic)!.marksShare,
      repeats: years.length,
    };
  });
  const pool = subject.aiPool.filter(usable);
  const side: Candidate[] = pool
    .filter((q) => sideTopics.has(q.topic))
    .map((question) => ({ question, source: { kind: "side-quest" }, weight: 1, repeats: 1 }));
  const ai: Candidate[] = pool
    .filter((q) => !sideTopics.has(q.topic))
    .map((question) => ({ question, source: { kind: "ai" }, weight: 1, repeats: 1 }));

  // Split the marks over the sections the way the real paper does.
  const supply = new Map<number, number>();
  for (const { question: q } of [...pyq, ...side, ...ai]) supply.set(q.marks, (supply.get(q.marks) ?? 0) + 1);
  const common = new Set([...supply].filter(([, n]) => n >= COMMON_MARKS_MIN).map(([m]) => m));
  const names = paper.sections.map((s) => s.name).filter((n) => printed.some((p) => p.section === n));
  const bySection = names.map((n) => printed.filter((p) => p.section === n));
  const targets = splitMarks(opts.marks, bySection.map((ss) => ss.reduce((sum, s) => sum + slotMarks(s), 0)));
  const fitted = bySection.map((ss, i) => fitSection(ss, targets[i]!, common, rng));
  const slots = fitted.flat();

  const units: Unit[] = shuffled(
    slots.flatMap((s, slot) =>
      Array.from({ length: s.of }, () => ({
        slot,
        marks: s.marks,
        required: (s.marks * s.attempt) / s.of,
        compulsory: s.of === 1,
      })),
    ),
    rng,
  );

  const filled: Candidate[][] = slots.map(() => []);
  const usedIds = new Set<string>();
  const usedGroups = new Set<string>();
  const topicUse = new Map<string, number>();
  const open = new Set(units);

  const choose = (from: Candidate[], unit: Unit, anyMarks = false): Candidate | null => {
    let free = from.filter(
      (c) => !usedIds.has(c.question.id) && !(c.question.repeatGroup && usedGroups.has(c.question.repeatGroup)),
    );
    if (anyMarks && free.length > 0) {
      const nearest = Math.min(...free.map((c) => Math.abs(c.question.marks - unit.marks)));
      free = free.filter((c) => Math.abs(c.question.marks - unit.marks) === nearest);
    } else {
      free = free.filter((c) => c.question.marks === unit.marks);
    }
    // Two options of one choice on the same topic is no choice at all.
    const mates = new Set(filled[unit.slot]!.map((c) => c.question.topic));
    const fresh = free.filter((c) => !mates.has(c.question.topic));
    const list = fresh.length > 0 ? fresh : free;
    // Each earlier use of a topic makes it 5× less likely, so the paper spreads out.
    return pickWeighted(list, (c) => c.weight / 5 ** (topicUse.get(c.question.topic) ?? 0), rng);
  };
  const place = (c: Candidate, unit: Unit) => {
    filled[unit.slot]!.push(c);
    open.delete(unit);
    usedIds.add(c.question.id);
    if (c.question.repeatGroup) usedGroups.add(c.question.repeatGroup);
    topicUse.set(c.question.topic, (topicUse.get(c.question.topic) ?? 0) + 1);
  };
  /** Fills open units from `from` until about `budget` required marks are used. Returns marks used. */
  const fill = (from: Candidate[], budget: number, order: Unit[], onePerSlot = false): number => {
    let spent = 0;
    for (const unit of order) {
      if (!open.has(unit) || spent + unit.required / 2 > budget) continue;
      if (onePerSlot && filled[unit.slot]!.some((c) => from.includes(c))) continue;
      const c = choose(from, unit);
      if (!c) continue;
      place(c, unit);
      spent += unit.required;
    }
    return spent;
  };

  // A compulsory slot first, so the side quest can't be dodged with an OR.
  const compulsoryFirst = [...units].sort((a, b) => Number(b.compulsory) - Number(a.compulsory));
  if (side.length > 0) {
    // Question first, then a slot that fits it: going slot first would keep
    // landing on the few side quests with the most common compulsory marks.
    const fits = (c: Candidate, list: Unit[]) => list.find((u) => u.marks === c.question.marks);
    const order = shuffled(side, rng);
    const compulsory = compulsoryFirst.filter((u) => u.compulsory);
    const pick = order.find((c) => fits(c, compulsory)) ?? order.find((c) => fits(c, units)) ?? order[0]!;
    const first = fits(pick, compulsoryFirst) ?? compulsoryFirst[0]!;
    place(pick, first);
    fill(side, opts.marks * SIDE_QUEST_SHARE - first.required, compulsoryFirst, true);
  }
  const aiSpent = fill(ai, opts.marks * AI_SHARE, units, true);
  if (aiSpent < opts.marks * AI_SHARE) fill(ai, opts.marks * AI_SHARE - aiSpent, units);

  const left = [...open].reduce((sum, u) => sum + u.required, 0);
  fill(pyq.filter((c) => c.repeats > 1), left / 2, units);
  for (const unit of units) {
    if (!open.has(unit)) continue;
    const c =
      choose(pyq, unit) ?? choose([...ai, ...side], unit) ?? choose(pyq, unit, true) ?? choose([...ai, ...side], unit, true);
    if (!c) throw new NotEnough("not enough questions for this paper");
    place(c, unit);
  }

  // Number it like a real paper: main questions 1, 2, 3… with parts (a), (b), (c)…
  let number = 0;
  let at = 0;
  const sections: MockSection[] = names.map((name, s) => {
    const questions: MockQuestion[] = [];
    const mine = fitted[s]!;
    for (let i = 0; i < mine.length; ) {
      let end = i;
      while (end < mine.length && mine[end]!.main === mine[i]!.main) end++;
      number += 1;
      const size = end - i;
      questions.push({
        number,
        slots: mine.slice(i, end).map((slot, part) => {
          const letter = String.fromCharCode(97 + part);
          return {
            id: size > 1 ? `${number}${letter}` : String(number),
            label: size > 1 ? `(${letter})` : "",
            marks: slot.marks,
            attempt: slot.attempt,
            options: filled[at++]!.map(({ question, source }) => ({ question, source })),
          };
        }),
      });
      i = end;
    }
    return { name, marks: targets[s]!, questions };
  });

  return {
    code: subject.code,
    marks: opts.marks,
    minutes: opts.marks * MINUTES_PER_MARK,
    seed: opts.seed,
    patternYear: paper.year,
    sections,
  };
}

/** Whole marks per section, in the real paper's proportions, adding up to `total`. */
function splitMarks(total: number, weights: number[]): number[] {
  const out = wholePercents(weights).map((p) => Math.floor((p * total) / 100));
  for (let i = 0; out.reduce((a, b) => a + b, 0) < total; i = (i + 1) % out.length) out[i]! += 1;
  return out;
}

// ---------------------------------------------------------------- self-marking

/** Marks typed per question id. Missing = not attempted = 0. */
export type MockScores = Record<string, number>;

/** In a choice only the best `attempt` answers count, like in the exam hall. */
export function scoreMock(mock: Mock, scores: MockScores): { obtained: number; total: number; percent: number } {
  let obtained = 0;
  for (const slot of mockSlots(mock)) {
    const got = slot.options.map((o) => Math.min(slot.marks, Math.max(0, scores[o.question.id] ?? 0)));
    got.sort((a, b) => b - a);
    obtained += got.slice(0, slot.attempt).reduce((a, b) => a + b, 0);
  }
  obtained = roundMarks(obtained);
  return { obtained, total: mock.marks, percent: Math.round((obtained / mock.marks) * 100) };
}

// ---------------------------------------------------------------- seeded randomness

type Rng = () => number;

/** Small seeded generator (FNV-1a hash into mulberry32). For shuffling only, never for secrets. */
function makeRng(seed: string): Rng {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const pickOne = <T>(items: T[], rng: Rng): T => items[Math.floor(rng() * items.length)]!;

function pickWeighted<T>(items: T[], weight: (item: T) => number, rng: Rng): T | null {
  if (items.length === 0) return null;
  const weights = items.map((i) => Math.max(1e-6, weight(i)));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]!;
    if (r < 0) return items[i]!;
  }
  return items.at(-1)!;
}
