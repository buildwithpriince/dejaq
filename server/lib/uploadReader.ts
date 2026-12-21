// Reads uploaded papers in the background: the upload request answers at once and the
// page asks again until the paper is done. At most two at a time, because a 10 MB scan
// is about 30 MB in memory on its way to the AI and the server has 256 MB.

import { z } from "zod";
import { UploadedPaperSchema, type UploadMime } from "../../shared/upload.js";
import { istDay } from "../../shared/time.js";
import type { Session } from "../../shared/own.js";
import { samePaper } from "../../shared/repeats.js";
import { AiError, type Ai } from "./ai.js";
import type { DB } from "./db/index.js";
import { aiCallsToday, closeInterrupted, filesInUse, finishUpload, markFileGone, takeAiCall, type UploadRow } from "./db/uploads.js";
import { addPaper, confirmPaper, openSubject, type NewPaper } from "./db/own.js";
import { SupabaseError, type Supabase } from "./db/supabase.js";
import type { Env } from "./env.js";
import { unpackPages } from "./pages.js";
import { HeaderSchema, PaperProblem, readHeader, readUpload, type PaperHeader } from "./readPaper.js";
import type { SubjectStore } from "./subjects.js";
import type { UploadFiles } from "./uploadFiles.js";

const AT_ONCE = 2;

/** What `extracted_json` holds: a personal paper, or the heading of a contributed one. */
const StoredPaper = z.strictObject({ result: UploadedPaperSchema, year: z.number().int().nullable() });
export type StoredPaper = z.infer<typeof StoredPaper>;

export const storedPaper = (row: UploadRow): StoredPaper | null =>
  row.purpose === "personal" && row.extracted ? StoredPaper.parse(JSON.parse(row.extracted)) : null;
export const storedHeading = (row: UploadRow): PaperHeader | null =>
  row.purpose === "contribution" && row.extracted ? HeaderSchema.parse(JSON.parse(row.extracted)) : null;

/** own: a paper for a subject this student is in. Its file holds page pictures (pages.ts). */
type Job = Pick<UploadRow, "id" | "subject" | "year" | "purpose" | "file"> & {
  mime: UploadMime;
  own?: { accountId: string; session: Session; shared: boolean; hash: string };
};
export type UploadReader = ReturnType<typeof uploadReader>;

type Deps = { db: DB; env: Env; files: UploadFiles; subjects: SubjectStore; ai: Ai | null; supabase: Supabase | null };

export function uploadReader({ db, env, files, subjects, ai, supabase }: Deps) {
  const cap = env.AI_DAILY_CAP;
  closeInterrupted(db);
  files.sweep(filesInUse(db));

  /** Every single call is booked against the day, also second tries. */
  const counted: Ai | null =
    ai &&
    ((req) => {
      if (!takeAiCall(db, istDay(), cap)) return Promise.reject(new AiError("down", "daily cap reached"));
      return ai(req);
    });

  /** Reads a paper for a subject a student added and puts it there. */
  const readOwn = async (job: Job, own: NonNullable<Job["own"]>): Promise<void> => {
    if (!counted || !supabase) throw new AiError("down", "reading is off");
    const subject = await openSubject(supabase, own.accountId, job.subject);
    if (!subject) throw new AiError("down", "not in this subject anymore");
    const pages = unpackPages(files.read(job.file));
    const { result } = await readUpload(
      counted,
      pages.map((data) => ({ mime: job.mime, data })),
      { code: subject.code, name: subject.name, year: job.year, own: { session: own.session } },
      subject.topics,
    );
    const paper: NewPaper = {
      id: job.id, subject: job.subject, year: job.year, session: own.session, content: result, hash: own.hash, pages: own.shared ? pages : null,
    };
    if (!(await twice(() => addPaper(supabase, own.accountId, paper)))) throw new AiError("down", "couldn't be added");
    // Two students sent the same paper without knowing of each other: each checks the other's.
    // The very same file proves nothing, one of them may have passed it on.
    if (!own.shared) return;
    for (const other of subject.papers) {
      if (other.mine || !other.shared || other.content.paper.paperId !== result.paper.paperId || !samePaper(other.content.questions, result.questions)) continue;
      await confirmPaper(supabase, own.accountId, other.id);
    }
  };

  const run = async (job: Job): Promise<void> => {
    const file = () => ({ mime: job.mime, data: files.read(job.file) });
    if (job.purpose === "contribution") {
      // A person decides about these. The heading is only a hint, so reading may fail.
      let heading: PaperHeader | null = null;
      try {
        if (counted) heading = await readHeader(counted, file());
      } catch (err) {
        logProblem(err);
      }
      finishUpload(db, job.id, { status: "pending_review", ...(heading ? { extracted: JSON.stringify(heading) } : {}) });
      return;
    }
    try {
      if (job.own) {
        await readOwn(job, job.own);
        finishUpload(db, job.id, { status: "ready" });
        return;
      }
      const subject = subjects.files.get(job.subject);
      if (!counted || !subject) throw new AiError("down", "reading is off");
      const stored: StoredPaper = await readUpload(counted, [file()], { code: subject.code, name: subject.name, year: job.year }, subject.syllabusTopics);
      finishUpload(db, job.id, { status: "ready", extracted: JSON.stringify(stored) });
    } catch (err) {
      if (!(err instanceof PaperProblem)) logProblem(err);
      const problem = err instanceof PaperProblem ? err.problem : (err instanceof AiError && err.kind === "down") || err instanceof SupabaseError ? "busy" : "unreadable";
      finishUpload(db, job.id, { status: "failed", problem });
    } finally {
      // The radar only needs the questions. The scan itself is not kept.
      files.remove(job.file);
      markFileGone(db, job.id);
    }
  };

  const waiting: Job[] = [];
  let running = 0;
  const next = (): void => {
    while (running < AT_ONCE && waiting.length > 0) {
      running++;
      void run(waiting.shift()!)
        .catch((err: unknown) => console.error("[upload] reading stopped:", err instanceof Error ? err.name : "unknown"))
        .finally(() => {
          running--;
          next();
        });
    }
  };

  return {
    /** True when a personal paper can be read now: an AI is set up and today's calls aren't used up. */
    canRead: () => ai !== null && aiCallsToday(db, istDay()) < cap,
    /** The AI with today's calls counted, for the one other thing it does: a syllabus. */
    ai: counted,
    usage: () => ({ on: ai !== null, callsToday: aiCallsToday(db, istDay()), dailyCap: cap }),
    add(job: Job): void {
      waiting.push(job);
      next();
    },
  };
}

/** Reading a paper costs a minute and two AI calls. One hiccup on the way to Supabase shouldn't waste them. */
async function twice<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (err) {
    if (!(err instanceof SupabaseError)) throw err;
    await new Promise((done) => setTimeout(done, 2000));
    return action();
  }
}

/** Only our own short messages are logged, never what was in a paper or an answer. */
function logProblem(err: unknown): void {
  console.warn(`[upload] ${err instanceof AiError ? `AI ${err.kind}: ${err.message}` : err instanceof SupabaseError ? err.message : err instanceof Error ? err.name : "unknown problem"}`);
}
