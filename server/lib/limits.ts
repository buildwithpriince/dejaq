import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

/** A limit per device. Use it after requireSession. */
export const perDevice = (limit: number, windowMs: number): RequestHandler =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: false,
    legacyHeaders: false,
    keyGenerator: (req) => req.device!.id,
    handler: (_req, res) => {
      res.status(429).json({ error: "too many requests, slow down" });
    },
  });
