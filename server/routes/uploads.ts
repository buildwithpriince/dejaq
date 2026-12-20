// Upload your own paper for a personal radar, or contribute an old one for an unlock
// (SPEC §5 "Contribute path", §6 "Upload"). Every row is visible to its owner only:
// somebody else's id looks exactly like one that doesn't exist.

import { createHash, randomBytes } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { z } from "zod";
import { CATALOG, SUBJECT_CODE } from "../../shared/catalog.js";
import { istDay } from "../../shared/time.js";
import type { UploadRefusal, UploadsResponse, UploadView } from "../../shared/types.js";
import { CONTRIBUTION_LAST_YEAR, PURPOSES, UPLOAD_FIRST_YEAR, UPLOAD_ID, UPLOAD_MAX_BYTES } from "../../shared/upload.js";
import { canOpen } from "../lib/access.js";
import type { DB } from "../lib/db/index.js";
import {
  alreadyContributed,
  contributionTotals,
  createUpload,
  deleteUpload,
  getOwnUpload,
  listOwnUploads,
  saveExtracted,
  type UploadRow,
} from "../lib/db/uploads.js";
import { checkFile } from "../lib/fileCheck.js";
import { requireSession } from "../lib/session.js";
import type { SubjectStore } from "../lib/subjects.js";
import type { UploadFiles } from "../lib/uploadFiles.js";
import { storedPaper, type StoredPaper, type UploadReader } from "../lib/uploadReader.js";

export const UPLOADS_PER_HOUR = 5; // per device
/** Devices are free to make, so the network has a limit too. A hostel can share one address. */
export const UPLOADS_PER_HOUR_PER_IP = 40;
const WAITING_MAX = 3; // contributed papers per device that nobody has looked at yet
const LISTED_MAX = 20;
const IN_FLIGHT_MAX = 4; // files being received at once, each up to 10 MB of memory

const Body = z.strictObject({
  subject: z.string().regex(SUBJECT_CODE),
  year: z.string().regex(/^\d{4}$/).transform(Number),
  purpose: z.enum(PURPOSES),
});
const Params = z.strictObject({ id: z.string().regex(UPLOAD_ID) });
const TopicBody = z.strictObject({ questionId: z.string().min(1).max(80), topic: z.string().min(1).max(200) });

const STATUS: Record<UploadRefusal, number> = {
  "too-big": 413,
  "wrong-type": 415,
  "too-many-pages": 422,
  locked: 422,
  unreadable: 422,
  "too-new": 422,
  "already-have": 409,
  "not-ready": 409,
  "too-many-waiting": 429,
  busy: 503,
};

type Deps = { db: DB; files: UploadFiles; subjects: SubjectStore; reader: UploadReader };

export function uploadsRouter({ db, files, subjects, reader }: Deps): Router {
  const router = Router();

  const hourly = (limit: number, keyByDevice: boolean) =>
    rateLimit({
      windowMs: 60 * 60 * 1000,
      limit,
      standardHeaders: false,
      legacyHeaders: false,
      ...(keyByDevice ? { keyGenerator: (req) => req.device!.id } : {}),
      handler: (_req, res) => {
        res.status(429).json({ error: "too many requests, slow down" });
      },
    });

  let inFlight = 0;
  const oneOfAFew: RequestHandler = (_req, res, next) => {
    if (inFlight >= IN_FLIGHT_MAX) {
      res.status(503).json({ error: "busy" satisfies UploadRefusal });
      return;
    }
    inFlight++;
    res.once("close", () => inFlight--);
    next();
  };

  const receive = multer({
    storage: multer.memoryStorage(), // nothing touches the disk before it is checked
    limits: { fileSize: UPLOAD_MAX_BYTES, files: 1, fields: 3, parts: 4, fieldSize: 100, fieldNameSize: 20, headerPairs: 20 },
  }).single("file");
  const receiveFile: RequestHandler = (req, res, next) => {
    receive(req, res, (err: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        res.status(413).json({ error: "too-big" satisfies UploadRefusal });
        return;
      }
      res.status(400).json({ error: "bad request" });
    });
  };

  router.post("/upload", requireSession, hourly(UPLOADS_PER_HOUR_PER_IP, false), hourly(UPLOADS_PER_HOUR, true), oneOfAFew, receiveFile, async (req, res) => {
    const refuse = (why: UploadRefusal) => res.status(STATUS[why]).json({ error: why });

    const parsed = Body.safeParse(req.body);
    const entry = parsed.success ? CATALOG.find((c) => c.code === parsed.data.subject) : undefined;
    const now = Date.now();
    if (!parsed.success || !entry || !req.file || parsed.data.year < UPLOAD_FIRST_YEAR || parsed.data.year > Number(istDay(now).slice(0, 4))) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const { subject, year, purpose } = parsed.data;
    const deviceId = req.device!.id;
    const data = req.file.buffer;

    const tooManyWaiting = () => contributionTotals(db, deviceId).pending >= WAITING_MAX;
    if (purpose === "contribution") {
      if (year > CONTRIBUTION_LAST_YEAR) return void refuse("too-new");
      if (tooManyWaiting()) return void refuse("too-many-waiting");
    } else {
      if (!canOpen(db, req.device, entry)) {
        res.status(403).json({ error: "classified" });
        return;
      }
      if (!subjects.files.has(subject)) return void refuse("not-ready"); // no topic list to match against yet
      if (!reader.canRead()) return void refuse("busy");
    }

    const checked = await checkFile(data);
    if (!checked.ok) return void refuse(checked.reason);
    const hash = createHash("sha256").update(data).digest("hex");
    if (purpose === "contribution") {
      if (alreadyContributed(db, hash)) return void refuse("already-have");
      // Again: another one sent at the same moment may have been saved while this was checked.
      if (tooManyWaiting()) return void refuse("too-many-waiting");
    }
    if (!files.hasRoomFor(data.length, purpose === "contribution")) return void refuse("busy");

    const id = randomBytes(16).toString("hex");
    const file = files.save(data);
    const { mime } = checked;
    try {
      createUpload(db, { id, deviceId, subject, year, purpose, file, hash, mime, createdAt: now });
    } catch (err) {
      files.remove(file);
      throw err;
    }
    reader.add({ id, subject, year, purpose, file, mime });
    res.status(202).set("Cache-Control", "no-store").json(view(getOwnUpload(db, deviceId, id)!));
  });

  router.get("/uploads", requireSession, (req, res) => {
    const body: UploadsResponse = {
      uploads: listOwnUploads(db, req.device!.id, LISTED_MAX).map(view),
      canRead: reader.canRead(),
    };
    res.set("Cache-Control", "no-store").json(body);
  });

  /** The upload in the URL, if it is this device's own. Answers 400 or 404 itself otherwise. */
  const own = (req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1]): UploadRow | null => {
    const params = Params.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "bad request" });
      return null;
    }
    const row = getOwnUpload(db, req.device!.id, params.data.id);
    if (!row) res.status(404).json({ error: "not found" });
    return row ?? null;
  };

  router.get("/uploads/:id", requireSession, (req, res) => {
    const row = own(req, res);
    if (row) res.set("Cache-Control", "no-store").json(view(row));
  });

  // "not sure: X or Y?" The student's choice always wins, and can be changed again.
  router.put("/uploads/:id/topic", requireSession, (req, res) => {
    const row = own(req, res);
    if (!row) return;
    const parsed = TopicBody.safeParse(req.body);
    const stored = storedPaper(row);
    const topics = subjects.files.get(row.subject)?.syllabusTopics ?? [];
    if (!parsed.success || !topics.some((t) => t.topic === parsed.data.topic)) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const { questionId, topic } = parsed.data;
    if (!stored || !Object.hasOwn(stored.result.matches, questionId)) {
      res.status(404).json({ error: "not found" });
      return;
    }
    stored.result.matches[questionId]!.picked = topic;
    const extracted = JSON.stringify(stored satisfies StoredPaper);
    saveExtracted(db, row.id, extracted);
    res.set("Cache-Control", "no-store").json(view({ ...row, extracted }));
  });

  router.delete("/uploads/:id", requireSession, (req, res) => {
    const row = own(req, res);
    if (!row) return;
    // An approved paper already paid out its unlock. It goes with "delete my data".
    if (row.status === "approved") {
      res.status(409).json({ error: "approved" });
      return;
    }
    deleteUpload(db, row.id);
    files.remove(row.file);
    res.set("Cache-Control", "no-store").status(204).end();
  });

  return router;
}

function view(row: UploadRow): UploadView {
  const stored = storedPaper(row);
  return {
    id: row.id,
    subject: row.subject,
    year: row.year,
    purpose: row.purpose,
    status: row.status,
    createdAt: row.createdAt,
    problem: row.problem,
    result: stored?.result ?? null,
    printedYear: stored?.year ?? null,
  };
}
