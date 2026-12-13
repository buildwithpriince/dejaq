// Every calendar day and week in déjà q is an IST day/week (fixed +05:30, India
// has no daylight saving). Times are stored as UTC epoch ms; turn them into days
// only through these helpers. Never use toISOString() or local-time getters for a
// date: they give the UTC or server-local day, which is wrong for 5.5 hours of every IST day.

export const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

function check(ms: number): void {
  if (!Number.isFinite(ms)) throw new RangeError(`not a valid epoch ms: ${ms}`);
}

/** The IST calendar day of an instant, as "YYYY-MM-DD". */
export function istDay(ms: number = Date.now()): string {
  check(ms);
  // Shift so the UTC fields of this Date read as IST wall-clock fields.
  const d = new Date(ms + IST_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Epoch ms of 00:00 IST on the IST day containing `ms`. */
export function istDayStart(ms: number = Date.now()): number {
  check(ms);
  const shifted = ms + IST_OFFSET_MS;
  return shifted - mod(shifted, DAY_MS) - IST_OFFSET_MS;
}

/** Epoch ms of Monday 00:00 IST of the IST week containing `ms`. */
export function istWeekStart(ms: number = Date.now()): number {
  const dayStart = istDayStart(ms);
  // getUTCDay of the shifted time is the IST weekday: 0 = Sunday … 6 = Saturday.
  const weekday = new Date(dayStart + IST_OFFSET_MS).getUTCDay();
  const daysSinceMonday = (weekday + 6) % 7;
  return dayStart - daysSinceMonday * DAY_MS;
}

// % that stays positive for instants before 1970.
function mod(a: number, n: number): number {
  return ((a % n) + n) % n;
}
