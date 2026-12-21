// Visits and taps as totals per hour. Nothing in here knows who it was (009_daily_counts.sql).

import type { CountRequest, NumbersResponse, Screen, Tally } from "../../../shared/numbers.js";
import { DAY_MS, IST_OFFSET_MS, istDay } from "../../../shared/time.js";
import type { DB } from "./index.js";

const istHour = (ms: number) => new Date(ms + IST_OFFSET_MS).getUTCHours();

export function addCounts(db: DB, { screen, counts }: CountRequest, now: number): void {
  const add = db.prepare(
    `INSERT INTO daily_counts (day, hour, what, screen, times, people) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (day, hour, what, screen)
     DO UPDATE SET times = daily_counts.times + excluded.times, people = daily_counts.people + excluded.people`,
  );
  const day = istDay(now);
  const hour = istHour(now);
  db.transaction(() => {
    for (const c of counts) add.run(day, hour, c.what, screen, c.times, c.first ? 1 : 0);
  })();
}

/** The last `days` IST days, today included. */
export function readNumbers(db: DB, days: number, now: number): NumbersResponse {
  const list = Array.from({ length: days }, (_, i) => istDay(now - (days - 1 - i) * DAY_MS));
  const from = list[0]!;

  const visits = db
    .prepare("SELECT day, what, SUM(people) AS n FROM daily_counts WHERE day >= ? AND what IN ('visit:new', 'visit:back') GROUP BY day, what")
    .all(from) as { day: string; what: string; n: number }[];
  const visitsOn = (day: string, what: string) => visits.find((v) => v.day === day && v.what === what)?.n ?? 0;

  const screens: Record<Screen, number> = { phone: 0, pc: 0 };
  for (const r of db
    .prepare("SELECT screen, SUM(people) AS n FROM daily_counts WHERE day >= ? AND what IN ('visit:new', 'visit:back') GROUP BY screen")
    .all(from) as { screen: Screen; n: number }[])
    screens[r.screen] = r.n;

  const hours = Array<number>(24).fill(0);
  for (const r of db.prepare("SELECT hour, SUM(times) AS n FROM daily_counts WHERE day >= ? AND what LIKE 'page:%' GROUP BY hour").all(from) as {
    hour: number;
    n: number;
  }[])
    hours[r.hour] = r.n;

  const totals = db
    .prepare("SELECT what AS name, SUM(times) AS times, SUM(people) AS people FROM daily_counts WHERE day >= ? GROUP BY what ORDER BY SUM(times) DESC, what")
    .all(from) as Tally[];
  const of = (kind: string) => totals.filter((t) => t.name.startsWith(kind)).map((t) => ({ ...t, name: t.name.slice(kind.length) }));

  return {
    days: list.map((day) => ({ day, new: visitsOn(day, "visit:new"), back: visitsOn(day, "visit:back") })),
    screens,
    hours,
    pages: of("page:"),
    subjects: of("subject:"),
    actions: of("did:"),
  };
}
