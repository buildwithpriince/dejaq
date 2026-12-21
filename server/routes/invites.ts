// Invite links and what they unlock (SPEC §5).

import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { CATALOG, SUBJECT_CODE } from "../../shared/catalog.js";
import { INVITE_CODE } from "../../shared/invites.js";
import type { ClaimResponse, UnlockResponse } from "../../shared/types.js";
import type { DB } from "../lib/db/index.js";
import { findInviter, wasInvitedBy } from "../lib/db/invites.js";
import { setMySubject } from "../lib/db/mySubjects.js";
import { listUnlocks, spendUnlock, unlocksAvailable } from "../lib/db/unlocks.js";
import type { Env } from "../lib/env.js";
import { keepOldSession, requireSession, startSession } from "../lib/session.js";
import type { SubjectStore } from "../lib/subjects.js";

const ClaimBody = z.strictObject({ code: z.string().regex(INVITE_CODE) });
const UnlockBody = z.strictObject({ subject: z.string().regex(SUBJECT_CODE) });

export function invitesRouter(db: DB, env: Env, store: SubjectStore, newDeviceLimit: RequestHandler): Router {
  const router = Router();

  // No session needed: opening an invite link is how a new device gets one. The server
  // creates the device here, tied to the inviter, so "new" means "had no session when
  // the link was opened" and the browser is never asked to say so itself.
  router.post("/invites/claim", keepOldSession(db, env), newDeviceLimit, (req, res) => {
    const parsed = ClaimBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const inviter = findInviter(db, parsed.data.code);
    if (!inviter) {
      res.status(404).json({ error: "not found" });
      return;
    }
    let status: ClaimResponse["status"];
    if (!req.device) {
      startSession(db, env, res, inviter);
      status = "welcome";
    } else if (req.device.id === inviter) status = "own";
    else status = wasInvitedBy(db, req.device.id, inviter) ? "welcome" : "known";
    const body: ClaimResponse = { status };
    res.set("Cache-Control", "no-store").json(body);
  });

  router.post("/unlocks", requireSession, (req, res) => {
    const parsed = UnlockBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const { subject } = parsed.data;
    const entry = CATALOG.find((c) => c.code === subject);
    if (entry?.access !== "locked") {
      res.status(404).json({ error: "not found" });
      return;
    }
    // Don't let anyone spend an unlock on an empty folder.
    if (!store.json.has(subject)) {
      res.status(409).json({ error: "not ready yet" });
      return;
    }
    const { id } = req.device!;
    if (!spendUnlock(db, id, subject, Date.now())) {
      res.status(403).json({ error: "no unlocks" });
      return;
    }
    setMySubject(db, id, subject, true, Date.now()); // you unlocked it to study it
    const body: UnlockResponse = { unlocked: listUnlocks(db, id), unlocksAvailable: unlocksAvailable(db, id) };
    res.set("Cache-Control", "no-store").json(body);
  });

  return router;
}
