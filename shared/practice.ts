// Practice mode (SPEC §6 "Practice"): the deck, the spaced-repeat queue and the
// coverage meter. Pure functions: the server schedules, the client picks cards.

import type { Radar, TopicStat } from "./radar.js";
import type { Question, SubjectFile } from "./subject.js";
import { DAY_MS, istDayStart } from "./time.js";

export const RATINGS = ["cooked", "kinda", "nailed"] as const;
export type Rating = (typeof RATINGS)[number];

export type PracticeState = {
  questionId: string;
  rating: Rating;
  dueAt: number; // UTC epoch ms
  tries: number; // times rated
  streak: number; // "nailed it" in a row
};

export const COOKED_DELAY_MS = 10 * 60 * 1000;
const NAILED_DAYS = [3, 7, 14, 30];

/** When a card comes back. Day gaps start at 00:00 IST, so "tomorrow" means tomorrow. */
export function schedule(prev: Pick<PracticeState, "streak"> | null, rating: Rating, now: number): { dueAt: number; streak: number } {
  if (rating === "cooked") return { dueAt: now + COOKED_DELAY_MS, streak: 0 };
  if (rating === "kinda") return { dueAt: istDayStart(now) + DAY_MS, streak: 0 };
  const streak = (prev?.streak ?? 0) + 1;
  const days = NAILED_DAYS[Math.min(streak, NAILED_DAYS.length) - 1]!;
  return { dueAt: istDayStart(now) + days * DAY_MS, streak };
}

export type PracticeCard = {
  question: Question;
  /** Years it was asked in (all askings of a repeat offender); empty for AI-written ones. */
  years: number[];
  sideQuest: boolean;
};

/**
 * One card per distinct question, in study order. A repeat offender is a single
 * card (its latest wording). The first pass gives every topic one card, biggest
 * topics first with a side quest after every second one, so coverage grows fast.
 */
export function buildDeck(subject: SubjectFile, radar: Radar): PracticeCard[] {
  const yearOf = new Map(subject.papers.map((p) => [p.paperId, p.year]));
  const offenders = new Map(radar.repeatOffenders.map((o) => [o.group, o]));
  const sideTopics = new Set(radar.sideQuests.map((t) => t.topic));
  const year = (q: Question) => yearOf.get(q.paperId) ?? 0;

  const latest = new Map<string, Question>();
  for (const q of subject.questions) {
    if (!q.repeatGroup || !offenders.has(q.repeatGroup)) continue;
    const seen = latest.get(q.repeatGroup);
    if (!seen || year(q) > year(seen)) latest.set(q.repeatGroup, q);
  }

  const byTopic = new Map<string, PracticeCard[]>();
  for (const q of [...subject.questions, ...subject.aiPool]) {
    if (q.repeatGroup && offenders.has(q.repeatGroup) && latest.get(q.repeatGroup) !== q) continue;
    if (q.hasFigure && !q.figureCrop) continue; // can't be answered without its figure
    const years = q.source === "ai" ? [] : (offenders.get(q.repeatGroup ?? "")?.years ?? [year(q)]);
    byTopic.set(q.topic, [...(byTopic.get(q.topic) ?? []), { question: q, years, sideQuest: sideTopics.has(q.topic) }]);
  }
  // Within a topic: most repeated, then most recent, AI-written last.
  for (const cards of byTopic.values()) {
    cards.sort((a, b) => b.years.length - a.years.length || (b.years.at(-1) ?? 0) - (a.years.at(-1) ?? 0));
  }

  const current = radar.topics.filter((t) => t.inCurrentSyllabus && byTopic.has(t.topic));
  const asked = current.filter((t) => t.yearsAsked > 0).sort((a, b) => b.marks - a.marks);
  const side = current.filter((t) => t.yearsAsked === 0);
  const order: TopicStat[] = [];
  while (asked.length > 0 || side.length > 0) order.push(...asked.splice(0, 2), ...side.splice(0, 1));

  const deck: PracticeCard[] = [];
  for (let pass = 0; order.some((t) => byTopic.get(t.topic)![pass]); pass++) {
    for (const t of order) {
      const card = byTopic.get(t.topic)![pass];
      if (card) deck.push(card);
    }
  }
  return deck;
}

export type NextCard =
  | { kind: "due" | "new"; card: PracticeCard }
  /** Everything is rated and nothing is due: `card` is the one due soonest. */
  | { kind: "caught-up"; card: PracticeCard; dueAt: number }
  | { kind: "empty" };

/** Due cards first (longest waiting first), then unseen ones in deck order. */
export function nextCard(deck: PracticeCard[], states: ReadonlyMap<string, PracticeState>, now: number): NextCard {
  const rated = deck
    .flatMap((card) => {
      const s = states.get(card.question.id);
      return s ? [{ card, dueAt: s.dueAt }] : [];
    })
    .sort((a, b) => a.dueAt - b.dueAt);
  const soonest = rated[0];
  if (soonest && soonest.dueAt <= now) return { kind: "due", card: soonest.card };
  const unseen = deck.find((c) => !states.has(c.question.id));
  if (unseen) return { kind: "new", card: unseen };
  return soonest ? { kind: "caught-up", ...soonest } : { kind: "empty" };
}

/** Syllabus topics practised at least once / all current syllabus topics. */
export function coverage(subject: SubjectFile, states: ReadonlyMap<string, PracticeState>): { done: number; total: number } {
  const practised = new Set(
    [...subject.questions, ...subject.aiPool].filter((q) => states.has(q.id)).map((q) => q.topic),
  );
  const topics = subject.syllabusTopics.filter((t) => t.inCurrentSyllabus);
  return { done: topics.filter((t) => practised.has(t.topic)).length, total: topics.length };
}
