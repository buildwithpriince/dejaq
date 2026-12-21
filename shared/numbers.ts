// What the owner's numbers count, and nothing else: a fixed list, so no address, name or typed text
// can ever end up in them. The browser keeps today's date and what it already did today, and says
// "first time today" itself. That way nobody needs an id to be counted once.

import { CATALOG } from "./catalog.js";

export const PAGES = [
  "home", "radar", "repeats", "mock", "practice", "papers", "wrapped", "receipt", "add-paper", "subjects", "new-subject",
  "focus", "break", "squad", "join-squad", "passport", "stamps", "login", "invite", "unlock", "privacy", "not-found",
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

/** Everything that can be counted, as it is stored. "back" = this browser came on an earlier day too. */
export const COUNTABLE: readonly string[] = [
  "visit:new",
  "visit:back",
  ...PAGES.map((p) => `page:${p}`),
  ...COUNTED_SUBJECTS.map((s) => `subject:${s}`),
  ...ACTIONS.map((a) => `did:${a}`),
];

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
};
