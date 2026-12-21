import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** At most `max` requests at the same time, for the ones that hold a file in memory. */
export function aFewAtOnce(max: number): RequestHandler {
  let open = 0;
  return (_req, res, next) => {
    if (open >= max) {
      res.status(503).json({ error: "busy" });
      return;
    }
    open++;
    res.once("close", () => open--);
    next();
  };
}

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
