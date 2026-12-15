import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildDeck, COOKED_DELAY_MS, coverage, nextCard, schedule, type PracticeState } from "../shared/practice.js";
import { computeRadar } from "../shared/radar.js";
import { SubjectFileSchema } from "../shared/subject.js";
import { istDay } from "../shared/time.js";

const ds = SubjectFileSchema.parse(JSON.parse(readFileSync(new URL("../data/subjects/ds.json", import.meta.url), "utf8")));
const radar = computeRadar(ds);
const deck = buildDeck(ds, radar);
const NOW = Date.UTC(2026, 11, 18, 19, 0); // 19 Dec 2026, 00:30 IST
const state = (questionId: string, dueAt: number): PracticeState => ({ questionId, rating: "kinda", dueAt, tries: 1, streak: 0 });
const states = (...list: PracticeState[]) => new Map(list.map((s) => [s.questionId, s]));

describe("schedule", () => {
  it("brings cooked back in minutes, kinda tomorrow (IST), nailed in days that grow", () => {
    expect(schedule(null, "cooked", NOW)).toEqual({ dueAt: NOW + COOKED_DELAY_MS, streak: 0 });
    expect(istDay(schedule(null, "kinda", NOW).dueAt)).toBe("2026-12-20");
    const days = [0, 1, 2, 3, 9].map((streak) => istDay(schedule({ streak }, "nailed", NOW).dueAt));
    expect(days).toEqual(["2026-12-22", "2026-12-26", "2027-01-02", "2027-01-18", "2027-01-18"]);
  });

  it("resets the streak when a card goes wrong", () => {
    expect(schedule({ streak: 4 }, "cooked", NOW).streak).toBe(0);
    expect(schedule({ streak: 4 }, "kinda", NOW).streak).toBe(0);
  });
});

describe("buildDeck", () => {
  it("has one card per repeat offender, with all its years", () => {
    for (const o of radar.repeatOffenders) {
      const cards = deck.filter((c) => c.question.repeatGroup === o.group);
      expect(cards).toHaveLength(1);
      expect(cards[0]!.years).toEqual(o.years);
    }
    expect(new Set(deck.map((c) => c.question.id)).size).toBe(deck.length);
  });

  it("covers every topic it has questions for before repeating one", () => {
    const topics = deck.map((c) => c.question.topic);
    const distinct = new Set(topics).size;
    expect(new Set(topics.slice(0, distinct)).size).toBe(distinct);
    expect(deck.slice(0, 3).some((c) => c.sideQuest)).toBe(true);
  });
});

describe("nextCard", () => {
  const [a, b, c] = deck.map((d) => d.question.id) as [string, string, string];

  it("starts with the first unseen card", () => {
    expect(nextCard(deck, states(), NOW)).toMatchObject({ kind: "new", card: { question: { id: a } } });
  });
  it("puts due cards before unseen ones, longest waiting first", () => {
    const s = states(state(a, NOW - 5), state(b, NOW - 50));
    expect(nextCard(deck, s, NOW)).toMatchObject({ kind: "due", card: { question: { id: b } } });
  });
  it("skips cards that aren't due yet", () => {
    const s = states(state(a, NOW + 1), state(b, NOW + 1));
    expect(nextCard(deck, s, NOW)).toMatchObject({ kind: "new", card: { question: { id: c } } });
  });
  it("says when everything is done", () => {
    const s = states(...deck.map((d, i) => state(d.question.id, NOW + 1000 - i)));
    expect(nextCard(deck, s, NOW)).toMatchObject({ kind: "caught-up", dueAt: NOW + 1000 - (deck.length - 1) });
    expect(nextCard([], states(), NOW)).toEqual({ kind: "empty" });
  });
});

describe("coverage", () => {
  it("counts each current topic once, whatever the number of cards", () => {
    const total = ds.syllabusTopics.length;
    expect(coverage(ds, states())).toEqual({ done: 0, total });
    const avl = ds.questions.filter((q) => q.topic === "AVL trees").map((q) => state(q.id, NOW));
    expect(avl.length).toBeGreaterThan(1);
    expect(coverage(ds, states(...avl))).toEqual({ done: 1, total });
  });
});
