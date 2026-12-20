// Only our own pages may change something. SameSite=Lax is not enough on this host: every
// app on *.embarko.app counts as the same site, so a page on another one could send a form
// here together with a student's cookie.

import type { RequestHandler } from "express";

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Browsers say where a request comes from in Sec-Fetch-Site, and a page can't change it.
 * Tools like curl don't send it, and carry nobody's cookie. Neither do browsers from before
 * 2023: there the JSON bodies still hold (they need a CORS permission we never give).
 */
export const sameOriginOnly: RequestHandler = (req, res, next) => {
  const from = req.get("sec-fetch-site");
  if (READS.has(req.method) || from === undefined || from === "same-origin") return next();
  res.status(403).json({ error: "not allowed" });
};
