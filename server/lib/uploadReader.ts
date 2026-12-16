// Reads uploaded papers in the background: the upload request answers at once and the
// page asks again until the paper is done. At most two at a time, because a 10 MB scan
// is about 30 MB in memory on its way to the AI and the server has 256 MB.

import { z } from "zod";
import { UploadedPaperSchema, type UploadMime } from "../../shared/upload.js";
import { istDay } from "../../shared/time.js";
import { AiError, type Ai } from "./ai.js";
import type { DB } from "./db/index.js";
import { aiCallsToday, closeInterrupted, filesInUse, finishUpload, markFileGone, takeAiCall, type UploadRow } from "./db/uploads.js";
import type { Env } from "./env.js";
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

type Job = Pick<UploadRow, "id" | "subject" | "year" | "purpose" | "file"> & { mime: UploadMime };
export type UploadReader = ReturnType<typeof uploadReader>;

export function uploadReader({ db, env, files, subjects, ai }: { db: DB; env: Env; files: UploadFiles; subjects: SubjectStore; ai: Ai | null }) {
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
      const subject = subjects.files.get(job.subject);
      if (!counted || !subject) throw new AiError("down", "reading is off");
      const stored: StoredPaper = await readUpload(counted, file(), subject, job.year);
      finishUpload(db, job.id, { status: "ready", extracted: JSON.stringify(stored) });
    } catch (err) {
      if (!(err instanceof PaperProblem)) logProblem(err);
      const problem = err instanceof PaperProblem ? err.problem : err instanceof AiError && err.kind === "down" ? "busy" : "unreadable";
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
    usage: () => ({ on: ai !== null, callsToday: aiCallsToday(db, istDay()), dailyCap: cap }),
    add(job: Job): void {
      waiting.push(job);
      next();
    },
  };
}

/** Only our own short messages are logged, never what was in a paper or an answer. */
function logProblem(err: unknown): void {
  console.warn(`[upload] ${err instanceof AiError ? `AI ${err.kind}: ${err.message}` : err instanceof Error ? err.name : "unknown problem"}`);
}
