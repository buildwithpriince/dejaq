// Subjects students add, and the papers in them (docs/PLAN-ACCOUNTS.md, part 2). Everything
// here needs a login and answers only for that student: a subject or paper that isn't theirs to
// see looks exactly like one that doesn't exist. Who may see what is decided in one place,
// supabase/migrations/002_subjects.sql.

import { createHash, randomBytes } from "node:crypto";
import { Router, type Request, type RequestHandler, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { z } from "zod";
import {
  asSyllabus, OWN_CODE, PAGE_MAX_BYTES, PAPER_REASONS, PAPERS_PER_SUBJECT, SUBJECT_NAME_MAX, SYLLABUS_MAX, TOPIC_MAX, TopicsSchema,
} from "../../shared/own.js";
import { SESSIONS } from "../../shared/subject.js";
import { istDay } from "../../shared/time.js";
import type { AddSubjectResponse, OwnSubjectResponse, SuggestTopicsResponse, UploadRefusal } from "../../shared/types.js";
import { UPLOAD_FIRST_YEAR, UPLOAD_ID, UPLOAD_MAX_BYTES, UPLOAD_MAX_PAGES } from "../../shared/upload.js";
import { AiError } from "../lib/ai.js";
import type { DB } from "../lib/db/index.js";
import {
  addSubject, confirmPaper, deletePaper, joinSubject, leaveSubject, listOwnSubjects, openSubject, paperPage, pickPaperTopic, reportPaper,
  saveTopics, unsharePaper,
} from "../lib/db/own.js";
import type { Supabase } from "../lib/db/supabase.js";
import { createUpload, forgetSubject, getOwnUpload, listJobs } from "../lib/db/uploads.js";
import { checkFile } from "../lib/fileCheck.js";
import { DAY, HOUR, MINUTE, perDevice } from "../lib/limits.js";
import type { OwnSubjects } from "../lib/ownSubjects.js";
import { cleanJpeg, packPages } from "../lib/pages.js";
import { plainText } from "../lib/plainText.js";
import { suggestTopics } from "../lib/readPaper.js";
import type { UploadFiles } from "../lib/uploadFiles.js";
import type { UploadReader } from "../lib/uploadReader.js";
import { UPLOADS_PER_HOUR_PER_IP, view } from "./uploads.js";

/** Papers and syllabuses each, per student. Every one asks the AI. */
export const AI_PER_HOUR = 10;
const JOBS_MAX = 5; // papers of one student that are being read at the same time

const code = z.string().regex(OWN_CODE);
const Code = z.strictObject({ code });
const PaperId = z.strictObject({ id: z.string().regex(UPLOAD_ID) });
const PageParams = PaperId.extend({ page: z.string().regex(/^(?:[1-9]|1[0-2])$/).transform(Number) });
const NoBody = z.strictObject({}).optional();
const NewSubject = z.strictObject({ name: plainText(2, SUBJECT_NAME_MAX), topics: TopicsSchema });
const TopicsBody = z.strictObject({ topics: TopicsSchema });
const SyllabusBody = z.strictObject({ text: z.string().trim().min(20).max(SYLLABUS_MAX).optional() });
const NewPaper = z.strictObject({
  year: z.string().regex(/^\d{4}$/).transform(Number),
  session: z.enum(SESSIONS),
  shared: z.enum(["yes", "no"]).transform((s) => s === "yes"),
});
const PickBody = z.strictObject({ questionId: z.string().regex(/^my[a-z2-7]{10}-\d{4}-[a-z]{1,10}-q\d{1,3}$/), topic: z.string().min(1).max(TOPIC_MAX) });
const ReportBody = z.strictObject({ reason: z.enum(PAPER_REASONS) });

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";
const newCode = () => `my${[...randomBytes(10)].map((b) => BASE32[b % 32]).join("")}`;

type Deps = {
  db: DB;
  files: UploadFiles;
  reader: UploadReader;
  supabase: Supabase | null;
  own: OwnSubjects;
  /** Shared with /api/upload: how many files we hold in memory at once. */
  receiving: RequestHandler;
};

export function ownRouter({ db, files, reader, supabase, own, receiving }: Deps): Router {
  const router = Router();
  const bad = (res: Response) => void res.status(400).json({ error: "bad request" });
  const gone = (res: Response) => void res.status(404).json({ error: "not found" });
  const refuse = (res: Response, status: number, why: UploadRefusal) => void res.status(status).json({ error: why });

  router.use("/my", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!supabase) return void res.status(503).json({ error: "accounts are off" });
    if (!req.device) return void res.status(401).json({ error: "no session" });
    if (!req.device.accountId) return void res.status(403).json({ error: "log in first" });
    next();
  });
  const sb = supabase!; // the check above runs before every route below
  const account = (req: Request) => req.device!.accountId!;

  const perAddress = rateLimit({
    windowMs: HOUR,
    limit: UPLOADS_PER_HOUR_PER_IP,
    standardHeaders: false,
    legacyHeaders: false,
    handler: (_req, res) => void res.status(429).json({ error: "too many requests, slow down" }),
  });
  /** Files stay in memory until they are checked. */
  const receive = (field: string, files: number, fileSize: number, fields: number, fieldSize: number): RequestHandler => {
    const read = multer({
      storage: multer.memoryStorage(),
      limits: { files, fileSize, fields, parts: files + fields + 1, fieldSize, fieldNameSize: 20, headerPairs: 20 },
    }).array(field, files);
    return (req, res, next) =>
      read(req, res, (err: unknown) => {
        if (!err) return next();
        if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") return refuse(res, 413, "too-big");
        bad(res);
      });
  };

  // ---------------------------------------------------------------- subjects

  router.get("/my/subjects", async (req, res) => {
    res.json(await listOwnSubjects(sb, account(req)));
  });

  router.post("/my/subjects", perDevice(20, HOUR), async (req, res) => {
    const parsed = NewSubject.safeParse(req.body);
    if (!parsed.success) return bad(res);
    const subject = { code: newCode(), name: parsed.data.name, topics: asSyllabus(parsed.data.topics) };
    const answer = await addSubject(sb, account(req), subject);
    if (answer !== "ok") return void res.status(409).json({ error: answer });
    const body: AddSubjectResponse = { code: subject.code };
    res.status(201).json(body);
  });

  router.get("/my/subjects/:code", async (req, res) => {
    const params = Code.safeParse(req.params);
    if (!params.success) return bad(res);
    const subject = await openSubject(sb, account(req), params.data.code);
    if (!subject) return gone(res);
    const body: OwnSubjectResponse = { subject, jobs: listJobs(db, req.device!.id, subject.code).map(view), canRead: reader.canRead() };
    res.json(body);
  });

  router.post("/my/subjects/:code/join", perDevice(30, HOUR), async (req, res) => {
    const params = Code.safeParse(req.params);
    if (!params.success || !NoBody.safeParse(req.body).success) return bad(res);
    const answer = await joinSubject(sb, account(req), params.data.code);
    if (answer === "gone") return gone(res);
    if (answer === "full") return void res.status(409).json({ error: "full" });
    res.status(204).end();
  });

  router.put("/my/subjects/:code/topics", perDevice(60, HOUR), async (req, res) => {
    const params = Code.safeParse(req.params);
    const parsed = TopicsBody.safeParse(req.body);
    if (!params.success || !parsed.success) return bad(res);
    if (!(await saveTopics(sb, account(req), params.data.code, asSyllabus(parsed.data.topics)))) return gone(res);
    res.status(204).end();
  });

  router.delete("/my/subjects/:code", async (req, res) => {
    const params = Code.safeParse(req.params);
    if (!params.success || !NoBody.safeParse(req.body).success) return bad(res);
    const { code } = params.data;
    if (!(await leaveSubject(sb, account(req), code))) return gone(res);
    own.forget(account(req), code);
    forgetSubject(db, req.device!.id, code);
    res.status(204).end();
  });

  // A list of topics from a pasted or uploaded syllabus. Only a suggestion: nothing is stored, the
  // student changes it and sends it back as their own.
  router.post("/my/syllabus", perAddress, perDevice(AI_PER_HOUR, HOUR), receiving, receive("file", 1, UPLOAD_MAX_BYTES, 1, SYLLABUS_MAX * 4), async (req, res) => {
    const parsed = SyllabusBody.safeParse(req.body ?? {});
    const file = (req.files as Express.Multer.File[] | undefined)?.[0]?.buffer;
    if (!parsed.success || (file === undefined) === (parsed.data.text === undefined)) return bad(res);
    if (!reader.ai || !reader.canRead()) return refuse(res, 503, "busy");
    const checked = file && (await checkFile(file));
    if (checked && !checked.ok) return refuse(res, checked.reason === "wrong-type" ? 415 : 422, checked.reason);
    try {
      const topics = await suggestTopics(reader.ai, file && checked ? { file: { mime: checked.mime, data: file } } : { text: parsed.data.text! });
      const body: SuggestTopicsResponse = { topics };
      res.json(body);
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      console.warn(`[syllabus] AI ${err.kind}: ${err.message}`);
      refuse(res, 503, "busy");
    }
  });

  // ---------------------------------------------------------------- papers

  router.post(
    "/my/subjects/:code/papers",
    perAddress,
    perDevice(AI_PER_HOUR, HOUR),
    receiving,
    receive("pages", UPLOAD_MAX_PAGES, PAGE_MAX_BYTES, 3, 100),
    async (req, res) => {
      const params = Code.safeParse(req.params);
      const parsed = NewPaper.safeParse(req.body);
      const sent = (req.files as Express.Multer.File[] | undefined) ?? [];
      const now = Date.now();
      if (!params.success || !parsed.success || sent.length === 0) return bad(res);
      const { year, session, shared } = parsed.data;
      if (year < UPLOAD_FIRST_YEAR || year > Number(istDay(now).slice(0, 4))) return bad(res);
      if (sent.reduce((sum, f) => sum + f.size, 0) > UPLOAD_MAX_BYTES) return refuse(res, 413, "too-big");
      const pages = sent.flatMap((f) => cleanJpeg(f.buffer) ?? []);
      if (pages.length < sent.length) return refuse(res, 415, "wrong-type");
      if (!reader.canRead()) return refuse(res, 503, "busy");

      const { code: subject } = params.data;
      const deviceId = req.device!.id;
      const accountId = account(req);
      const current = await openSubject(sb, accountId, subject);
      if (!current) return gone(res);
      const mine = current.papers.filter((p) => p.mine);
      if (mine.some((p) => p.content.paper.paperId === `${subject}-${year}-${session}`)) return refuse(res, 409, "already-have");
      const jobs = listJobs(db, deviceId, subject).filter((j) => j.status === "processing").length;
      if (jobs >= JOBS_MAX || mine.length + jobs >= PAPERS_PER_SUBJECT) return refuse(res, 429, "too-many-waiting");

      const data = packPages(pages);
      if (!files.hasRoomFor(data.length, false)) return refuse(res, 503, "busy");
      const id = randomBytes(16).toString("hex");
      const hash = createHash("sha256").update(data).digest("hex");
      const file = files.save(data);
      const mime = "image/jpeg";
      try {
        createUpload(db, { id, deviceId, subject, year, purpose: "personal", file, hash, mime, createdAt: now, session, shared });
      } catch (err) {
        files.remove(file);
        throw err;
      }
      reader.add({ id, subject, year, purpose: "personal", file, mime, own: { accountId, session, shared, hash } });
      res.status(202).json(view(getOwnUpload(db, deviceId, id)!));
    },
  );

  /** A change to the paper in the address. `act` is false when it isn't one this student may do that to. */
  const onPaper = (act: (req: Request, id: string) => Promise<boolean>): RequestHandler => async (req, res) => {
    const params = PaperId.safeParse(req.params);
    if (!params.success || !NoBody.safeParse(req.body).success) return bad(res);
    if (!(await act(req, params.data.id))) return gone(res);
    res.status(204).end();
  };
  router.delete("/my/papers/:id", onPaper((req, id) => deletePaper(sb, account(req), id)));
  router.post("/my/papers/:id/private", onPaper((req, id) => unsharePaper(sb, account(req), id)));
  router.post("/my/papers/:id/confirm", perDevice(60, HOUR), onPaper((req, id) => confirmPaper(sb, account(req), id)));

  router.post("/my/papers/:id/report", perDevice(20, DAY), async (req, res) => {
    const params = PaperId.safeParse(req.params);
    const parsed = ReportBody.safeParse(req.body);
    if (!params.success || !parsed.success) return bad(res);
    if (!(await reportPaper(sb, account(req), params.data.id, parsed.data.reason))) return gone(res);
    res.status(204).end();
  });

  router.put("/my/papers/:id/topic", async (req, res) => {
    const params = PaperId.safeParse(req.params);
    const parsed = PickBody.safeParse(req.body);
    if (!params.success || !parsed.success) return bad(res);
    if (!(await pickPaperTopic(sb, account(req), params.data.id, parsed.data.questionId, parsed.data.topic))) return gone(res);
    res.status(204).end();
  });

  // The only way to a picture: asked for one by one, with the login checked each time. Always a
  // JPEG (pages.ts), so the browser can't take it for anything else.
  router.get("/my/papers/:id/pages/:page", perDevice(120, 5 * MINUTE), async (req, res) => {
    const params = PageParams.safeParse(req.params);
    if (!params.success) return bad(res);
    const image = await paperPage(sb, account(req), params.data.id, params.data.page);
    if (!image) return gone(res);
    res.set("Content-Disposition", "inline").type("image/jpeg").send(image);
  });

  return router;
}
