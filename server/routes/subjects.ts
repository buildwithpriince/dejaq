// Read-only subject data. Open subjects need no session (no login wall, SPEC §10).
// Locked subjects are 403 until per-device unlocks arrive in Phase 4.

import { Router } from "express";
import { z } from "zod";
import { CATALOG, SUBJECT_CODE } from "../../shared/catalog.js";
import type { SubjectsResponse } from "../../shared/types.js";
import type { SubjectStore } from "../lib/subjects.js";

const Params = z.strictObject({ code: z.string().regex(SUBJECT_CODE) });

export function subjectsRouter(store: SubjectStore): Router {
  const router = Router();

  router.get("/subjects", (_req, res) => {
    const body: SubjectsResponse = { subjects: store.summaries };
    res.set("Cache-Control", "no-cache").json(body);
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
    if (entry.access === "locked") {
      res.status(403).json({ error: "classified" });
      return;
    }
    const json = store.json.get(code);
    if (!json) {
      res.status(404).json({ error: "not ready yet" });
      return;
    }
    // Same bytes for everyone; no-cache + ETag lets the browser revalidate cheaply.
    res.set("Cache-Control", "no-cache").type("application/json").send(json);
  });

  return router;
}
