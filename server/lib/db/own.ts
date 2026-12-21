// Subjects students add and the papers in them, at Supabase. The functions, and who may see
// what, are in supabase/migrations/002_subjects.sql.

import { z } from "zod";
import { keyOf } from "../../../shared/account.js";
import {
  OWN_CODE, PAGES_MAX_BYTES, PAPER_REASONS, PAPERS_PER_SUBJECT, StoredTopics, SUBJECTS_PER_ACCOUNT,
  type AdminPapersResponse, type OwnSubject, type OwnSubjectsResponse, type PaperReason, type Session,
} from "../../../shared/own.js";
import { SESSIONS, type SyllabusTopic } from "../../../shared/subject.js";
import { UPLOAD_ID, UploadedPaperSchema, type UploadedPaper } from "../../../shared/upload.js";
import type { Supabase } from "./supabase.js";

const count = z.number().int();
const code = z.string().regex(OWN_CODE);
const Row = z.object({ code, name: z.string(), topics: count, papers: count, students: count });
const List = z.object({ mine: z.array(Row), course: z.array(Row) }).nullable();
const PaperRow = z.object({
  id: z.string().regex(UPLOAD_ID),
  content: UploadedPaperSchema,
  mine: z.boolean(),
  shared: z.boolean(),
  takenDown: z.boolean(),
  hidden: z.boolean(),
  confirmed: count,
  confirmedByMe: z.boolean(),
  reportedByMe: z.boolean(),
  pages: count,
});
const Subject = z.object({ code, name: z.string(), topics: StoredTopics, canEdit: z.boolean(), students: count, papers: z.array(PaperRow) }).nullable();
const Queue = z.object({
  bytes: z.number(),
  papers: z.array(
    z.object({
      id: z.string().regex(UPLOAD_ID),
      subject: z.string(),
      year: count,
      session: z.enum(SESSIONS),
      hidden: z.boolean(),
      pages: count,
      reasons: z.array(z.enum(PAPER_REASONS)),
    }),
  ),
});

const yes = async (answer: Promise<unknown>) => z.boolean().parse(await answer);
const image = async (answer: Promise<unknown>) => {
  const data = z.string().nullable().parse(await answer);
  return data === null ? null : Buffer.from(data, "base64");
};

// ---------------------------------------------------------------- subjects

export async function listOwnSubjects(sb: Supabase, accountId: string): Promise<OwnSubjectsResponse> {
  const list = List.parse(await sb.rpc("subject_list", { p_account: accountId }));
  return list ? { ready: true, ...list } : { ready: false, mine: [], course: [] };
}

export const addSubject = async (sb: Supabase, accountId: string, s: { code: string; name: string; topics: SyllabusTopic[] }) =>
  z.enum(["ok", "no-profile", "full"]).parse(
    await sb.rpc("subject_add", {
      p_account: accountId, p_id: s.code, p_name: s.name, p_name_key: keyOf(s.name), p_topics: s.topics, p_max: SUBJECTS_PER_ACCOUNT,
    }),
  );

export const joinSubject = async (sb: Supabase, accountId: string, subject: string) =>
  z.enum(["ok", "gone", "full"]).parse(await sb.rpc("subject_join", { p_account: accountId, p_subject: subject, p_max: SUBJECTS_PER_ACCOUNT }));

/** The subject with every paper this student may see. Null when they aren't in it. */
export const openSubject = async (sb: Supabase, accountId: string, subject: string): Promise<OwnSubject | null> =>
  Subject.parse(await sb.rpc("subject_open", { p_account: accountId, p_subject: subject }));

/** False when they may not change the list. */
export const saveTopics = (sb: Supabase, accountId: string, subject: string, topics: SyllabusTopic[]) =>
  yes(sb.rpc("subject_topics", { p_account: accountId, p_subject: subject, p_topics: topics }));

export const leaveSubject = (sb: Supabase, accountId: string, subject: string) => yes(sb.rpc("subject_leave", { p_account: accountId, p_subject: subject }));

// ---------------------------------------------------------------- papers

export type NewPaper = { id: string; subject: string; year: number; session: Session; content: UploadedPaper; hash: string; pages: Buffer[] | null };

/** pages = the pictures of a paper that is shared, null for a private one. False when it can't be added anymore. */
export const addPaper = (sb: Supabase, accountId: string, p: NewPaper) =>
  yes(
    sb.rpc("paper_add", {
      p_account: accountId,
      p_subject: p.subject,
      p_id: p.id,
      p_year: p.year,
      p_session: p.session,
      p_content: p.content,
      p_hash: p.hash,
      p_shared: p.pages !== null,
      p_pages: (p.pages ?? []).map((page) => page.toString("base64")),
      p_max_papers: PAPERS_PER_SUBJECT,
      p_max_bytes: PAGES_MAX_BYTES,
    }),
  );

type OnPaper = (sb: Supabase, accountId: string, paperId: string) => Promise<boolean>;
const onPaper = (name: string): OnPaper => (sb, accountId, paperId) => yes(sb.rpc(name, { p_account: accountId, p_id: paperId }));

/** Each is false when it isn't this student's paper, or not one they may see. */
export const deletePaper = onPaper("paper_delete");
export const unsharePaper = onPaper("paper_unshare");
export const confirmPaper = onPaper("paper_confirm");
export const pickPaperTopic = (sb: Supabase, accountId: string, paperId: string, questionId: string, topic: string) =>
  yes(sb.rpc("paper_pick", { p_account: accountId, p_id: paperId, p_question: questionId, p_topic: topic }));
export const reportPaper = (sb: Supabase, accountId: string, paperId: string, reason: PaperReason) =>
  yes(sb.rpc("paper_report", { p_account: accountId, p_id: paperId, p_reason: reason }));

export const paperPage = (sb: Supabase, accountId: string, paperId: string, page: number) =>
  image(sb.rpc("paper_page", { p_account: accountId, p_id: paperId, p_page: page }));

// ---------------------------------------------------------------- admin

export async function reportedPapers(sb: Supabase): Promise<Omit<AdminPapersResponse, "on">> {
  return { ...Queue.parse(await sb.rpc("paper_queue", {})), maxBytes: PAGES_MAX_BYTES };
}
export const reportedPage = (sb: Supabase, paperId: string, page: number) => image(sb.rpc("paper_admin_page", { p_id: paperId, p_page: page }));
/** False when nobody reported it (anymore). */
export const decidePaper = (sb: Supabase, paperId: string, keep: boolean) => yes(sb.rpc("paper_decide", { p_id: paperId, p_keep: keep }));
