// The review queue for contributed papers, and the database backup. Opened by the
// ADMIN_TOKEN env var in an x-admin-token header; there is no admin account or cookie,
// so another website can't make an admin's browser do anything here.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { istDay } from "../../shared/time.js";
import type { AdminQueueResponse } from "../../shared/types.js";
import { UPLOAD_ID } from "../../shared/upload.js";
import { backupDb, type DB } from "../lib/db/index.js";
import { decideUpload, getUpload, markFileGone, reviewQueue } from "../lib/db/uploads.js";
import type { Env } from "../lib/env.js";
import type { UploadFiles } from "../lib/uploadFiles.js";
import { storedHeading, type UploadReader } from "../lib/uploadReader.js";

/** Wrong tokens per IP per 15 minutes. */
export const ADMIN_TRIES = 10;

const Params = z.strictObject({ id: z.string().regex(UPLOAD_ID) });
const DecisionBody = z.strictObject({ decision: z.enum(["approve", "reject"]) });
const EXTENSION: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

const digest = (s: string) => createHash("sha256").update(s).digest();

export function adminRouter({ db, env, files, reader }: { db: DB; env: Env; files: UploadFiles; reader: UploadReader }): Router {
  const router = Router();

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

  return router;
}
