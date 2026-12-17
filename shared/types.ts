// API response shapes shared by client and server.

import type { PracticeState } from "./practice.js";
import type { UploadedPaper, UploadProblem, UploadPurpose, UploadStatus } from "./upload.js";

export type HealthResponse = {
  ok: boolean;
  db: "ok" | "down";
};

/**
 * One row of GET /api/subjects, as this device sees it. Counts only for subjects that
 * are ready; a locked subject gives away its paper count and nothing else.
 */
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

/** alias = this device's, or null when it has none (or no session yet). */
export type SubjectsResponse = { subjects: SubjectSummary[]; alias: string | null };

/** POST /api/session. created = this browser had no device session yet. */
export type SessionResponse = { created: boolean };

/** GET /api/practice/:code and POST /api/practice/rate. */
export type PracticeResponse = { states: PracticeState[] };
export type PracticeRateResponse = { state: PracticeState };

/** GET /api/me: everything this device sees about itself. */
export type MeResponse = {
  alias: string | null;
  usesRealName: boolean;
  /** Code for this device's own /i/<code> link. */
  inviteCode: string;
  /** Friends who opened the link: counted = did enough to count, pending = not yet. */
  invites: { counted: number; pending: number };
  /** Older papers this device contributed. An approved one is an unlock and the LEGEND stamp. */
  contributions: { pending: number; approved: number };
  /** Unlocks earned (2 friends, or an approved paper) and not used yet. */
  unlocksAvailable: number;
  /** Locked subjects this device has declassified. */
  unlocked: string[];
  /** Set when this device came through a friend's link: what it still has to do. */
  invited: { alias: boolean; radar: boolean; rated: number; counted: boolean } | null;
};

/** PUT /api/me/alias. 409 { error: "taken" } when another device has it. */
export type AliasRequest = { alias: string; usesRealName: boolean };
export type AliasResponse = { alias: string; usesRealName: boolean };

/**
 * POST /api/invites/claim, sent when /i/<code> opens.
 * welcome = this device is new and joined through this link, known = it already
 * used déjà q, own = it's this device's own link.
 */
export type ClaimResponse = { status: "welcome" | "known" | "own" };

/** POST /api/unlocks. */
export type UnlockResponse = { unlocked: string[]; unlocksAvailable: number };

/** POST /api/upload, GET /api/uploads/:id and PUT /api/uploads/:id/topic. Only ever sent to the owner. */
export type UploadView = {
  id: string;
  subject: string;
  /** The year the student chose. */
  year: number;
  purpose: UploadPurpose;
  status: UploadStatus;
  createdAt: number;
  /** Set when status is "failed". */
  problem: UploadProblem | null;
  /** Set when status is "ready": the questions and their topics, for the personal radar. */
  result: UploadedPaper | null;
  /** The year the AI saw on the paper, when there was one. */
  printedYear: number | null;
};

/** GET /api/uploads. canRead = personal papers can be read right now. */
export type UploadsResponse = { uploads: UploadView[]; canRead: boolean };

/** Why POST /api/upload said no, as { error }. The client has the words for each. */
export type UploadRefusal =
  | "too-big"
  | "wrong-type"
  | "too-many-pages"
  | "locked"
  | "unreadable"
  | "already-have"
  | "too-new"
  | "too-many-waiting"
  | "busy"
  | "not-ready";

/** GET /api/admin/queue. */
export type AdminQueueResponse = {
  papers: {
    id: string;
    subject: string;
    year: number;
    mime: string;
    createdAt: number;
    /** What the AI read in the heading, null when it couldn't. A hint for the reviewer, nothing more. */
    heading: { isQuestionPaper: boolean; subject: string; year: number } | null;
  }[];
  ai: { on: boolean; callsToday: number; dailyCap: number };
};
