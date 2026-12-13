// API response shapes shared by client and server.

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
