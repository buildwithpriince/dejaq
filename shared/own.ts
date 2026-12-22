// Subjects students add themselves, and the papers in them (docs/PLAN-ACCOUNTS.md, part 2).
// The server hands out the topics and the papers; this turns them into the same SubjectFile
// our own subjects have, so the radar, mocks, practice and Wrapped work on both.

import { markRepeats } from "./repeats.js";
import { SESSIONS, SyllabusTopicSchema, type Question, type SubjectFile, type SyllabusTopic } from "./subject.js";
import { openPicks, topicOf, type UploadedPaper } from "./upload.js";
import { z } from "zod";

/** Random, so nobody can guess one, and never the code of a subject of ours. */
export const OWN_CODE = /^my[a-z2-7]{10}$/;

export type Session = (typeof SESSIONS)[number];
export const SESSION_NAMES: Record<Session, string> = { endsem: "end sem", midsem: "mid sem", remedial: "remedial" };

export const SUBJECT_NAME_MAX = 80;
export const SUBJECTS_PER_ACCOUNT = 12;
/** Papers one student can add to one subject. */
export const PAPERS_PER_SUBJECT = 20;

// ---------------------------------------------------------------- topics

export const TOPICS_MIN = 3;
export const TOPICS_MAX = 120;
export const TOPIC_MAX = 120;
export const UNIT_MAX = 80;
/** A pasted syllabus. About five pages. */
export const SYLLABUS_MAX = 15_000;
/** The unit of topics that aren't under a heading. */
export const NO_UNIT = "Topics";

export type Topic = { unit: string; topic: string };

const topicKey = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const tidy = (s: string) => s.normalize("NFKC").replace(/[\p{Cc}\p{Cf}<>]/gu, " ").replace(/\s+/g, " ").trim();

/**
 * One topic per line; a line that ends with ":" starts a unit. Commas never split anything: "Stacks,
 * queues and deques" is what the student wrote, so it is one topic.
 */
export function parseTopics(text: string): Topic[] {
  const out: Topic[] = [];
  const seen = new Set<string>();
  let unit = NO_UNIT;
  for (const raw of text.split("\n")) {
    const line = tidy(raw).replace(/^(?:[-*•–·]|\d{1,2}[.)])\s+/, "");
    if (!line) continue;
    if (line.endsWith(":")) {
      unit = line.slice(0, -1).trim().slice(0, UNIT_MAX) || NO_UNIT;
      continue;
    }
    const topic = line.slice(0, TOPIC_MAX).trim();
    if (seen.has(topicKey(topic))) continue; // listed twice
    seen.add(topicKey(topic));
    out.push({ unit, topic });
  }
  return out;
}

/** The same list as text, for the box it is edited in. */
export function topicsAsText(topics: readonly Topic[]): string {
  const units = [...new Set(topics.map((t) => t.unit))];
  return units
    .map((unit) => {
      const lines = topics.filter((t) => t.unit === unit).map((t) => t.topic);
      return (units.length === 1 && unit === NO_UNIT ? lines : [`${unit}:`, ...lines]).join("\n");
    })
    .join("\n\n");
}

const line = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => s !== "" && s === tidy(s));
/** What the server takes: tidy, no topic twice. */
export const TopicsSchema = z
  .array(z.strictObject({ unit: line(UNIT_MAX), topic: line(TOPIC_MAX) }))
  .min(TOPICS_MIN)
  .max(TOPICS_MAX)
  .refine((list) => new Set(list.map((t) => topicKey(t.topic))).size === list.length);

/** Stored with the subject. */
export const StoredTopics = z.array(SyllabusTopicSchema);
export const asSyllabus = (topics: readonly Topic[]): SyllabusTopic[] => topics.map((t) => ({ ...t, inCurrentSyllabus: true }));

// ---------------------------------------------------------------- what the server answers

export type OwnSubjectRow = {
  code: string;
  name: string;
  topics: number;
  /** Exams this student can see papers of. */
  papers: number;
  students: number;
};
/** GET /api/my/subjects. ready = the sign-up page is filled in. */
export type OwnSubjectsResponse = { ready: boolean; mine: OwnSubjectRow[]; course: OwnSubjectRow[] };

export type OwnPaper = {
  id: string;
  content: UploadedPaper;
  /** This student added it. Who added the others is never said. */
  mine: boolean;
  shared: boolean;
  /** Set for the student who added it: an admin decided it can't be shared. */
  takenDown: boolean;
  /** Reported, so only the student who added it still sees it. */
  hidden: boolean;
  /** Other students who said it is the real paper. */
  confirmed: number;
  confirmedByMe: boolean;
  reportedByMe: boolean;
  /** Pictures to look at. 0 when there are none. */
  pages: number;
};
/** GET /api/my/subjects/:code. */
export type OwnSubject = {
  code: string;
  name: string;
  topics: SyllabusTopic[];
  /** May change the topic list. */
  canEdit: boolean;
  students: number;
  papers: OwnPaper[];
};

export const PAPER_REASONS = ["wrong", "names", "not-allowed", "rude"] as const;
export type PaperReason = (typeof PAPER_REASONS)[number];

/** GET /api/admin/papers. */
export type AdminPapersResponse = {
  on: boolean;
  /** What all page pictures take together, and how much they may. */
  bytes: number;
  maxBytes: number;
  papers: { id: string; subject: string; year: number; session: Session; hidden: boolean; pages: number; reasons: PaperReason[] }[];
};

/** All pictures together. Supabase's free database holds 500 MB, and the profiles need it too. */
export const PAGES_MAX_BYTES = 350 * 1024 * 1024;
export const PAGE_MAX_BYTES = 1.5 * 1024 * 1024;
/** Longest side of a page picture, in pixels. */
export const PAGE_MAX_SIDE = 3000;

/** "end sem 2025" */
export const examName = (p: Pick<OwnPaper, "content">) => `${SESSION_NAMES[p.content.paper.session]} ${p.content.paper.year}`;

// ---------------------------------------------------------------- as a subject like ours

/** The same exam can be there twice: from two students. Yours counts, then a checked one, then the oldest. */
export function countedPapers(papers: readonly OwnPaper[]): OwnPaper[] {
  const best = new Map<string, OwnPaper>();
  const rank = (p: OwnPaper) => (p.mine ? 2 : p.confirmed > 0 ? 1 : 0);
  for (const p of papers) {
    const key = p.content.paper.paperId;
    const now = best.get(key);
    if (!now || rank(p) > rank(now)) best.set(key, p);
  }
  return [...best.values()].sort((a, b) => a.content.paper.year - b.content.paper.year);
}

/** A paper with only the topics the subject has now: a topic that was taken off the list is asked again. */
export function withTopics(paper: UploadedPaper, topics: readonly Topic[]): UploadedPaper {
  const known = new Set(topics.map((t) => t.topic));
  const matches = Object.fromEntries(
    Object.entries(paper.matches).map(([id, m]) => {
      const options = m.options.filter((o) => known.has(o.topic));
      return [id, m.picked !== undefined && known.has(m.picked) ? { options, picked: m.picked } : { options }];
    }),
  );
  return { ...paper, matches };
}

/** The papers that count, with the topics as they are now. */
export const papersNow = (own: OwnSubject) => countedPapers(own.papers).map((p) => withTopics(p.content, own.topics));

/** Null while there is no paper to count: a radar of nothing would only be a list of zeros. */
export function asSubjectFile(own: OwnSubject): SubjectFile | null {
  const papers = papersNow(own);
  return papers.length === 0 ? null : fileOf(own, papers);
}

/**
 * The subject as a mock paper needs it, made from the papers alone. A mock keeps the papers it was
 * started with, so what the course adds or changes meanwhile can't change the paper you're writing.
 */
export function mockFile(own: Pick<OwnSubject, "code" | "name">, papers: readonly UploadedPaper[]): SubjectFile {
  const topics = new Set(papers.flatMap((p) => p.questions.flatMap((q) => topicOf(p, q.id) ?? [])));
  return fileOf({ ...own, topics: asSyllabus([...topics].map((topic) => ({ unit: NO_UNIT, topic }))) }, papers);
}

function fileOf(own: Pick<OwnSubject, "code" | "name" | "topics">, papers: readonly UploadedPaper[]): SubjectFile {
  const unitOf = new Map(own.topics.map((t) => [t.topic, t.unit]));
  const questions = papers.flatMap((p) =>
    p.questions.flatMap((q): Question[] => {
      const topic = topicOf(p, q.id);
      // These are the subject's papers, not an extra one next to ours.
      return topic === null ? [] : [{ ...q, topic, unit: unitOf.get(topic)!, source: "pyq" }];
    }),
  );
  return {
    code: own.code,
    name: own.name,
    years: [...new Set(papers.map((p) => p.paper.year))],
    papers: papers.map((p) => p.paper),
    syllabusTopics: own.topics,
    questions: markRepeats(questions),
    aiPool: [],
    keyPoints: {},
  };
}

/** Questions of your own papers that still need a topic. */
export const picksLeft = (own: OwnSubject) =>
  own.papers.filter((p) => p.mine).reduce((sum, p) => sum + openPicks(withTopics(p.content, own.topics)).length, 0);

// ---------------------------------------------------------------- readable addresses

const SLUG_MAX = 40;
/** "OOPJ" → "oopj", "Object Oriented Programming (Java)" → "object-oriented-programming-java". */
export function slugOf(name: string): string {
  const words = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  let slug = "";
  for (const word of words) {
    const next = slug ? `${slug}-${word}` : word;
    if (next.length > SLUG_MAX) break;
    slug = next;
  }
  return slug || (words[0] ?? "").slice(0, SLUG_MAX) || "subject";
}

/**
 * The address word of each subject a student added, from its name: /s/oopj instead of /s/myoxi2y4ldj6.
 * Unique in this student's lists (their own first, then their course's), never one of our subject codes
 * (`taken`) and never shaped like a subject's code, so a code in an address still means that subject.
 */
export function ownSlugs(rows: readonly { code: string; name: string }[], taken: readonly string[]): Map<string, string> {
  const used = new Set(taken);
  const slugs = new Map<string, string>();
  for (const { code, name } of rows) {
    if (slugs.has(code)) continue;
    const base = slugOf(name);
    let slug = base;
    for (let n = 2; used.has(slug) || OWN_CODE.test(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    slugs.set(code, slug);
  }
  return slugs;
}
