// Derived stats for the radar, Wrapped and receipt (SPEC §3 "Derived stats").
// Pure function of a validated SubjectFile: no AI, no I/O, same result on client and server.
//
// All marks are REQUIRED marks (see requiredMarks): a question in an OR pair counts
// half, one of "any 3 of 5" counts 3/5. Only questions from real papers count (ours, and the
// ones a student uploaded for their own radar); the AI pool never does.

import { requiredMarks, roundMarks, STYLES, type Paper, type SubjectFile } from "./subject.js";

export type TopicStat = {
  unit: string;
  topic: string;
  inCurrentSyllabus: boolean;
  /** Required marks per year; 0 when the topic wasn't asked that year. */
  heat: Record<number, number>;
  /** Total required marks across all papers. */
  marks: number;
  /** marks / total maxMarks of all papers (0–1). */
  marksShare: number;
  /** Number of years the topic was asked in. */
  yearsAsked: number;
  /** yearsAsked / years available (0–1). Always show with the counts: "3 of 4 years". */
  presence: number;
  questionIds: string[];
};

export type RepeatOffender = {
  group: string;
  topic: string; // topic of the latest asking
  unit: string;
  inCurrentSyllabus: boolean;
  years: number[]; // distinct years, ascending
  count: number; // = years.length, always ≥ 2
  marks: number; // required marks across all its askings
  questionIds: string[];
  latestText: string;
};

export type StyleShare = {
  style: (typeof STYLES)[number];
  marks: number;
  share: number; // 0–1
  percent: number; // whole numbers that add up to exactly 100 (largest remainder)
};

export type Radar = {
  code: string;
  name: string;
  basedOn: { papers: number; years: number[] };
  totalMaxMarks: number;
  /** Every syllabus topic, in syllabus order (greyed-out ones included). */
  topics: TopicStat[];
  /** Repeat groups asked in 2+ different years: most years first, then most marks. */
  repeatOffenders: RepeatOffender[];
  styleSplit: StyleShare[];
  /** Current-syllabus topics never asked: "don't skip". */
  sideQuests: TopicStat[];
  /** "Clock it" headline: highest presence, ties broken by marks share. Null if nothing asked. */
  clockIt: TopicStat | null;
};

export function computeRadar(subject: SubjectFile): Radar {
  const papers = new Map<string, Paper>(subject.papers.map((p) => [p.paperId, p]));
  const years = [...new Set(subject.papers.map((p) => p.year))].sort((a, b) => a - b);
  const totalMaxMarks = subject.papers.reduce((sum, p) => sum + p.maxMarks, 0);

  const paperOf = (paperId: string): Paper => {
    const p = papers.get(paperId);
    if (!p) throw new Error(`unknown paperId ${paperId}`);
    return p;
  };

  const questions = subject.questions
    .filter((q) => q.source !== "ai")
    .map((q) => {
      const paper = paperOf(q.paperId);
      return { q, year: paper.year, req: requiredMarks(q, paper) };
    });

  // Topics.
  const topics: TopicStat[] = subject.syllabusTopics.map((t) => {
    const mine = questions.filter((x) => x.q.topic === t.topic);
    const heat: Record<number, number> = {};
    for (const y of years) heat[y] = 0;
    for (const x of mine) heat[x.year] = (heat[x.year] ?? 0) + x.req;
    for (const y of years) heat[y] = roundMarks(heat[y]!);
    const marks = roundMarks(mine.reduce((sum, x) => sum + x.req, 0));
    const yearsAsked = new Set(mine.map((x) => x.year)).size;
    return {
      unit: t.unit,
      topic: t.topic,
      inCurrentSyllabus: t.inCurrentSyllabus,
      heat,
      marks,
      marksShare: totalMaxMarks > 0 ? marks / totalMaxMarks : 0,
      yearsAsked,
      presence: years.length > 0 ? yearsAsked / years.length : 0,
      questionIds: mine.map((x) => x.q.id),
    };
  });
  const topicByName = new Map(topics.map((t) => [t.topic, t]));

  // Repeat offenders.
  const groups = new Map<string, typeof questions>();
  for (const x of questions) {
    if (!x.q.repeatGroup) continue;
    groups.set(x.q.repeatGroup, [...(groups.get(x.q.repeatGroup) ?? []), x]);
  }
  const repeatOffenders: RepeatOffender[] = [];
  for (const [group, members] of groups) {
    const groupYears = [...new Set(members.map((x) => x.year))].sort((a, b) => a - b);
    if (groupYears.length < 2) continue;
    const latest = [...members].sort((a, b) => b.year - a.year || a.q.id.localeCompare(b.q.id))[0]!;
    repeatOffenders.push({
      group,
      topic: latest.q.topic,
      unit: latest.q.unit,
      inCurrentSyllabus: topicByName.get(latest.q.topic)?.inCurrentSyllabus ?? false,
      years: groupYears,
      count: groupYears.length,
      marks: roundMarks(members.reduce((sum, x) => sum + x.req, 0)),
      questionIds: members.map((x) => x.q.id),
      latestText: latest.q.text,
    });
  }
  repeatOffenders.sort((a, b) => b.count - a.count || b.marks - a.marks || a.group.localeCompare(b.group));

  // Style split.
  const styleMarks = STYLES.map((style) =>
    roundMarks(questions.filter((x) => x.q.style === style).reduce((sum, x) => sum + x.req, 0)),
  );
  const styleTotal = styleMarks.reduce((a, b) => a + b, 0);
  const percents = wholePercents(styleMarks);
  const styleSplit: StyleShare[] = STYLES.map((style, i) => ({
    style,
    marks: styleMarks[i]!,
    share: styleTotal > 0 ? styleMarks[i]! / styleTotal : 0,
    percent: percents[i]!,
  }));

  // Side quests and the "clock it" headline only ever use current-syllabus topics.
  const current = topics.filter((t) => t.inCurrentSyllabus);
  const sideQuests = current.filter((t) => t.yearsAsked === 0);
  let clockIt: TopicStat | null = null;
  for (const t of current) {
    if (t.yearsAsked === 0) continue;
    // Strictly greater keeps the earlier syllabus topic on a full tie.
    if (!clockIt || t.presence > clockIt.presence || (t.presence === clockIt.presence && t.marks > clockIt.marks)) {
      clockIt = t;
    }
  }

  return {
    code: subject.code,
    name: subject.name,
    basedOn: { papers: subject.papers.length, years },
    totalMaxMarks,
    topics,
    repeatOffenders,
    styleSplit,
    sideQuests,
    clockIt,
  };
}

/** Whole-number percentages of `values` that add up to exactly 100 (largest remainder). */
export function wholePercents(values: number[]): number[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return values.map(() => 0);
  const exact = values.map((v) => (v / total) * 100);
  const out = exact.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => ({ i, rem: e - Math.floor(e) }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    out[i]! += 1;
    left -= 1;
  }
  return out;
}
