// API response shapes shared by client and server.

import type { StampId } from "./aura.js";
import type { OwnSubject, Topic } from "./own.js";
import type { BoardStatus } from "./focus.js";
import type { PracticeState } from "./practice.js";
import type { ReportReason } from "./squad.js";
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
  /** Questions that were asked in more than one year. */
  repeats?: number;
  /** On this student's list: added with a tap, practised, or a mock paper written. */
  mine?: boolean;
};

/** alias and aura = this device's: null when it has no alias (or no session yet). accounts = students can log in, signedIn = this one is. */
export type SubjectsResponse = { subjects: SubjectSummary[]; alias: string | null; aura: number; accounts: boolean; signedIn: boolean };

/** Comes back with everything that can earn aura: what it brought and where that leaves you. */
export type AuraGain = { gained: number; total: number; stamps: StampId[] };

/** POST /api/session. created = this browser had no device session yet. */
export type SessionResponse = { created: boolean };

/** GET /api/practice/:code and POST /api/practice/rate. */
export type PracticeResponse = { states: PracticeState[] };
export type PracticeRateResponse = { state: PracticeState; aura: AuraGain };

/** GET /api/me: everything this device sees about itself. */
export type MeResponse = {
  /** Logged in with Google, so this opens on other devices too. */
  signedIn: boolean;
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
  /** Lifetime aura, and what was gained since Monday (IST). */
  aura: { total: number; week: number };
  /** Days in a row with enough focus time, 0 when it broke. */
  streak: number;
  passport: { number: string; issuedAt: number };
  stamps: { stamp: StampId; earnedAt: number }[];
  /** How far the stamps that can be counted are. */
  progress: Partial<Record<StampId, { done: number; of: number }>>;
  /** Today's focus minutes, and how many since the last break. */
  focus: { today: number; sinceBreak: number };
};

/** POST /api/focus/start, /beat and /end. countedMs = time counted in this session so far. */
export type FocusResponse = {
  id: string;
  kind: "focus" | "break";
  startedAt: number;
  /** Time since the session began, by the server's clock. */
  elapsedMs: number;
  countedMs: number;
  sinceBreak: number;
  /** Today's focus aura is used up (300 minutes). */
  capped: boolean;
  aura: AuraGain;
};

/** POST /api/mock/start and /mock/finish. */
export type MockStartResponse = { id: string };
export type MockFinishResponse = { result: "ok" | "too-fast"; aura: AuraGain };

/** GET /api/squad: the squad this device is in. */
export type MySquadResponse = { squad: { id: string; name: string } | null };
/** POST /api/squads and /squads/join. */
export type SquadResponse = { id: string };
/** Why they said no, as { error }. */
export type SquadRefusal = "no-alias" | "in-squad" | "full" | "not-allowed";

export type SquadMember = {
  /** Only means something inside this squad. */
  ref: string;
  alias: string | null;
  you: boolean;
  creator: boolean;
  status: BoardStatus;
  subject: string | null;
  /** Length of the running session. */
  elapsedMs: number;
  aura: number;
  weekAura: number;
};

export type Title = { ref: string; value: number } | null;

/** GET /api/squads/:id/live, members only. */
export type SquadLiveResponse = {
  id: string;
  name: string;
  code: string;
  members: SquadMember[];
  /** Focus time of the whole squad today (IST). */
  todaySeconds: number;
  /** Who holds each title. Null when nobody has earned it. */
  titles: { solved: Title; improved: Title; streak: Title };
};

/** POST /api/reports. An alias is reported by its ref in your squad. */
export type ReportRequest = { targetType: "question" | "alias"; targetId: string; reason: ReportReason; note?: string };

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

/** GET /api/my/subjects/:code. jobs = this student's papers that are being read, or couldn't be. */
export type OwnSubjectResponse = { subject: OwnSubject; jobs: UploadView[]; canRead: boolean };
/** POST /api/my/subjects and POST /api/my/syllabus. */
export type AddSubjectResponse = { code: string };
export type SuggestTopicsResponse = { topics: Topic[] };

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
  reports: {
    id: string;
    targetType: "question" | "alias";
    reason: ReportReason;
    note: string | null;
    createdAt: number;
    /** The reported alias, or the question's id and text. */
    target: string;
  }[];
  ai: { on: boolean; callsToday: number; dailyCap: number };
};
