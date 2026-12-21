// Counts visits, pages and the main actions as totals for the owner (shared/numbers.ts). Nothing here
// identifies anybody: the browser keeps today's date and what it did today, so that only a yes or no
// ("first time today") has to be sent. A browser that asks not to be tracked isn't counted at all.

import {
  countedPage,
  COUNTS_PER_REQUEST,
  sourceOf,
  speedBand,
  stayBand,
  TIMES_MAX,
  type ActionName,
  type CountRequest,
  type ErrorName,
  type PageName,
} from "@shared/numbers";
import { istDay } from "@shared/time";
import { z } from "zod";
import { PC } from "./useMedia";

const KEY = "dq-today";
/** Set by the owner's page. Not "dq-": logging out clears those, and it is still the owner's browser. */
const OWNER = "owner-not-counted";
/** Things that happen close together go in one request. */
const WAIT_MS = 8000;

const Today = z.object({ day: z.string(), done: z.array(z.string()) });

type Asks = Navigator & { globalPrivacyControl?: boolean };
/** Also off for browsers driven by a script, like our own tests. */
const off = () => navigator.webdriver || navigator.doNotTrack === "1" || (navigator as Asks).globalPrivacyControl === true;

const owner = () => {
  try {
    return localStorage.getItem(OWNER) === "1";
  } catch {
    return false;
  }
};

const waiting = new Map<string, { times: number; first: boolean }>();
let timer: number | undefined;

function count(...whats: string[]): void {
  if (off() || owner()) return;
  const day = istDay();
  let kept: z.infer<typeof Today> | null;
  let fresh: Set<string>;
  try {
    kept = Today.safeParse(JSON.parse(localStorage.getItem(KEY) ?? "null")).data ?? null;
    const done = kept?.day === day ? kept.done : [];
    fresh = new Set(whats.filter((w) => !done.includes(w)));
    if (kept?.day !== day || fresh.size > 0) localStorage.setItem(KEY, JSON.stringify({ day, done: [...done, ...fresh] }));
  } catch {
    return; // nowhere to remember today: every page would look like a new visitor
  }
  if (kept?.day !== day) add(kept ? "visit:back" : "visit:new", true);
  for (const what of whats) add(what, fresh.has(what));
  timer ??= window.setTimeout(send, WAIT_MS);
}

function add(what: string, first: boolean): void {
  const w = waiting.get(what);
  waiting.set(what, { times: Math.min(TIMES_MAX, (w?.times ?? 0) + 1), first: first || (w?.first ?? false) });
}

/** Never retried and never waited for: a lost number is nothing, a slower page is something. */
function send(): void {
  window.clearTimeout(timer);
  timer = undefined;
  if (waiting.size === 0) return;
  const all = [...waiting].map(([what, n]) => ({ what, ...n }));
  waiting.clear();
  const screen = window.matchMedia(PC).matches ? "pc" : "phone";
  for (let i = 0; i < all.length; i += COUNTS_PER_REQUEST) {
    const body: CountRequest = { screen, counts: all.slice(i, i + COUNTS_PER_REQUEST) };
    void fetch("/api/count", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit", // the server doesn't need to know who this is
      keepalive: true, // still arrives when the page is being closed
      body: JSON.stringify(body),
    }).catch(() => undefined);
  }
}

/** Where this visit came from, read once when the page loads. A link the app shared says `?from=share`. */
let landing: string | null = (() => {
  try {
    const url = new URL(location.href);
    const from = url.searchParams.get("from");
    if (from !== null) {
      // Gone from the address bar, so it isn't shared on or bookmarked.
      url.searchParams.delete("from");
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    }
    return sourceOf(document.referrer, navigator.userAgent, from, location.hostname);
  } catch {
    return null;
  }
})();

/** Set by public/recover.js just before it loads a blank page again. */
const RELOADING = "dq-reloading";

/** The page on screen and since when, for how long it stayed open. */
let open: { page: PageName; since: number } | null = null;
/** Shorter than this is a redirect, not somebody looking. */
const GLANCE_MS = 300;

function closePage(): void {
  if (open) {
    const ms = performance.now() - open.since;
    if (ms >= GLANCE_MS) count(`stay:${open.page}:${stayBand(ms)}`);
  }
  open = null;
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "hidden") return;
  closePage();
  send();
});

/** Once per page load: how it got here and how long the app took to show. */
function arrived(): string[] {
  const first: string[] = [];
  if (landing) first.push(`from:${landing}`);
  landing = null;
  const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (!nav || nav.type !== "back_forward") first.push(`speed:${speedBand(performance.now())}`);
  try {
    if (sessionStorage.getItem(RELOADING)) {
      sessionStorage.removeItem(RELOADING);
      first.push("error:recovered");
    }
  } catch {
    // no storage: recover.js didn't reload either
  }
  return first;
}
let shown = false;

export function countPage(pathname: string): void {
  const at = countedPage(pathname);
  closePage();
  const first = shown ? [] : arrived();
  shown = true;
  if (!at) return;
  open = { page: at.page, since: performance.now() };
  count(`page:${at.page}`, ...(at.subject ? [`subject:${at.subject}`] : []), ...first);
}

/** Something went wrong. Counted at most once per kind per page load: a loop of errors is one. */
const told = new Set<ErrorName>();
export function countError(name: ErrorName): void {
  if (told.has(name)) return;
  told.add(name);
  count(`error:${name}`);
}

// Our own code broke. Not other scripts (Embarko's badge, extensions): only files from /assets/.
window.addEventListener("error", (event) => {
  if (event instanceof ErrorEvent && event.filename.startsWith(`${location.origin}/assets/`)) countError("crash");
});

/** The owner looking around all day would drown out everybody else. */
export function dontCountMe(): void {
  waiting.clear();
  try {
    localStorage.setItem(OWNER, "1");
  } catch {
    // storage blocked: then it isn't counted anyway
  }
}

/** Call it when the action worked. */
export const countAction = (name: ActionName): void => count(`did:${name}`);
