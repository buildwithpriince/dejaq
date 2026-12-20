// Focus sessions (SPEC §6 "Focus timer"), shared by the timer and the server.

/** How often the timer reports in. */
export const BEAT_EVERY_MS = 30_000;
/** The server takes at most one beat per session in this time. */
export const BEAT_MIN_MS = 25_000;
/** Without a beat for this long you have landed, and one beat never counts for more. */
export const LANDED_AFTER_MS = 90_000;
/** A session this young is "boarding". */
export const BOARDING_MS = 2 * 60_000;

/** Focus minutes since the last break that open the next one. */
export const BREAK_AFTER_MINUTES = 45;
export const BREAK_MS = 15 * 60_000;
/** A break ended this much late (a slow tap, a slow network) was still on time. */
export const BREAK_GRACE_MS = 60_000;

export const FOCUS_ID = /^[0-9a-f]{32}$/;

export type BoardStatus = "boarding" | "in flight" | "phone down" | "break" | "landed";

export type BoardSession = {
  kind: "focus" | "break";
  phoneDown: boolean;
  startedAt: number;
  lastBeatAt: number;
  endedAt: number | null;
};

/** What the departures board shows for someone's latest session. */
export function boardStatus(s: BoardSession | null, now: number): BoardStatus {
  if (!s || s.endedAt !== null) return "landed";
  if (s.kind === "break") return now - s.startedAt < BREAK_MS ? "break" : "landed";
  if (now - s.lastBeatAt >= LANDED_AFTER_MS) return "landed";
  if (now - s.startedAt < BOARDING_MS) return "boarding";
  return s.phoneDown ? "phone down" : "in flight";
}
