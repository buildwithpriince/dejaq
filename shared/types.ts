// API response shapes shared by client and server.

import type { PracticeState } from "./practice.js";

export type HealthResponse = {
  ok: boolean;
  db: "ok" | "down";
};

/** One row of GET /api/subjects. Counts only for subjects that are ready. */
export type SubjectSummary = {
  code: string;
  name: string;
  shortName: string;
  status: "open" | "soon" | "locked";
  papers?: number;
  years?: number[];
  questions?: number;
  /** "Clock it" topic: the main character of the radar. */
  clockIt?: string;
  /** Years the most-repeated question was asked in (e.g. 3 for "3× repeats"). */
  topRepeatCount?: number;
};

export type SubjectsResponse = { subjects: SubjectSummary[] };

/** POST /api/session. created = this browser had no device session yet. */
export type SessionResponse = { created: boolean };

/** GET /api/practice/:code and POST /api/practice/rate. */
export type PracticeResponse = { states: PracticeState[] };
export type PracticeRateResponse = { state: PracticeState };
