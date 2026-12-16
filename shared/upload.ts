// Uploaded papers (SPEC §6 "Upload"): the limits, the "not sure: X or Y?" rule and
// how a paper you uploaded joins a subject for your own radar and mocks.
// Used by the server (checks, storage) and the client (radar, picker).

import { z } from "zod";
import { computeRadar, type Radar } from "./radar.js";
import { PaperSchema, QuestionSchema, type Question, type SubjectFile } from "./subject.js";

export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
export const UPLOAD_MAX_PAGES = 12;
export const UPLOAD_MIMES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
export type UploadMime = (typeof UPLOAD_MIMES)[number];

export const UPLOAD_FIRST_YEAR = 2000;
/** A paper earns an unlock only if it is older than the ones we collect ourselves. */
export const CONTRIBUTION_LAST_YEAR = 2022;

export const UPLOAD_ID = /^[a-f0-9]{32}$/;

export const PURPOSES = ["personal", "contribution"] as const;
export type UploadPurpose = (typeof PURPOSES)[number];
export type UploadStatus = "processing" | "ready" | "pending_review" | "approved" | "rejected" | "failed";

/** Why a paper couldn't be turned into a radar. The client has the words for each. */
export const UPLOAD_PROBLEMS = ["not-a-paper", "wrong-subject", "marks", "unreadable", "busy", "interrupted"] as const;
export type UploadProblem = (typeof UPLOAD_PROBLEMS)[number];

// ---------------------------------------------------------------- topic matches

/** Below this the match is a guess, so we ask. */
export const LOW_CONFIDENCE = 0.7;
/** Two topics this close are a tie, so we ask. */
export const NEAR_TIE = 0.1;

export type TopicMatch = { topic: string; confidence: number };

/** `options` best first. No option at all also means "ask". */
export function notSure(options: readonly TopicMatch[]): boolean {
  const [first, second] = options;
  if (!first || first.confidence < LOW_CONFIDENCE) return true;
  return second !== undefined && first.confidence - second.confidence <= NEAR_TIE + 1e-9;
}

// ---------------------------------------------------------------- the stored result

const TopicMatchSchema = z.strictObject({ topic: z.string().min(1), confidence: z.number().min(0).max(1) });

/** A question as read from an uploaded paper. Its topic lives in `matches`, because it can still change. */
export const UploadedQuestionSchema = QuestionSchema.omit({ unit: true, topic: true, topic2: true, repeatGroup: true, figureCrop: true });

export const UploadedPaperSchema = z.strictObject({
  paper: PaperSchema,
  questions: z.array(UploadedQuestionSchema).min(1),
  /** Per question id: the AI's options (best first) and the student's own choice, which always wins. */
  matches: z.record(z.string(), z.strictObject({ options: z.array(TopicMatchSchema).max(2), picked: z.string().optional() })),
});
export type UploadedPaper = z.infer<typeof UploadedPaperSchema>;
export type UploadedQuestion = UploadedPaper["questions"][number];

/** The topic a question counts under: the student's choice, else our best guess, else none yet. */
export function topicOf(p: UploadedPaper, questionId: string): string | null {
  const m = p.matches[questionId];
  return m?.picked ?? m?.options[0]?.topic ?? null;
}

/** Questions the student still has to place: "not sure: X or Y?". */
export function openPicks(p: UploadedPaper): UploadedQuestion[] {
  return p.questions.filter((q) => {
    const m = p.matches[q.id];
    return !m || (m.picked === undefined && notSure(m.options));
  });
}

// ---------------------------------------------------------------- joining a subject

/**
 * The subject plus this device's papers. A paper we already have is left out, so
 * nothing is counted twice; of two uploads of the same paper the last one wins.
 * `sureOnly` also leaves out questions whose topic is still open (for mocks).
 */
export function withUploads(subject: SubjectFile, uploads: readonly UploadedPaper[], opts: { sureOnly?: boolean } = {}): SubjectFile {
  const known = new Set(subject.papers.map((p) => p.paperId));
  const mine = new Map(uploads.filter((u) => !known.has(u.paper.paperId)).map((u) => [u.paper.paperId, u]));
  if (mine.size === 0) return subject;
  const unitOf = new Map(subject.syllabusTopics.map((t) => [t.topic, t.unit]));

  const questions: Question[] = [...mine.values()].flatMap((u) => {
    const open = new Set(opts.sureOnly ? openPicks(u).map((q) => q.id) : []);
    return u.questions.flatMap((q) => {
      const topic = topicOf(u, q.id);
      const unit = topic === null ? undefined : unitOf.get(topic);
      return topic === null || unit === undefined || open.has(q.id) ? [] : [{ ...q, topic, unit }];
    });
  });
  const papers = [...subject.papers, ...[...mine.values()].map((u) => u.paper)].sort((a, b) => a.year - b.year);
  return {
    ...subject,
    papers,
    years: [...new Set(papers.map((p) => p.year))],
    questions: [...subject.questions, ...questions],
  };
}

export const alreadyHave = (subject: SubjectFile, p: UploadedPaper) => subject.papers.some((x) => x.paperId === p.paper.paperId);

export function personalRadar(subject: SubjectFile, upload: UploadedPaper): Radar {
  return computeRadar(withUploads(subject, [upload]));
}
