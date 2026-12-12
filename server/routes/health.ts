import { Router } from "express";
import type { HealthResponse } from "../../shared/types.js";
import { dbIsUp, type DB } from "../lib/db/index.js";

export function healthRouter(db: DB): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    const up = dbIsUp(db);
    const body: HealthResponse = { ok: up, db: up ? "ok" : "down" };
    res.set("Cache-Control", "no-store").status(up ? 200 : 503).json(body);
  });

  return router;
}
