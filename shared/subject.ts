// Subject data: the schema of data/subjects/<code>.json and the checks it must pass.
// See docs/SPEC.md §3. Used by the validation script, the tests and (later) radar.ts.
//
// Marks rule: a question inside a choice group (an OR pair, or "answer any k of n")
// counts as marks × attempt / of. That is the "required marks" a student actually
// writes, and per paper it must add up to maxMarks.

import { z } from "zod";

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const SESSIONS = ["endsem", "midsem", "remedial"] as const;
export const STYLES = ["theory", "code", "numerical", "diagram"] as const;
export const SOURCES = ["pyq", "upload", "ai"] as const;

export const SectionSchema = z.strictObject({
  name: z.string().min(1),
  // Top-level questions in this section that must be answered / that are printed.
  // Choice inside a question is modelled with choiceGroups, not here.
  attempt: z.number().int().positive(),
  of: z.number().int().positive(),
});

export const ChoiceGroupSchema = z.strictObject({
  id: z.string().regex(slug), // e.g. "q2a", unique within the paper
  attempt: z.number().int().positive(), // OR pair: 1
  of: z.number().int().positive(), // OR pair: 2
});

export const PaperSchema = z.strictObject({
  paperId: z.string().regex(slug), // subject-year-session, e.g. "ds-2025-endsem"
  year: z.number().int().min(2000).max(2100),
  session: z.enum(SESSIONS),
  maxMarks: z.number().int().positive(),
  sections: z.array(SectionSchema).min(1),
  choiceGroups: z.array(ChoiceGroupSchema),
});

export const QuestionSchema = z.strictObject({
  id: z.string().regex(slug), // paperId + "-q" + number, e.g. "ds-2025-endsem-q3b-i"
  paperId: z.string().regex(slug),
  qno: z.string().min(1), // as shown to students, normalised: "3(b)(ii)"
  section: z.string().min(1).optional(),
  choiceGroup: z.string().regex(slug).optional(),
  text: z.string().min(1), // maths as LaTeX between $…$
  marks: z.number().positive(),
  unit: z.string().min(1),
  topic: z.string().min(1),
  topic2: z.string().min(1).optional(),
  style: z.enum(STYLES),
  source: z.enum(SOURCES),
  repeatGroup: z.string().regex(slug).optional(),
  hasFigure: z.boolean().optional(),
  figureCrop: z.string().min(1).optional(),
  unclear: z.boolean().optional(),
});

export const SyllabusTopicSchema = z.strictObject({
  unit: z.string().min(1),
  topic: z.string().min(1),
  inCurrentSyllabus: z.boolean(),
});

export const SubjectFileSchema = z.strictObject({
  code: z.string().regex(/^[a-z0-9]+$/),
  name: z.string().min(1),
  years: z.array(z.number().int()),
  papers: z.array(PaperSchema).min(1),
  // Written by hand as a list, never split automatically from a syllabus paragraph.
  syllabusTopics: z.array(SyllabusTopicSchema).min(1),
  questions: z.array(QuestionSchema),
  aiPool: z.array(QuestionSchema),
  keyPoints: z.record(z.string(), z.array(z.string().min(1))),
});

export type Section = z.infer<typeof SectionSchema>;
export type ChoiceGroup = z.infer<typeof ChoiceGroupSchema>;
export type Paper = z.infer<typeof PaperSchema>;
export type Question = z.infer<typeof QuestionSchema>;
export type SyllabusTopic = z.infer<typeof SyllabusTopicSchema>;
export type SubjectFile = z.infer<typeof SubjectFileSchema>;

/** Marks a question is worth towards what a student must answer. */
export function requiredMarks(q: Pick<Question, "marks" | "choiceGroup">, paper: Paper): number {
  if (!q.choiceGroup) return q.marks;
  const group = paper.choiceGroups.find((g) => g.id === q.choiceGroup);
  if (!group) throw new Error(`unknown choice group ${q.choiceGroup} in ${paper.paperId}`);
  return (q.marks * group.attempt) / group.of;
}

/**
 * Sum of required marks of a paper's questions. Choice parts are fractions
 * (2 marks × 3/5 = 1.2), so the sum is rounded to drop floating-point dust.
 */
export function paperRequiredMarks(paper: Paper, questions: Pick<Question, "paperId" | "marks" | "choiceGroup">[]): number {
  const total = questions
    .filter((q) => q.paperId === paper.paperId)
    .reduce((sum, q) => sum + requiredMarks(q, paper), 0);
  return roundMarks(total);
}

/** Drops floating-point dust from sums of fractional marks (keeps 6 decimals). */
export function roundMarks(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

export type ValidationResult = { errors: string[]; warnings: string[] };

const EPS = 1e-6;
const UNCLEAR_MARK = "[?]";
const KEY_POINTS_MIN = 3;
const KEY_POINTS_MAX = 5;

/**
 * Every check from SPEC §3. Errors block saving the file; warnings are work
 * still to do (key points, figure crops) that does not make the data wrong.
 */
export function validateSubject(input: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const parsed = SubjectFileSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`schema: ${issue.path.join(".") || "(root)"}: ${issue.message}`);
    }
    return { errors, warnings };
  }
  const s = parsed.data;

  // Syllabus: unique topics (case-insensitive), so a topic can't be listed twice.
  const topicUnit = new Map<string, string>();
  const seenTopicKeys = new Set<string>();
  for (const t of s.syllabusTopics) {
    const key = t.topic.trim().toLowerCase();
    if (seenTopicKeys.has(key)) errors.push(`syllabus: topic "${t.topic}" is listed twice`);
    seenTopicKeys.add(key);
    topicUnit.set(t.topic, t.unit);
  }

  // Papers: unique IDs that follow subject-year-session.
  const papers = new Map<string, Paper>();
  for (const p of s.papers) {
    const expected = `${s.code}-${p.year}-${p.session}`;
    if (p.paperId !== expected) errors.push(`paper ${p.paperId}: paperId must be ${expected}`);
    if (papers.has(p.paperId)) errors.push(`paper ${p.paperId}: duplicate paperId`);
    papers.set(p.paperId, p);

    const groupIds = new Set<string>();
    for (const g of p.choiceGroups) {
      if (groupIds.has(g.id)) errors.push(`paper ${p.paperId}: duplicate choice group ${g.id}`);
      groupIds.add(g.id);
      if (g.attempt >= g.of) errors.push(`paper ${p.paperId}: choice group ${g.id} must have attempt < of`);
    }
    for (const sec of p.sections) {
      if (sec.attempt !== sec.of) {
        errors.push(
          `paper ${p.paperId}: section "${sec.name}" has attempt ${sec.attempt} of ${sec.of}; ` +
            `model the choice as a choice group instead`,
        );
      }
    }
  }

  const years = [...new Set(s.papers.map((p) => p.year))].sort((a, b) => a - b);
  if (JSON.stringify(years) !== JSON.stringify(s.years)) {
    errors.push(`years must be [${years.join(", ")}] (sorted years of the papers)`);
  }

  const checkTopics = (q: Question, where: string) => {
    const unit = topicUnit.get(q.topic);
    if (unit === undefined) errors.push(`${where}: topic "${q.topic}" is not in the syllabus list`);
    else if (unit !== q.unit) errors.push(`${where}: unit "${q.unit}" should be "${unit}" for topic "${q.topic}"`);
    if (q.topic2 !== undefined) {
      if (!topicUnit.has(q.topic2)) errors.push(`${where}: topic2 "${q.topic2}" is not in the syllabus list`);
      if (q.topic2 === q.topic) errors.push(`${where}: topic2 repeats topic`);
    }
    const hasMark = q.text.includes(UNCLEAR_MARK);
    if (hasMark && q.unclear !== true) errors.push(`${where}: text has [?] but unclear is not true`);
    if (!hasMark && q.unclear === true) errors.push(`${where}: unclear is true but text has no [?]`);
    if (q.figureCrop !== undefined && q.hasFigure !== true) errors.push(`${where}: figureCrop without hasFigure`);
  };

  // Questions.
  const ids = new Set<string>();
  const groupMembers = new Map<string, Question[]>(); // "paperId/groupId" -> questions
  for (const q of s.questions) {
    const where = `question ${q.id}`;
    if (ids.has(q.id)) errors.push(`${where}: duplicate id`);
    ids.add(q.id);
    if (q.source !== "pyq") errors.push(`${where}: questions[] must have source "pyq"`);

    const paper = papers.get(q.paperId);
    if (!paper) {
      errors.push(`${where}: unknown paperId ${q.paperId}`);
      continue;
    }
    if (!q.id.startsWith(`${q.paperId}-q`)) errors.push(`${where}: id must start with ${q.paperId}-q`);
    if (q.section !== undefined && !paper.sections.some((sec) => sec.name === q.section)) {
      errors.push(`${where}: unknown section "${q.section}"`);
    }
    if (q.choiceGroup !== undefined) {
      if (!paper.choiceGroups.some((g) => g.id === q.choiceGroup)) {
        errors.push(`${where}: unknown choice group ${q.choiceGroup}`);
      } else {
        const key = `${q.paperId}/${q.choiceGroup}`;
        groupMembers.set(key, [...(groupMembers.get(key) ?? []), q]);
      }
    }
    checkTopics(q, where);
    if (q.hasFigure && !q.figureCrop) warnings.push(`${where}: has a figure but no "see original" crop yet`);
  }

  // Choice groups: right number of options, all worth the same marks, none unused.
  for (const p of s.papers) {
    for (const g of p.choiceGroups) {
      const members = groupMembers.get(`${p.paperId}/${g.id}`) ?? [];
      if (members.length !== g.of) {
        errors.push(`paper ${p.paperId}: choice group ${g.id} has ${members.length} questions, expected ${g.of}`);
      }
      if (new Set(members.map((m) => m.marks)).size > 1) {
        errors.push(`paper ${p.paperId}: choice group ${g.id} options have different marks`);
      }
    }
  }

  // Required marks must equal maxMarks (skip papers whose groups are already broken).
  for (const p of s.papers) {
    try {
      const total = paperRequiredMarks(p, s.questions);
      if (Math.abs(total - p.maxMarks) > EPS) {
        errors.push(`paper ${p.paperId}: required marks ${round(total)} ≠ maxMarks ${p.maxMarks}`);
      }
    } catch {
      // already reported above
    }
  }

  // Repeat groups must span at least two different papers.
  const repeatPapers = new Map<string, Set<string>>();
  for (const q of s.questions) {
    if (!q.repeatGroup) continue;
    repeatPapers.set(q.repeatGroup, (repeatPapers.get(q.repeatGroup) ?? new Set()).add(q.paperId));
  }
  for (const [group, ps] of repeatPapers) {
    if (ps.size < 2) errors.push(`repeat group ${group}: appears in only one paper`);
  }

  // AI pool: clearly marked as AI, never mixed into papers or repeat groups.
  for (const q of s.aiPool) {
    const where = `aiPool ${q.id}`;
    if (ids.has(q.id)) errors.push(`${where}: duplicate id`);
    ids.add(q.id);
    if (q.source !== "ai") errors.push(`${where}: source must be "ai"`);
    if (q.paperId !== `${s.code}-ai`) errors.push(`${where}: paperId must be ${s.code}-ai`);
    if (q.choiceGroup || q.repeatGroup || q.section) errors.push(`${where}: no section, choiceGroup or repeatGroup`);
    checkTopics(q, where);
  }

  // Key points: 3–5 bullets, only for questions that exist.
  for (const [id, points] of Object.entries(s.keyPoints)) {
    if (!ids.has(id)) errors.push(`keyPoints ${id}: no such question`);
    if (points.length < KEY_POINTS_MIN || points.length > KEY_POINTS_MAX) {
      errors.push(`keyPoints ${id}: needs ${KEY_POINTS_MIN}–${KEY_POINTS_MAX} points, has ${points.length}`);
    }
  }
  const missingKeyPoints = [...ids].filter((id) => !(id in s.keyPoints)).length;
  if (missingKeyPoints > 0) warnings.push(`${missingKeyPoints} questions have no key points yet`);
  if (s.aiPool.length === 0) warnings.push(`aiPool is empty`);

  return { errors, warnings };
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
