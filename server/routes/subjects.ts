// Read-only subject data. Open subjects need no session (no login wall, SPEC §10).
// Locked subjects are 403 until the device declassifies them.

import { Router } from "express";
import { z } from "zod";
import { CATALOG, SUBJECT_CODE } from "../../shared/catalog.js";
import type { SubjectsResponse } from "../../shared/types.js";
import { canOpen } from "../lib/access.js";
import { auraTotal, startedSubjects } from "../lib/db/events.js";
import type { DB } from "../lib/db/index.js";
import { countInviteIfEarned, markRadarOpened } from "../lib/db/invites.js";
import { listUnlocks } from "../lib/db/unlocks.js";
import type { NetworkHash } from "../lib/network.js";
import type { SubjectStore } from "../lib/subjects.js";

const Params = z.strictObject({ code: z.string().regex(SUBJECT_CODE) });

export function subjectsRouter(db: DB, store: SubjectStore, networkHash: NetworkHash, accounts: boolean): Router {
  const router = Router();

  router.get("/subjects", (req, res) => {
    const body: SubjectsResponse = {
      subjects: store.summaries(
        new Set(req.device ? listUnlocks(db, req.device.id) : []),
        new Set(req.device ? startedSubjects(db, req.device.id) : []),
      ),
      alias: req.device?.alias ?? null,
      aura: req.device ? auraTotal(db, req.device.id) : 0,
      accounts,
      signedIn: accounts && !!req.device?.accountId,
    };
    res.set("Cache-Control", "private, no-cache").json(body);
  });

  router.get("/subjects/:code", (req, res) => {
    const parsed = Params.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const { code } = parsed.data;
    const entry = CATALOG.find((c) => c.code === code);
    if (!entry) {
      res.status(404).json({ error: "not found" });
      return;
    }
    if (!canOpen(db, req.device, entry)) {
      res.status(403).json({ error: "classified" });
      return;
    }
    const json = store.json.get(code);
    if (!json) {
      res.status(404).json({ error: "not ready yet" });
      return;
    }
    if (req.device) {
      const now = Date.now();
      markRadarOpened(db, req.device.id, now);
      countInviteIfEarned(db, req.device.id, networkHash(req.ip), now);
    }
    // no-cache + ETag lets the browser revalidate cheaply. Private: no shared cache may
    // hand a locked subject to someone else.
    res.set("Cache-Control", "private, no-cache").type("application/json").send(json);
  });

  return router;
}
