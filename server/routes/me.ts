// This device's own profile: alias, invites, unlocks, and deleting all of it.

import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { ALIAS } from "../../shared/alias.js";
import type { AliasResponse, MeResponse } from "../../shared/types.js";
import { aliasIsClean } from "../lib/aliasFilter.js";
import { deleteDevice, getProfile, setAlias } from "../lib/db/devices.js";
import type { DB } from "../lib/db/index.js";
import { countInviteIfEarned, inviteeProgress, inviteTotals } from "../lib/db/invites.js";
import { listUnlocks, unlocksAvailable } from "../lib/db/unlocks.js";
import type { Env } from "../lib/env.js";
import { contributionTotals } from "../lib/db/uploads.js";
import type { NetworkHash } from "../lib/network.js";
import { requireSession, SESSION_COOKIE, sessionCookieOptions } from "../lib/session.js";
import type { UploadFiles } from "../lib/uploadFiles.js";

const AliasBody = z.strictObject({ alias: z.string().regex(ALIAS), usesRealName: z.boolean() });
const NoBody = z.strictObject({}).optional();

/** Alias tries per device per hour. Also slows down anyone checking which names exist. */
export const ALIAS_TRIES_PER_HOUR = 30;

export function meRouter(db: DB, env: Env, networkHash: NetworkHash, files: UploadFiles): Router {
  const router = Router();

  const aliasLimit = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: ALIAS_TRIES_PER_HOUR,
    standardHeaders: false,
    legacyHeaders: false,
    keyGenerator: (req) => req.device!.id,
    handler: (_req, res) => {
      res.status(429).json({ error: "too many requests, slow down" });
    },
  });

  router.get("/me", requireSession, (req, res) => {
    const { id } = req.device!;
    const profile = getProfile(db, id);
    const body: MeResponse = {
      ...profile,
      invites: inviteTotals(db, id),
      contributions: contributionTotals(db, id),
      unlocksAvailable: unlocksAvailable(db, id),
      unlocked: listUnlocks(db, id),
      invited: inviteeProgress(db, id),
    };
    res.set("Cache-Control", "no-store").json(body);
  });

  router.put("/me/alias", requireSession, aliasLimit, (req, res) => {
    const parsed = AliasBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const { alias, usesRealName } = parsed.data;
    if (!aliasIsClean(alias)) {
      res.status(422).json({ error: "not allowed" });
      return;
    }
    const { id } = req.device!;
    if (!setAlias(db, id, alias, usesRealName)) {
      res.status(409).json({ error: "taken" });
      return;
    }
    countInviteIfEarned(db, id, networkHash(req.ip), Date.now());
    const body: AliasResponse = { alias, usesRealName };
    res.set("Cache-Control", "no-store").json(body);
  });

  router.delete("/me", requireSession, (req, res) => {
    if (!NoBody.safeParse(req.body).success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    for (const file of deleteDevice(db, req.device!.id)) files.remove(file);
    // clearCookie only works with the same flags the cookie was set with.
    const { maxAge: _maxAge, ...options } = sessionCookieOptions(env);
    res.clearCookie(SESSION_COOKIE, options).set("Cache-Control", "no-store").status(204).end();
  });

  return router;
}
