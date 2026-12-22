// The exam countdown: the days up to an exam, each with topics to study. The topics asked most often
// come first, topics that were never asked come last ("don't skip"), and the day before the exam is
// for a mock paper. A pattern from past papers, not a prediction: every topic of the syllabus is in it.
// Pure and without a clock: "today" comes in as an IST day ("2026-12-22").

import { z } from "zod";
import type { Radar } from "./radar.js";

export type PlanTopic = { key: string; unit: string; topic: string; yearsAsked: number; years: number; marks: number };
export type PlanDay = {
  day: string;
  /** learn: new topics. revise: go over the repeat offenders and practice. mock: the day before, a timed mock. exam: the day itself. */
  kind: "learn" | "revise" | "mock" | "exam";
  topics: PlanTopic[];
};

/** Longest plan, in days: past that it isn't a countdown any more. */
export const PLAN_MAX_DAYS = 120;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number) => String(n).padStart(2, "0");

/** The calendar day `n` days after `day`. Plain date arithmetic on the label, no time zone in it. */
export function addDays(day: string, n: number): string {
  const [, y, m, d] = DAY.exec(day)!;
  const at = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d) + n));
  return `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  const ms = (day: string) => {
    const [, y, m, d] = DAY.exec(day)!;
    return Date.UTC(Number(y), Number(m) - 1, Number(d));
  };
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}

export const isDay = (s: string): boolean => DAY.test(s) && addDays(s, 0) === s;

export const topicKey = (unit: string, topic: string) => `${unit}|${topic}`;

/** Every current-syllabus topic, most often asked first, then most marks; never-asked ones last, in syllabus order. */
export function rankTopics(radar: Radar): PlanTopic[] {
  const years = radar.basedOn.years.length;
  const all = radar.topics
    .filter((t) => t.inCurrentSyllabus)
    .map((t, i) => ({ i, p: { key: topicKey(t.unit, t.topic), unit: t.unit, topic: t.topic, yearsAsked: t.yearsAsked, years, marks: t.marks } }));
  return all
    .sort((a, b) => b.p.yearsAsked - a.p.yearsAsked || b.p.marks - a.p.marks || a.i - b.i)
    .map((x) => x.p);
}

/**
 * The plan made on `from` for an exam on `exam`, leaving out the topics in `skip` (done before the plan
 * was made again). Empty when the exam is before `from` or too far away.
 */
export function buildPlan(radar: Radar, from: string, exam: string, skip: readonly string[] = []): PlanDay[] {
  const n = daysBetween(from, exam);
  if (n < 0 || n > PLAN_MAX_DAYS) return [];
  const topics = rankTopics(radar).filter((t) => !skip.includes(t.key));
  const examDay: PlanDay = { day: exam, kind: "exam", topics: [] };
  if (n === 0) return [{ ...examDay, topics: topics.slice(0, 5) }];
  if (n === 1) return [{ day: from, kind: "mock", topics: topics.slice(0, 5) }, examDay];

  // Learning days, then (from a week out) one day to go over everything, then the mock.
  const revise = n >= 6 ? 1 : 0;
  const learn = n - 1 - revise;
  const days: PlanDay[] = [];
  const perDay = Math.max(1, Math.ceil(topics.length / learn));
  for (let i = 0; i < learn; i++) {
    const part = topics.slice(i * perDay, (i + 1) * perDay);
    days.push({ day: addDays(from, i), kind: part.length > 0 ? "learn" : "revise", topics: part });
  }
  if (revise) days.push({ day: addDays(from, learn), kind: "revise", topics: [] });
  days.push({ day: addDays(exam, -1), kind: "mock", topics: [] });
  days.push(examDay);
  return days;
}

// ---------------------------------------------------------------- the saved countdown

/** Most topic keys one plan keeps, and the most countdowns one student keeps. */
export const PLAN_KEYS_MAX = 500;
export const PLANS_PER_DEVICE = 40;
const Key = z.string().min(1).max(260);
/**
 * A student's countdown for one subject: the exam date, the day the plan was made, topics spread out
 * of the plan again (skip) and topics ticked off (done). Kept on our server with the student's device,
 * so it is the same in every browser they log in on (PUT /api/plans/:code).
 */
export const SavedPlanSchema = z.strictObject({
  exam: z.string().refine(isDay),
  made: z.string().refine(isDay),
  skip: z.array(Key).max(PLAN_KEYS_MAX),
  done: z.array(Key).max(PLAN_KEYS_MAX),
});
export type SavedPlan = z.infer<typeof SavedPlanSchema>;
