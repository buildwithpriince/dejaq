// The review queue for contributed papers, and the backup (database and uploaded files). Opened by the
// ADMIN_TOKEN env var in an x-admin-token header; there is no admin account or cookie,
// so another website can't make an admin's browser do anything here.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { istDay } from "../../shared/time.js";
import { COLLEGE_ID, type AdminCollegesResponse } from "../../shared/account.js";
import { PAGES_MAX_BYTES, type AdminPapersResponse } from "../../shared/own.js";
import { COUNTABLE, NUMBERS_DAYS } from "../../shared/numbers.js";
import type { AdminQueueResponse } from "../../shared/types.js";
import { UPLOAD_ID } from "../../shared/upload.js";
import { backupDb, type DB } from "../lib/db/index.js";
import { decidePaper, reportedPage, reportedPapers } from "../lib/db/own.js";
import { collegeQueue, decideCollege } from "../lib/db/profiles.js";
import { readNumbers, readTrend } from "../lib/db/numbers.js";
import { closeReport, openReports } from "../lib/db/reports.js";
import type { Supabase } from "../lib/db/supabase.js";
import { decideUpload, getUpload, markFileGone, reviewQueue } from "../lib/db/uploads.js";
import type { Env } from "../lib/env.js";
import type { UploadFiles } from "../lib/uploadFiles.js";
import type { SubjectStore } from "../lib/subjects.js";
import { storedHeading, type UploadReader } from "../lib/uploadReader.js";

/** Wrong tokens per IP per 15 minutes. */
export const ADMIN_TRIES = 10;

const Params = z.strictObject({ id: z.string().regex(UPLOAD_ID) });
const DecisionBody = z.strictObject({ decision: z.enum(["approve", "reject"]) });
const ReportBody = z.strictObject({ decision: z.enum(["dismiss", "reset-alias"]) });
const CollegeParams = z.strictObject({ id: z.string().regex(COLLEGE_ID) });
/** null = put it on the list, an id = it is the same college as that one. */
const CollegeBody = z.strictObject({ sameAs: z.string().regex(COLLEGE_ID).nullable() });
const PageParams = Params.extend({ page: z.string().regex(/^(?:[1-9]|1[0-2])$/).transform(Number) });
const PaperBody = z.strictObject({ decision: z.enum(["keep", "take-down"]) });
const Days = z.enum(NUMBERS_DAYS.map(String) as [string, ...string[]]).default("30").transform(Number);
const NumbersQuery = z.strictObject({ days: Days });
const TrendQuery = z.strictObject({ days: Days, what: z.enum(COUNTABLE as [string, ...string[]]) });
const EXTENSION: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

const digest = (s: string) => createHash("sha256").update(s).digest();

type Deps = { db: DB; env: Env; files: UploadFiles; reader: UploadReader; subjects: SubjectStore; supabase: Supabase | null };

export function adminRouter({ db, env, files, reader, subjects, supabase }: Deps): Router {
  const router = Router();

  // A crash in the middle of a download would leave a full copy of the database behind.
  for (const f of readdirSync(env.DATA_DIR)) if (/^backup-[0-9a-f]{16}\.db/.test(f)) rmSync(join(env.DATA_DIR, f), { force: true });

  const tries = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: ADMIN_TRIES,
    standardHeaders: false,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode !== 401,
    handler: (_req, res) => {
      res.status(429).json({ error: "too many requests, slow down" });
    },
  });
  const adminOnly: RequestHandler = (req, res, next) => {
    const given = req.get("x-admin-token") ?? "";
    // Hashed first, so both sides have the same length and the length leaks nothing.
    if (!env.ADMIN_TOKEN || !timingSafeEqual(digest(given), digest(env.ADMIN_TOKEN))) {
      res.status(401).json({ error: "no access" });
      return;
    }
    res.set("Cache-Control", "no-store");
    next();
  };
  router.use("/admin", tries, adminOnly);

  const textOf = (id: string) =>
    [...subjects.files.values()].flatMap((s) => [...s.questions, ...s.aiPool]).find((q) => q.id === id)?.text;

  router.get("/admin/queue", (_req, res) => {
    const body: AdminQueueResponse = {
      papers: reviewQueue(db).map((row) => ({
        id: row.id,
        subject: row.subject,
        year: row.year,
        mime: row.mime,
        createdAt: row.createdAt,
        heading: storedHeading(row),
      })),
      reports: openReports(db).map(({ alias, targetId, ...r }) => ({
        ...r,
        target: r.targetType === "alias" ? (alias ?? "(no alias anymore)") : `${targetId}: ${textOf(targetId) ?? "(no longer in the data)"}`,
      })),
      ai: reader.usage(),
    };
    res.json(body);
  });

  // The paper itself. Always a download: it is somebody else's file, so the browser
  // must not run or show it on our own origin.
  router.get("/admin/uploads/:id/file", (req, res) => {
    const params = Params.safeParse(req.params);
    const row = params.success ? getUpload(db, params.data.id) : undefined;
    if (!row?.file || row.purpose !== "contribution") {
      res.status(404).json({ error: "not found" });
      return;
    }
    res
      .set("Content-Disposition", `attachment; filename="${row.subject}-${row.year}.${EXTENSION[row.mime] ?? "bin"}"`)
      .type("application/octet-stream")
      .send(files.read(row.file));
  });

  router.post("/admin/uploads/:id", (req, res) => {
    const params = Params.safeParse(req.params);
    const body = DecisionBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const row = getUpload(db, params.data.id);
    if (!row || !decideUpload(db, row.id, body.data.decision, Date.now())) {
      res.status(404).json({ error: "not found" });
      return;
    }
    // An approved paper stays until it is in the subject's data; a rejected one goes now.
    if (body.data.decision === "reject") {
      files.remove(row.file);
      markFileGone(db, row.id);
    }
    res.status(204).end();
  });

  router.post("/admin/reports/:id", (req, res) => {
    const params = Params.safeParse(req.params);
    const body = ReportBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!closeReport(db, params.data.id, body.data.decision === "reset-alias")) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.status(204).end();
  });

  // Apart from the queue above, so that one still opens when Supabase is down.
  router.get("/admin/colleges", async (_req, res) => {
    const body: AdminCollegesResponse = { on: supabase !== null, colleges: supabase ? await collegeQueue(supabase) : [] };
    res.json(body);
  });

  router.post("/admin/colleges/:id", async (req, res) => {
    const params = CollegeParams.safeParse(req.params);
    const body = CollegeBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!supabase || !(await decideCollege(supabase, params.data.id, body.data.sameAs))) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.status(204).end();
  });

  // Shared papers somebody reported, with the reasons and never with who sent or reported them.
  router.get("/admin/papers", async (_req, res) => {
    const body: AdminPapersResponse = supabase
      ? { on: true, ...(await reportedPapers(supabase)) }
      : { on: false, bytes: 0, maxBytes: PAGES_MAX_BYTES, papers: [] };
    res.json(body);
  });

  router.get("/admin/papers/:id/pages/:page", async (req, res) => {
    const params = PageParams.safeParse(req.params);
    const image = supabase && params.success ? await reportedPage(supabase, params.data.id, params.data.page) : null;
    if (!image) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.type("image/jpeg").send(image);
  });

  router.post("/admin/papers/:id", async (req, res) => {
    const params = Params.safeParse(req.params);
    const body = PaperBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!supabase || !(await decidePaper(supabase, params.data.id, body.data.decision === "keep"))) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.status(204).end();
  });

  // Totals only: there is nothing about a single visitor to ask for.
  router.get("/admin/numbers", (req, res) => {
    const query = NumbersQuery.safeParse(req.query);
    if (!query.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    res.json(readNumbers(db, query.data.days, Date.now()));
  });

  // One thing from the fixed list, day by day.
  router.get("/admin/numbers/trend", (req, res) => {
    const query = TrendQuery.safeParse(req.query);
    if (!query.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    res.json(readTrend(db, query.data.what, query.data.days, Date.now()));
  });

  router.get("/admin/backup", async (_req, res) => {
    const copy = join(env.DATA_DIR, `backup-${randomBytes(8).toString("hex")}.db`);
    const done = () => rmSync(copy, { force: true });
    try {
      await backupDb(db, copy);
    } catch (err) {
      done();
      throw err;
    }
    res.download(copy, `dejaq-${istDay()}.db`, { dotfiles: "allow", cacheControl: false }, (err) => {
      done();
      if (err) console.error("[admin] backup not sent:", err.name);
    });
  });

  // The page pictures and other uploaded files, for scripts/backup.mjs. Listed, then fetched one at a
  // time, so the server never holds more than one in memory (256 MB on Embarko).
  router.get("/admin/backup/files", (_req, res) => {
    res.json({ files: files.list() });
  });

  router.get("/admin/backup/files/:id", (req, res) => {
    const params = Params.safeParse(req.params);
    const path = params.success ? files.pathOf(params.data.id) : null;
    if (!path) {
      res.status(params.success ? 404 : 400).json({ error: params.success ? "not found" : "bad request" });
      return;
    }
    res.type("application/octet-stream").sendFile(path, { dotfiles: "allow", cacheControl: false }, (err) => {
      if (err && !res.headersSent) res.status(404).json({ error: "not found" });
    });
  });

  return router;
}
