import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addDays, buildPlan, daysBetween, isDay, PLAN_MAX_DAYS, rankTopics } from "../shared/plan.js";
import { computeRadar, type Radar } from "../shared/radar.js";
import { SubjectFileSchema } from "../shared/subject.js";
import { ownSlugs, slugOf } from "../shared/own.js";

const topic = (unit: string, name: string, yearsAsked: number, marks: number, inCurrentSyllabus = true) =>
  ({ unit, topic: name, yearsAsked, marks, inCurrentSyllabus }) as Radar["topics"][number];
const radar = {
  basedOn: { papers: 4, years: [2021, 2022, 2023, 2024] },
  topics: [
    topic("1", "a", 1, 10),
    topic("1", "b", 4, 20),
    topic("2", "c", 4, 30),
    topic("2", "old", 4, 99, false),
    topic("3", "never", 0, 0),
    topic("3", "d", 2, 5),
  ],
} as Radar;

describe("days", () => {
  it("adds and counts calendar days over a month and a year", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(daysBetween("2026-12-22", "2027-01-10")).toBe(19);
    expect(daysBetween("2027-01-10", "2026-12-22")).toBe(-19);
  });
  it("knows a real day", () => {
    expect(["2026-12-22", "2027-02-29", "2026-13-01", "22-12-2026", "2026-12-22T00:00"].map(isDay)).toEqual([true, false, false, false, false]);
  });
});

describe("rankTopics", () => {
  it("puts the most asked first, then marks, never asked last, and leaves out the old syllabus", () => {
    expect(rankTopics(radar).map((t) => t.topic)).toEqual(["c", "b", "d", "a", "never"]);
    expect(rankTopics(radar)[0]).toEqual({ key: "2|c", unit: "2", topic: "c", yearsAsked: 4, years: 4, marks: 30 });
  });
});

describe("buildPlan", () => {
  it("spreads every topic over the days, then a day to go over it all, the mock, and the exam", () => {
    const plan = buildPlan(radar, "2026-12-22", "2026-12-30");
    expect(plan.map((d) => [d.day, d.kind, d.topics.map((t) => t.topic).join("")])).toEqual([
      ["2026-12-22", "learn", "c"],
      ["2026-12-23", "learn", "b"],
      ["2026-12-24", "learn", "d"],
      ["2026-12-25", "learn", "a"],
      ["2026-12-26", "learn", "never"],
      ["2026-12-27", "revise", ""],
      ["2026-12-28", "revise", ""],
      ["2026-12-29", "mock", ""],
      ["2026-12-30", "exam", ""],
    ]);
  });

  it("puts several topics on a day when time is short, and still has every one", () => {
    const plan = buildPlan(radar, "2026-12-22", "2026-12-25");
    expect(plan.map((d) => d.kind)).toEqual(["learn", "learn", "mock", "exam"]);
    expect(plan.flatMap((d) => d.topics.map((t) => t.topic))).toEqual(["c", "b", "d", "a", "never"]);
  });

  it("the night before: the mock and the five most asked", () => {
    const plan = buildPlan(radar, "2026-12-22", "2026-12-23");
    expect(plan.map((d) => [d.day, d.kind, d.topics.length])).toEqual([
      ["2026-12-22", "mock", 5],
      ["2026-12-23", "exam", 0],
    ]);
  });

  it("leaves out what was done before the plan was made again", () => {
    const plan = buildPlan(radar, "2026-12-22", "2026-12-25", ["2|c", "1|b"]);
    expect(plan.flatMap((d) => d.topics.map((t) => t.topic))).toEqual(["d", "a", "never"]);
  });

  it("is empty for an exam in the past or too far away", () => {
    expect(buildPlan(radar, "2026-12-22", "2026-12-21")).toEqual([]);
    expect(buildPlan(radar, "2026-12-22", addDays("2026-12-22", PLAN_MAX_DAYS + 1))).toEqual([]);
    expect(buildPlan(radar, "2026-12-22", addDays("2026-12-22", PLAN_MAX_DAYS))).not.toEqual([]);
  });

  it("works on a real subject: every current topic once", () => {
    const file = SubjectFileSchema.parse(JSON.parse(readFileSync("data/subjects/ds.json", "utf8")));
    const real = computeRadar(file);
    const plan = buildPlan(real, "2026-12-22", "2027-01-05");
    const planned = plan.flatMap((d) => d.topics.map((t) => t.key));
    expect(new Set(planned).size).toBe(planned.length);
    expect(planned.length).toBe(real.topics.filter((t) => t.inCurrentSyllabus).length);
    expect(plan.at(-2)!.kind).toBe("mock");
  });
});

describe("readable addresses of added subjects", () => {
  it("turns a name into an address word", () => {
    expect(slugOf("OOPJ")).toBe("oopj");
    expect(slugOf("Object Oriented Programming (Java)")).toBe("object-oriented-programming-java");
    expect(slugOf("Théorie des Graphes")).toBe("theorie-des-graphes");
    expect(slugOf("Data Structures and Algorithms for Engineers")).toBe("data-structures-and-algorithms-for");
    expect(slugOf("गणित")).toBe("subject");
    expect(slugOf("x".repeat(60))).toBe("x".repeat(40));
  });

  it("keeps each one unique, clear of our codes and of the shape of a code", () => {
    const slugs = ownSlugs(
      [
        { code: "myaaaaaaaaaa", name: "OOPJ" },
        { code: "mybbbbbbbbbb", name: "oopj" },
        { code: "mycccccccccc", name: "DS" },
        { code: "mydddddddddd", name: "myabcdefghij" },
        { code: "myaaaaaaaaaa", name: "OOPJ" },
      ],
      ["ds", "cm"],
    );
    expect([...slugs]).toEqual([
      ["myaaaaaaaaaa", "oopj"],
      ["mybbbbbbbbbb", "oopj-2"],
      ["mycccccccccc", "ds-2"],
      ["mydddddddddd", "myabcdefghij-2"],
    ]);
  });
});
