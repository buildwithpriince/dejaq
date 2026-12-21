// The focus timer. It lives outside the screens, so it keeps counting while you move
// between the radar, a mock paper and practice. Only time with déjà q on screen counts:
// nothing runs while the tab is hidden. The server decides what each report is worth.

import { useSyncExternalStore } from "react";
import { BEAT_EVERY_MS, BREAK_MS, LANDED_AFTER_MS } from "@shared/focus";
import type { FocusResponse } from "@shared/types";
import { countAction } from "./count";
import { showAura } from "./aura";
import { postMine, send } from "./session";
import { HttpError } from "./subjects";

export type Run = {
  id: string;
  kind: "focus" | "break";
  subject: string | null;
  phoneDown: boolean;
  /** Focus: the time that counts so far. Break: the time since it began. */
  shownMs: number;
  startedAt: number;
};
type Focus = { run: Run | null; busy: boolean; problem: string; capped: boolean };

const KEY = "dq-focus";
/** One tick never adds more than this, so a laptop that slept doesn't count the night. */
const TICK_MAX_MS = 5000;

let state: Focus = { run: null, busy: false, problem: "", capped: false };
const listeners = new Set<() => void>();
let ticker = 0;
let lastTick = 0;
let lastBeat = 0;
let unsent = 0; // counted here, not reported yet
let queue: Promise<unknown> = Promise.resolve(); // one request at a time, in order

function set(patch: Partial<Focus>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

const save = () => {
  try {
    if (!state.run) sessionStorage.removeItem(KEY);
    else {
      const { kind, subject, phoneDown, startedAt } = state.run;
      sessionStorage.setItem(KEY, JSON.stringify({ kind, subject, phoneDown, startedAt, at: Date.now() }));
    }
  } catch {
    // storage blocked: a reload stops the timer
  }
};

function begin(run: Run): void {
  set({ run, problem: "" });
  lastTick = lastBeat = Date.now();
  unsent = 0;
  window.clearInterval(ticker);
  ticker = window.setInterval(tick, 1000);
  save();
}

function halt(problem = ""): void {
  window.clearInterval(ticker);
  unsent = 0;
  set({ run: null, problem });
  save();
}

/** Adds the time since the last tick, if it was on screen. */
function count(): void {
  const now = Date.now();
  const passed = Math.max(0, Math.min(now - lastTick, TICK_MAX_MS));
  lastTick = now;
  const { run } = state;
  if (!run) return;
  if (run.kind === "break") return set({ run: { ...run, shownMs: now - run.startedAt } });
  unsent += passed;
  set({ run: { ...run, shownMs: run.shownMs + passed } });
}

function tick(): void {
  if (document.hidden) return;
  count();
  save();
  if (state.run?.kind === "focus" && Date.now() - lastBeat >= BEAT_EVERY_MS) {
    lastBeat = Date.now();
    void enqueue(() => report(false));
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) count();
  else lastTick = Date.now(); // the time away doesn't count
});

function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work);
  queue = next.catch(() => undefined);
  return next;
}

/** Tells the server about the time since the last report. */
async function report(end: boolean): Promise<void> {
  const { run } = state;
  if (!run) return;
  const activeMs = Math.round(unsent);
  try {
    const res = await send<FocusResponse>("POST", `/api/focus/${end ? "end" : "beat"}`, { sessionId: run.id, activeMs });
    unsent = Math.max(0, unsent - activeMs);
    // What the server counted is the truth. Keep what was counted here meanwhile.
    if (state.run?.id === run.id && run.kind === "focus") set({ run: { ...state.run, shownMs: res.countedMs + unsent }, capped: res.capped });
    showAura(res.aura);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 0;
    if ((status === 404 || status === 401) && !end) halt("this timer was stopped. it may be running in another tab.");
    // Anything else (no connection, too soon): the time stays in `unsent` for the next report.
  }
}

/** Starts a timer, or changes the one that runs (another subject, phone face-down). False when it didn't start. */
export function startFocus(want: { kind: "focus" | "break"; subject?: string | null; phoneDown?: boolean; byMock?: boolean }): Promise<boolean> {
  const kind = want.kind;
  const subject = kind === "focus" ? (want.subject ?? null) : null;
  const phoneDown = want.phoneDown ?? false;
  set({ busy: true });
  return enqueue(async () => {
    try {
      const now = state.run;
      const same = now?.kind === kind && now.subject === subject;
      if (now && !same) {
        count();
        await report(true); // don't lose the last half minute
      }
      const res = await postMine<FocusResponse>("/api/focus/start", { kind, subject, phoneDown });
      if (kind === "focus" && !same && !want.byMock) countAction("start-focus");
      showAura(res.aura);
      if (state.run && same && state.run.id === res.id) set({ run: { ...state.run, phoneDown } });
      else {
        // A break may already be running (another tab): its clock carries on, by the server's count.
        const startedAt = kind === "break" ? Date.now() - res.elapsedMs : Date.now();
        begin({ id: res.id, kind, subject, phoneDown, startedAt, shownMs: kind === "break" ? res.elapsedMs : res.countedMs });
      }
      return true;
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 0;
      const problem =
        status === 403 && kind === "break"
          ? "no break yet. 45 focus minutes first."
          : status === 403
            ? "that subject is still classified."
            : status === 429
              ? "too many starts. give it an hour."
              : "the timer didn't start. check your connection.";
      if (state.run && !(state.run.kind === kind && state.run.subject === subject)) halt(problem);
      else set({ problem });
      return false;
    } finally {
      set({ busy: false });
    }
  });
}

/** Stops the timer and reports what's left. */
export function stopFocus(): Promise<void> {
  if (!state.run) return Promise.resolve();
  count();
  set({ busy: true });
  return enqueue(async () => {
    await report(true);
    halt();
    set({ busy: false });
  });
}

/** After a reload: carries on when the timer was still running a moment ago. */
function resume(): void {
  try {
    const was = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as
      | { kind: "focus" | "break"; subject: string | null; phoneDown: boolean; startedAt: number; at: number }
      | null;
    if (!was) return;
    const alive = was.kind === "break" ? Date.now() - was.startedAt < BREAK_MS : Date.now() - was.at < LANDED_AFTER_MS;
    if (alive) void startFocus({ kind: was.kind, subject: was.subject });
    else sessionStorage.removeItem(KEY);
  } catch {
    // nothing usable was kept
  }
}
resume();

/** After deleting this device's data. */
export const forgetFocus = () => halt();

const subscribe = (changed: () => void) => {
  listeners.add(changed);
  return () => void listeners.delete(changed);
};
export const useFocus = () => useSyncExternalStore(subscribe, () => state);

/** 3 725 000 → "1:02:05". */
export function clock(ms: number, seconds = true): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const hm = `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}`;
  return seconds ? `${hm}:${two(s % 60)}` : hm;
}

export const getFocus = () => state;
