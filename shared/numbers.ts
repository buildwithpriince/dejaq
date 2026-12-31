// What the owner's numbers count, and nothing else: a fixed list, so no address, name or typed text
// can ever end up in them. The browser keeps today's date and what it already did today, and says
// "first time today" itself. That way nobody needs an id to be counted once.

import { CATALOG } from "./catalog.js";

export const PAGES = [
  "home", "radar", "repeats", "mock", "practice", "papers", "wrapped", "receipt", "plan", "add-paper", "subjects", "new-subject",
  "focus", "break", "squad", "join-squad", "passport", "stamps", "login", "invite", "unlock", "privacy", "judge", "not-found",
] as const;
export type PageName = (typeof PAGES)[number];

/** Things a student did, counted when they worked (a login when they left for Google). A mock paper's own timer isn't "start-focus". */
export const ACTIONS = [
  "login", "keep-subject", "add-subject", "send-paper", "unlock", "start-mock", "finish-mock", "rate-question", "start-focus",
  "make-squad", "join-squad", "share",
] as const;
export type ActionName = (typeof ACTIONS)[number];

/** Subjects that students added themselves are one line, "own": a code would point at a small group. */
export const COUNTED_SUBJECTS: readonly string[] = [...CATALOG.map((c) => c.code), "own"];

/**
 * Where a visit came from, worked out in the browser from the page before ours. Only one of these
 * words is sent, never the address. "shared-link" is a link the app itself shared (`?from=share`).
 */
export const SOURCES = [
  "typed", "whatsapp", "instagram", "google", "other-search", "youtube", "other-social", "other-site", "shared-link",
] as const;
export type SourceName = (typeof SOURCES)[number];

/** How long a page stayed open: under 10 seconds, under a minute, longer. */
export const STAYS = ["short", "mid", "long"] as const;
export type StayBand = (typeof STAYS)[number];
export const STAY_MS: Record<Exclude<StayBand, "long">, number> = { short: 10_000, mid: 60_000 };

/** How long until the app showed, from the tap on the link: under 1 s, 3 s, 10 s, longer. */
export const SPEEDS = ["fast", "ok", "slow", "very-slow"] as const;
export type SpeedBand = (typeof SPEEDS)[number];
export const SPEED_MS: Record<Exclude<SpeedBand, "very-slow">, number> = { fast: 1000, ok: 3000, slow: 10_000 };

/**
 * Things that went wrong, as a count: never the message, the address or the file.
 * load-failed: a page showed "this page didn't load". recovered: a blank page loaded itself again and
 * then worked. gave-up: it couldn't, after six tries. crash: our code broke. server: our server answered 5xx.
 */
export const ERRORS = ["load-failed", "recovered", "gave-up", "crash", "server"] as const;
export type ErrorName = (typeof ERRORS)[number];

/** Everything that can be counted, as it is stored. "back" = this browser came on an earlier day too. */
export const COUNTABLE: readonly string[] = [
  "visit:new",
  "visit:back",
  ...PAGES.map((p) => `page:${p}`),
  ...COUNTED_SUBJECTS.map((s) => `subject:${s}`),
  ...ACTIONS.map((a) => `did:${a}`),
  ...SOURCES.map((s) => `from:${s}`),
  ...PAGES.flatMap((p) => STAYS.map((b) => `stay:${p}:${b}`)),
  ...SPEEDS.map((s) => `speed:${s}`),
  ...ERRORS.map((e) => `error:${e}`),
];

export const stayBand = (ms: number): StayBand => (ms < STAY_MS.short ? "short" : ms < STAY_MS.mid ? "mid" : "long");
export const speedBand = (ms: number): SpeedBand =>
  ms < SPEED_MS.fast ? "fast" : ms < SPEED_MS.ok ? "ok" : ms < SPEED_MS.slow ? "slow" : "very-slow";

const SEARCH = /(^|\.)(bing\.com|duckduckgo\.com|yahoo\.com|yandex\.[a-z]+|ecosia\.org|baidu\.com|search\.brave\.com)$/;
const SOCIAL = /(^|\.)(facebook\.com|fb\.me|t\.co|x\.com|twitter\.com|linkedin\.com|lnkd\.in|reddit\.com|t\.me|telegram\.org|snapchat\.com|discord\.com|threads\.net|pinterest\.com)$/;

/**
 * The source of a visit from what the browser knows: the page before ours, its own name (in-app
 * browsers say "Instagram"), and a `from` tag on the link. Runs in the browser; only the word leaves it.
 */
export function sourceOf(referrer: string, userAgent: string, from: string | null, ownHost: string): SourceName {
  if (from === "share") return "shared-link";
  if (from === "whatsapp" || from === "instagram" || from === "youtube") return from;
  if (/\bInstagram\b/.test(userAgent)) return "instagram";
  if (/android-app:\/\/com\.whatsapp/i.test(referrer)) return "whatsapp";
  if (/android-app:\/\/com\.google/i.test(referrer)) return "google";
  if (/\bFBA[NV]\b/.test(userAgent)) return "other-social";
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return "typed";
  }
  if (host === ownHost) return "typed";
  if (/(^|\.)(whatsapp\.com|whatsapp\.net|wa\.me|l\.wl\.co)$/.test(host)) return "whatsapp";
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  if (/(^|\.)google\.[a-z.]+$/.test(host)) return "google";
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return "youtube";
  if (SEARCH.test(host)) return "other-search";
  if (SOCIAL.test(host)) return "other-social";
  return "other-site";
}

export const COUNTS_PER_REQUEST = 20;
/** How often one thing can be in one request. The app sends every few seconds, so more is not a person. */
export const TIMES_MAX = 50;

export type Screen = "phone" | "pc";
export type CountRequest = { screen: Screen; counts: { what: string; times: number; first: boolean }[] };

const ROUTES: [RegExp, PageName][] = [
  [/^\/$/, "home"],
  [/^\/s\/[^/]+$/, "radar"],
  [/^\/s\/[^/]+\/repeats$/, "repeats"],
  [/^\/s\/[^/]+\/mock$/, "mock"],
  [/^\/s\/[^/]+\/practice$/, "practice"],
  [/^\/s\/[^/]+\/papers(\/[^/]+)?$/, "papers"],
  [/^\/s\/[^/]+\/wrapped$/, "wrapped"],
  [/^\/s\/[^/]+\/receipt$/, "receipt"],
  [/^\/s\/[^/]+\/plan$/, "plan"],
  [/^\/s\/[^/]+\/(add|topics)$/, "add-paper"],
  [/^\/upload(\/[^/]+)?$/, "add-paper"],
  [/^\/subjects$/, "subjects"],
  [/^\/subjects\/new$/, "new-subject"],
  [/^\/focus$/, "focus"],
  [/^\/break$/, "break"],
  [/^\/squad$/, "squad"],
  [/^\/squad\/join\/[^/]+$/, "join-squad"],
  [/^\/passport$/, "passport"],
  [/^\/passport\/stamps$/, "stamps"],
  [/^\/(start|account)$/, "login"],
  [/^\/i\/[^/]+$/, "invite"],
  [/^\/unlock$/, "unlock"],
  [/^\/privacy$/, "privacy"],
  [/^\/judge(\/(upload|squad|passport|stamps))?$/, "judge"],
];

/** What an address counts as: its page, and its subject if it has one. Null for the owner's own page. */
export function countedPage(pathname: string): { page: PageName; subject: string | null } | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
  if (/^\/admin(\/|$)/.test(path)) return null;
  const page = ROUTES.find(([re]) => re.test(path))?.[1] ?? "not-found";
  const code = page === "not-found" ? undefined : /^\/s\/([^/]+)/.exec(path)?.[1]?.toLowerCase();
  if (!code) return { page, subject: null };
  return { page, subject: CATALOG.some((c) => c.code === code) ? code : "own" };
}

/** Days the owner can look back. */
export const NUMBERS_DAYS = [7, 30, 90] as const;

export type Tally = { name: string; times: number; people: number };

/** Totals read from what the app keeps anyway, not from the counting. `recent` is within the period, null when there's no date. */
export const APP_TOTALS = [
  "browsers", "aliases", "accounts", "squads", "squad-members", "papers-sent", "papers-shared", "mocks-started", "mocks-finished",
  "focus-minutes", "questions-rated", "stamps", "invites",
] as const;
export type AppTotalName = (typeof APP_TOTALS)[number];
export type AppTotal = { name: AppTotalName; total: number; recent: number | null };

/** One thing day by day, for the trend line. */
export type TrendResponse = { what: string; days: { day: string; times: number; people: number }[] };
/** `people` is counted per day: somebody who comes on three days is in it three times. */
export type NumbersResponse = {
  /** Every day of the period, oldest first, quiet days included. */
  days: { day: string; new: number; back: number }[];
  /** Visitors by screen. */
  screens: Record<Screen, number>;
  /** Pages opened per IST hour, 0 to 23. */
  hours: number[];
  pages: Tally[];
  subjects: Tally[];
  actions: Tally[];
  sources: Tally[];
  /** Per page, how many times it stayed open for each band. */
  stays: { page: string; short: number; mid: number; long: number }[];
  /** First loads per speed band, per screen. */
  speed: Record<Screen, Record<SpeedBand, number>>;
  errors: Tally[];
  /** The same length of time just before, for comparing. `people` is keyed by the stored name ("page:radar"). */
  before: { new: number; back: number; phone: number; people: Record<string, number> };
  app: AppTotal[];
};
