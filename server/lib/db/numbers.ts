// Visits and taps as totals per hour. Nothing in here knows who it was (009_daily_counts.sql).
// The app totals at the end are counts over tables the app keeps anyway: how many, never which.

import {
  APP_TOTALS,
  SPEEDS,
  type AppTotal,
  type AppTotalName,
  type CountRequest,
  type NumbersResponse,
  type Screen,
  type SpeedBand,
  type Tally,
  type TrendResponse,
} from "../../../shared/numbers.js";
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

/** The `days` IST days ending `endsDaysAgo` days before today, oldest first. */
const dayList = (days: number, now: number, endsDaysAgo = 0) =>
  Array.from({ length: days }, (_, i) => istDay(now - (days - 1 - i + endsDaysAgo) * DAY_MS));

/** The last `days` IST days, today included, and the same number of days before them. */
export function readNumbers(db: DB, days: number, now: number): NumbersResponse {
  const list = dayList(days, now);
  const from = list[0]!;
  const earlier = dayList(days, now, days)[0]!;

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

  const stays = new Map<string, { page: string; short: number; mid: number; long: number }>();
  for (const t of of("stay:")) {
    const [page, band] = t.name.split(":") as [string, "short" | "mid" | "long"];
    const row = stays.get(page) ?? { page, short: 0, mid: 0, long: 0 };
    row[band] += t.times;
    stays.set(page, row);
  }

  const none = () => Object.fromEntries(SPEEDS.map((s) => [s, 0])) as Record<SpeedBand, number>;
  const speed: Record<Screen, Record<SpeedBand, number>> = { phone: none(), pc: none() };
  for (const r of db
    .prepare("SELECT screen, what, SUM(times) AS n FROM daily_counts WHERE day >= ? AND what LIKE 'speed:%' GROUP BY screen, what")
    .all(from) as { screen: Screen; what: string; n: number }[])
    speed[r.screen][r.what.slice("speed:".length) as SpeedBand] = r.n;

  const before: NumbersResponse["before"] = { new: 0, back: 0, phone: 0, people: {} };
  for (const r of db
    .prepare("SELECT what, screen, SUM(people) AS n FROM daily_counts WHERE day >= ? AND day < ? GROUP BY what, screen")
    .all(earlier, from) as { what: string; screen: Screen; n: number }[]) {
    before.people[r.what] = (before.people[r.what] ?? 0) + r.n;
    if (r.what === "visit:new") before.new += r.n;
    if (r.what === "visit:back") before.back += r.n;
    if (r.what.startsWith("visit:") && r.screen === "phone") before.phone += r.n;
  }

  return {
    days: list.map((day) => ({ day, new: visitsOn(day, "visit:new"), back: visitsOn(day, "visit:back") })),
    screens,
    hours,
    pages: of("page:"),
    subjects: of("subject:"),
    actions: of("did:"),
    sources: of("from:"),
    stays: [...stays.values()].sort((a, b) => b.short + b.mid + b.long - (a.short + a.mid + a.long) || a.page.localeCompare(b.page)),
    speed,
    errors: of("error:"),
    before,
    app: readAppTotals(db, istStart(from)),
  };
}

/** One counted thing per day over the last `days` days, quiet days included. */
export function readTrend(db: DB, what: string, days: number, now: number): TrendResponse {
  const list = dayList(days, now);
  const rows = db
    .prepare("SELECT day, SUM(times) AS times, SUM(people) AS people FROM daily_counts WHERE what = ? AND day >= ? GROUP BY day")
    .all(what, list[0]!) as { day: string; times: number; people: number }[];
  return { what, days: list.map((day) => rows.find((r) => r.day === day) ?? { day, times: 0, people: 0 }) };
}

/** Epoch ms of 00:00 IST on the IST day "2026-12-22". */
const istStart = (day: string) => Date.parse(`${day}T00:00:00Z`) - IST_OFFSET_MS;

/** Each line: how many ever, and how many since `since` (null where the table keeps no date). */
const APP_SQL: Record<AppTotalName, [total: string, recent: string | null]> = {
  browsers: ["SELECT COUNT(*) FROM devices", "SELECT COUNT(*) FROM devices WHERE created_at >= ?"],
  aliases: ["SELECT COUNT(*) FROM devices WHERE alias IS NOT NULL", null],
  accounts: ["SELECT COUNT(*) FROM devices WHERE account_id IS NOT NULL", null],
  squads: ["SELECT COUNT(*) FROM squads", "SELECT COUNT(*) FROM squads WHERE created_at >= ?"],
  "squad-members": ["SELECT COUNT(*) FROM squad_members", "SELECT COUNT(*) FROM squad_members WHERE joined_at >= ?"],
  "papers-sent": ["SELECT COUNT(*) FROM uploads", "SELECT COUNT(*) FROM uploads WHERE created_at >= ?"],
  "papers-shared": ["SELECT COUNT(*) FROM uploads WHERE shared = 1", "SELECT COUNT(*) FROM uploads WHERE shared = 1 AND created_at >= ?"],
  "mocks-started": ["SELECT COUNT(*) FROM mock_runs", "SELECT COUNT(*) FROM mock_runs WHERE started_at >= ?"],
  "mocks-finished": [
    "SELECT COUNT(*) FROM mock_runs WHERE finished_at IS NOT NULL",
    "SELECT COUNT(*) FROM mock_runs WHERE finished_at IS NOT NULL AND finished_at >= ?",
  ],
  "focus-minutes": [
    "SELECT COALESCE(SUM(minutes), 0) FROM sessions_focus WHERE kind = 'focus'",
    "SELECT COALESCE(SUM(minutes), 0) FROM sessions_focus WHERE kind = 'focus' AND started_at >= ?",
  ],
  "questions-rated": ["SELECT COUNT(*) FROM practice_state", null],
  stamps: ["SELECT COUNT(*) FROM stamps", "SELECT COUNT(*) FROM stamps WHERE earned_at >= ?"],
  invites: [
    "SELECT COUNT(*) FROM invite_credits WHERE counted_at IS NOT NULL",
    "SELECT COUNT(*) FROM invite_credits WHERE counted_at IS NOT NULL AND counted_at >= ?",
  ],
};

export function readAppTotals(db: DB, since: number): AppTotal[] {
  const one = (sql: string, ...args: number[]) => Number(db.prepare(sql).pluck().get(...args) ?? 0);
  return APP_TOTALS.map((name) => {
    const [total, recent] = APP_SQL[name];
    return { name, total: one(total), recent: recent === null ? null : one(recent, since) };
  });
}
