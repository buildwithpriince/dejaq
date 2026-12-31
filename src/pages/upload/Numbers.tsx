// The owner's numbers on /admin: totals per day and hour, never who (shared/numbers.ts). Every number
// can be held against the same length of time just before, and any one of them followed day by day.

import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { CATALOG } from "@shared/catalog";
import {
  NUMBERS_DAYS,
  SPEEDS,
  type ActionName,
  type AppTotalName,
  type ErrorName,
  type NumbersResponse,
  type PageName,
  type Screen,
  type SourceName,
  type SpeedBand,
  type Tally,
  type TrendResponse,
} from "@shared/numbers";
import { cx, vars } from "../../components/stamp/style";
import { pct, plural } from "../../lib/format";
import styles from "./Numbers.module.css";

const PAGE: Partial<Record<PageName, string>> = {
  radar: "subject",
  papers: "own papers",
  plan: "exam countdown",
  "add-paper": "add a paper",
  subjects: "your subjects",
  "new-subject": "new subject",
  break: "brain break",
  "join-squad": "squad invite",
  stamps: "my stamps",
  login: "log in",
  invite: "opened an invite",
  judge: "judge's tour",
  "not-found": "page not found",
};
const DID: Record<ActionName, string> = {
  login: "tapped log in",
  "keep-subject": "added a subject to their list",
  "add-subject": "made a new subject",
  "send-paper": "sent a paper",
  unlock: "unlocked a subject",
  "start-mock": "started a mock",
  "finish-mock": "finished a mock",
  "rate-question": "rated a question",
  "start-focus": "started the focus timer",
  "make-squad": "made a squad",
  "join-squad": "joined a squad",
  share: "shared a card",
};
const FROM: Record<SourceName, string> = {
  typed: "typed in or no link",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  google: "Google",
  "other-search": "another search engine",
  youtube: "YouTube",
  "other-social": "other social apps",
  "other-site": "another website",
  "shared-link": "a link the app shared",
};
const BROKE: Record<ErrorName, [string, string]> = {
  "load-failed": ["page didn't load", "they saw \"this page didn't load\""],
  recovered: ["blank page, fixed itself", "a reload after a deploy got it back"],
  "gave-up": ["blank page, gave up", "six reloads didn't help"],
  crash: ["our code broke", "an error in the app's own files"],
  server: ["server error", "our server answered 5xx"],
};
const APP: Record<AppTotalName, string> = {
  browsers: "browsers that did something",
  aliases: "picked an alias",
  accounts: "logged in with Google",
  squads: "squads",
  "squad-members": "squad seats taken",
  "papers-sent": "papers sent",
  "papers-shared": "papers shared with a course",
  "mocks-started": "mocks started",
  "mocks-finished": "mocks finished",
  "focus-minutes": "minutes focused",
  "questions-rated": "questions rated",
  stamps: "stamps earned",
  invites: "invites that counted",
};
const SPEED: Record<SpeedBand, string> = { fast: "under 1 s", ok: "1 to 3 s", slow: "3 to 10 s", "very-slow": "over 10 s" };

const pageName = (name: string) => PAGE[name as PageName] ?? name.replaceAll("-", " ");
const actionName = (name: string) => DID[name as ActionName] ?? name;
const sourceName = (name: string) => FROM[name as SourceName] ?? name;
const errorName = (name: string) => BROKE[name as ErrorName]?.[0] ?? name;
const subjectName = (code: string) => (code === "own" ? "subjects students added" : (CATALOG.find((c) => c.code === code)?.shortName ?? code));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "22 Dec" from the IST day "2026-12-22". */
const shortDay = (day: string) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const clockHour = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

/** "+20%", "−5%", "new" or "same", against the period before. Null when both are nothing. */
function change(now: number, before: number): string | null {
  if (now === 0 && before === 0) return null;
  if (before === 0) return "new";
  const d = Math.round(((now - before) / before) * 100);
  return d === 0 ? "same" : d > 0 ? `+${d}%` : `−${-d}%`;
}
/** Percentage points, for shares like "came back". */
function points(now: number, before: number | null): string | null {
  if (before === null) return null;
  const d = Math.round((now - before) * 100);
  return d === 0 ? "same" : d > 0 ? `+${d} pts` : `−${-d} pts`;
}

type Column = { label: string; parts: number[] };
type Series = { name: string; tone: string | undefined };
type Read = (days: number) => Promise<NumbersResponse>;
type ReadTrend = (what: string, days: number) => Promise<TrendResponse>;

export function Numbers({ read, trend }: { read: Read; trend: ReadTrend }) {
  const [days, setDays] = useState<number>(7);
  const [data, setData] = useState<{ days: number; is: NumbersResponse } | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const ask = useRef(read);
  ask.current = read;

  useEffect(() => {
    let left = false;
    setFailed(false);
    ask.current(days).then(
      (is) => !left && setData({ days, is }),
      () => !left && setFailed(true),
    );
    return () => {
      left = true;
    };
  }, [days, again]);

  return (
    <>
      <div className={styles.period} role="group" aria-label="Period">
        {NUMBERS_DAYS.map((d) => (
          <button key={d} type="button" aria-pressed={d === days} onClick={() => setDays(d)}>
            {d} days
          </button>
        ))}
        <button type="button" onClick={() => setAgain((n) => n + 1)}>
          refresh
        </button>
      </div>
      {failed && (
        <p role="alert" className={styles.note}>
          the numbers didn't load. tap refresh.
        </p>
      )}
      {!data && !failed && <p className={styles.note}>counting…</p>}
      {data && (
        <div className={cx(styles.board, data.days !== days && styles.old)} aria-busy={data.days !== days && !failed}>
          <Board n={data.is} days={data.days} trend={trend} again={again} />
        </div>
      )}
      <p className={styles.note}>
        Totals only, nobody can be looked up. Browsers that ask not to be tracked are missing, and this browser isn't counted anymore. Arrows
        compare with the {days} days just before.
      </p>
    </>
  );
}

function Board({ n, days, trend, again }: { n: NumbersResponse; days: number; trend: ReadTrend; again: number }) {
  const fresh = n.days.reduce((sum, d) => sum + d.new, 0);
  const back = n.days.reduce((sum, d) => sum + d.back, 0);
  const all = fresh + back;
  const was = n.before.new + n.before.back;
  const today = n.days.at(-1)!;
  const yesterday = n.days.at(-2);
  const appPanel = (
    <Panel title="the app so far" wide>
      <AppTotals list={n.app} days={days} />
    </Panel>
  );
  if (all === 0 && n.pages.length === 0)
    return (
      <>
        <p className={styles.empty}>no visits counted in this time yet.</p>
        {appPanel}
      </>
    );
  const busiest = n.hours.indexOf(Math.max(...n.hours));
  const prior = (kind: string) => (name: string) => n.before.people[`${kind}:${name}`] ?? 0;
  return (
    <>
      <dl className={styles.tiles}>
        <Tile value={all} label="visitors" more="each person once a day" change={change(all, was)} />
        <Tile
          value={today.new + today.back}
          label="today"
          more={`${today.new} new, ${today.back} back`}
          change={yesterday ? `${yesterday.new + yesterday.back} yesterday` : null}
        />
        <Tile value={all ? pct(back / all) : "0%"} label="came back" more={`${back} of ${all}`} change={points(all ? back / all : 0, was ? n.before.back / was : null)} />
        <Tile
          value={all ? pct(n.screens.phone / all) : "0%"}
          label="on a phone"
          more={`${n.screens.phone} phone, ${n.screens.pc} PC`}
          change={points(all ? n.screens.phone / all : 0, was ? n.before.phone / was : null)}
        />
      </dl>

      <Panel title="visitors per day" wide>
        <Columns
          what="Visitors per day"
          series={[
            { name: "new", tone: styles.red },
            { name: "back", tone: styles.violet },
          ]}
          columns={n.days.map((d) => ({ label: shortDay(d.day), parts: [d.new, d.back] }))}
        />
      </Panel>

      <Panel title="day by day" wide>
        <Trend n={n} days={days} read={trend} again={again} />
      </Panel>

      <Panel title="where they came from">
        <Bars list={n.sources} name={sourceName} before={prior("from")} none="no visits with a source yet." />
        <p className={styles.hint}>WhatsApp and Instagram often hide the link, so some of them show up as "typed in". Add ?from=instagram to links you post.</p>
      </Panel>

      <Panel title="what broke">
        <Errors list={n.errors} before={prior("error")} />
      </Panel>

      <Panel title="where people stop" wide>
        <Journeys n={n} />
      </Panel>

      <Panel title="time on a page" wide>
        <Stays list={n.stays} />
      </Panel>

      <Panel title="how fast it opens">
        <Speed speed={n.speed} />
      </Panel>

      <Panel title="busiest hours">
        <Columns
          what={`Pages opened per hour, most at ${clockHour(busiest)}`}
          series={[{ name: "pages opened", tone: styles.violet }]}
          columns={n.hours.map((times, h) => ({ label: clockHour(h), parts: [times] }))}
        />
      </Panel>

      <Panel title="subjects">
        <Bars list={n.subjects} name={subjectName} before={prior("subject")} none="nobody opened a subject yet." />
      </Panel>
      <Panel title="pages">
        <Bars list={n.pages} name={pageName} before={prior("page")} none="no pages yet." />
      </Panel>
      <Panel title="what they did" wide>
        <Bars list={n.actions} name={actionName} before={prior("did")} none="nobody did anything yet." />
      </Panel>

      {appPanel}
    </>
  );
}

function Tile({ value, label, more, change }: { value: number | string; label: string; more: string; change?: string | null }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <b>{value}</b>
        <span>{more}</span>
        {change && <span className={styles.change}>{change.endsWith("yesterday") ? change : `${change} vs before`}</span>}
      </dd>
    </div>
  );
}

function Panel({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <section className={cx(styles.panel, wide && styles.wide)}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** Columns with a readout above them. Every value is in the table below too, for keyboards and screen readers. */
function Columns({ what, series, columns }: { what: string; series: Series[]; columns: Column[] }) {
  const total = (c: Column) => c.parts.reduce((a, b) => a + b, 0);
  const highest = columns.reduce((best, c, i) => (total(c) > total(columns[best]!) ? i : best), 0);
  const max = Math.max(1, total(columns[highest]!));
  const [over, handlers] = usePointer(columns.length);
  const at = over.index !== null && over.index < columns.length ? over.index : highest;
  const shown = columns[at]!;
  return (
    <>
      <p className={styles.readout}>
        <span>{over.index === null ? `most: ${shown.label}` : shown.label}</span>
        {series.map((s, i) => (
          <span key={s.name}>
            <i className={s.tone} aria-hidden="true" />
            <b>{shown.parts[i]}</b> {s.name}
          </span>
        ))}
      </p>
      <div className={styles.columns} role="img" aria-label={`${what}. The numbers are in the table below.`} style={vars({ n: columns.length })} {...handlers}>
        {columns.map((c, i) => (
          <span key={c.label} className={cx(styles.column, i === at && styles.on)}>
            {c.parts.map((v, s) => v > 0 && <i key={series[s]!.name} className={series[s]!.tone} style={vars({ h: v / max })} />)}
          </span>
        ))}
      </div>
      <Axis labels={columns.map((c) => c.label)} />
      <Table head={["when", ...series.map((s) => s.name)]} rows={columns.map((c) => [c.label, ...c.parts])} />
    </>
  );
}

/** Which of `count` slots the pointer is over, from left to right. Null when it isn't (a mouse that left). */
function usePointer(count: number) {
  const [index, setIndex] = useState<number | null>(null);
  const point = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      const box = e.currentTarget.getBoundingClientRect();
      const i = Math.floor(((e.clientX - box.left) / box.width) * count);
      setIndex(Math.min(count - 1, Math.max(0, i)));
    },
    [count],
  );
  return [
    { index },
    { onPointerDown: point, onPointerMove: point, onPointerLeave: (e: PointerEvent<HTMLElement>) => e.pointerType === "mouse" && setIndex(null) },
  ] as const;
}

function Axis({ labels }: { labels: string[] }) {
  return (
    <p className={styles.axis} aria-hidden="true">
      <span>{labels[0]}</span>
      <span>{labels[Math.floor(labels.length / 2)]}</span>
      <span>{labels.at(-1)}</span>
    </p>
  );
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className={styles.more}>
      <summary>all the numbers</summary>
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([first, ...rest]) => (
            <tr key={String(first)}>
              <th scope="row">{first}</th>
              {rest.map((v, i) => (
                <td key={head[i + 1]}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

const TOP = 6;

/** Most people first. The bar is people, because one person can open a page ten times. */
function Bars({ list, name, none, before }: { list: Tally[]; name: (n: string) => string; none: string; before?: (n: string) => number }) {
  if (list.length === 0) return <p className={styles.none}>{none}</p>;
  const sorted = [...list].sort((a, b) => b.people - a.people || b.times - a.times);
  const max = Math.max(1, sorted[0]!.people);
  const rows = (part: Tally[]) => (
    <ul className={styles.bars}>
      {part.map((t) => {
        const moved = before && change(t.people, before(t.name));
        return (
          <li key={t.name} style={vars({ w: t.people / max })}>
            <span>{name(t.name)}</span>
            <span>
              <b>{t.people}</b> {t.times !== t.people && <small>{plural(t.times, "time")}</small>}
              {moved && <small className={styles.moved}> {moved}</small>}
            </span>
          </li>
        );
      })}
    </ul>
  );
  return (
    <>
      {rows(sorted.slice(0, TOP))}
      {sorted.length > TOP && (
        <details className={styles.more}>
          <summary>{sorted.length - TOP} more</summary>
          {rows(sorted.slice(TOP))}
        </details>
      )}
    </>
  );
}

/** Any one counted thing as a line over the days. People per day; the readout also says how many times. */
function Trend({ n, days, read, again }: { n: NumbersResponse; days: number; read: ReadTrend; again: number }) {
  const groups: [string, string, Tally[], (s: string) => string][] = [
    ["pages", "page", n.pages, pageName],
    ["what they did", "did", n.actions, actionName],
    ["subjects", "subject", n.subjects, subjectName],
    ["where they came from", "from", n.sources, sourceName],
    ["what broke", "error", n.errors, errorName],
  ];
  const first = groups.find((g) => g[2].length > 0);
  const [what, setWhat] = useState(first ? `${first[1]}:${[...first[2]].sort((a, b) => b.people - a.people)[0]!.name}` : "visit:new");
  const [line, setLine] = useState<TrendResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const ask = useRef(read);
  ask.current = read;

  useEffect(() => {
    let left = false;
    setFailed(false);
    ask.current(what, days).then(
      (is) => !left && setLine(is),
      () => !left && setFailed(true),
    );
    return () => {
      left = true;
    };
  }, [what, days, again]);

  return (
    <>
      <label className={styles.pick}>
        <span>follow</span>
        <select value={what} onChange={(e) => setWhat(e.target.value)}>
          <optgroup label="visitors">
            <option value="visit:new">new visitors</option>
            <option value="visit:back">visitors who came back</option>
          </optgroup>
          {groups.map(
            ([label, kind, list, name]) =>
              list.length > 0 && (
                <optgroup key={kind} label={label}>
                  {list.map((t) => (
                    <option key={t.name} value={`${kind}:${t.name}`}>
                      {name(t.name)}
                    </option>
                  ))}
                </optgroup>
              ),
          )}
        </select>
      </label>
      {failed && <p className={styles.none}>that line didn't load. tap refresh.</p>}
      {line && !failed && <Line trend={line} busy={line.what !== what || line.days.length !== days} />}
    </>
  );
}

/** A 2 px line with a crosshair. Drawn stretched to the box; the dot is placed on top in CSS, so it stays round. */
function Line({ trend, busy }: { trend: TrendResponse; busy: boolean }) {
  const list = trend.days;
  const max = Math.max(1, ...list.map((d) => d.people));
  const [over, handlers] = usePointer(list.length);
  const best = list.reduce((b, d, i) => (d.people > list[b]!.people ? i : b), 0);
  const at = over.index ?? best;
  const shown = list[at]!;
  const x = (i: number) => (list.length === 1 ? 0.5 : i / (list.length - 1));
  const y = (v: number) => 1 - v / max;
  const total = list.reduce((s, d) => s + d.people, 0);
  return (
    <div className={cx(busy && styles.old)} aria-busy={busy}>
      <p className={styles.readout}>
        <span>{over.index === null ? `most: ${shortDay(shown.day)}` : shortDay(shown.day)}</span>
        <span>
          <i className={styles.violet} aria-hidden="true" />
          <b>{shown.people}</b> {shown.people === 1 ? "person" : "people"}
        </span>
        <span>{plural(shown.times, "time")}</span>
      </p>
      <div
        className={styles.line}
        role="img"
        aria-label={`Day by day, ${total} in all, most on ${shortDay(list[best]!.day)}. The numbers are in the table below.`}
        {...handlers}
      >
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
          <line x1={x(at)} x2={x(at)} y1={0} y2={1} className={styles.cross} vectorEffect="non-scaling-stroke" />
          <polyline points={list.map((d, i) => `${x(i)},${y(d.people)}`).join(" ")} className={styles.path} vectorEffect="non-scaling-stroke" />
        </svg>
        <i className={styles.dot} style={vars({ x: x(at), y: y(shown.people) })} aria-hidden="true" />
      </div>
      <Axis labels={list.map((d) => shortDay(d.day))} />
      <Table head={["day", "people", "times"]} rows={list.map((d) => [shortDay(d.day), d.people, d.times])} />
    </div>
  );
}

function Errors({ list, before }: { list: Tally[]; before: (n: string) => number }) {
  if (list.length === 0) return <p className={styles.none}>nothing broke in this time. W.</p>;
  return (
    <ul className={styles.list}>
      {[...list]
        .sort((a, b) => b.times - a.times)
        .map((t) => {
          const moved = change(t.people, before(t.name));
          return (
            <li key={t.name}>
              <span>
                <b>{errorName(t.name)}</b>
                <small>{BROKE[t.name as ErrorName]?.[1]}</small>
              </span>
              <span>
                <b>{t.times}</b> {moved && <small className={styles.moved}>{moved}</small>}
              </span>
            </li>
          );
        })}
    </ul>
  );
}

const STAY_TONES = [
  ["short", "under 10 s", styles.red],
  ["mid", "under a minute", styles.grey],
  ["long", "longer", styles.violet],
] as const;
const STAY_TOP = 8;

/** Per page, how the visits split by time. Red = left quickly, violet = stayed. */
function Stays({ list }: { list: NumbersResponse["stays"] }) {
  if (list.length === 0) return <p className={styles.none}>no time on a page counted yet.</p>;
  const sum = (r: NumbersResponse["stays"][number]) => r.short + r.mid + r.long;
  return (
    <>
      <p className={styles.legend}>
        {STAY_TONES.map(([band, label, tone]) => (
          <span key={band}>
            <i className={tone} aria-hidden="true" /> {label}
          </span>
        ))}
      </p>
      <ul className={styles.stays}>
        {list.slice(0, STAY_TOP).map((r) => (
          <li key={r.page}>
            <span>{pageName(r.page)}</span>
            <span className={styles.split} aria-hidden="true">
              {STAY_TONES.map(([band, , tone]) => r[band] > 0 && <i key={band} className={tone} style={vars({ w: r[band] / sum(r) })} />)}
            </span>
            <span>
              <b>{pct(r.long / sum(r))}</b> <small>stayed over a minute, of {sum(r)}</small>
            </span>
          </li>
        ))}
      </ul>
      <Table head={["page", "under 10 s", "under a minute", "longer"]} rows={list.map((r) => [pageName(r.page), r.short, r.mid, r.long])} />
    </>
  );
}

function Speed({ speed }: { speed: NumbersResponse["speed"] }) {
  const screens: [Screen, string][] = [
    ["phone", "phone"],
    ["pc", "PC"],
  ];
  const sum = (s: Screen) => SPEEDS.reduce((a, b) => a + speed[s][b], 0);
  if (sum("phone") + sum("pc") === 0) return <p className={styles.none}>no page loads timed yet.</p>;
  return (
    <>
      {screens.map(
        ([s, label]) =>
          sum(s) > 0 && (
            <div key={s} className={styles.speed}>
              <h3>
                {label}: {pct((speed[s].fast + speed[s].ok) / sum(s))} under 3 s
              </h3>
              <ul className={styles.bars}>
                {SPEEDS.map((band) => (
                  <li key={band} style={vars({ w: speed[s][band] / sum(s) })}>
                    <span>{SPEED[band]}</span>
                    <span>
                      <b>{speed[s][band]}</b>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ),
      )}
      <p className={styles.hint}>From the tap on the link until the app shows. Over 10 s is usually the server waking up after a quiet spell.</p>
    </>
  );
}

function AppTotals({ list, days }: { list: NumbersResponse["app"]; days: number }) {
  return (
    <dl className={styles.totals}>
      {list.map((a) => (
        <div key={a.name}>
          <dt>{APP[a.name]}</dt>
          <dd>
            <b>{a.total}</b>
            {a.recent !== null && <span>{a.recent > 0 ? `+${a.recent} in ${days} days` : `none in ${days} days`}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The paths that matter, step by step. A share is of the step before it. */
function Journeys({ n }: { n: NumbersResponse }) {
  const people = (list: Tally[], ...names: string[]) => list.filter((t) => names.includes(t.name)).reduce((sum, t) => sum + t.people, 0);
  const page = (...names: PageName[]) => people(n.pages, ...names);
  const did = (...names: ActionName[]) => people(n.actions, ...names);
  const visitors = n.days.reduce((sum, d) => sum + d.new + d.back, 0);
  const paths: { title: string; steps: [string, number][] }[] = [
    { title: "mock paper", steps: [["came", visitors], ["opened a mock", page("mock")], ["started it", did("start-mock")], ["finished it", did("finish-mock")]] },
    { title: "practice", steps: [["came", visitors], ["opened practice", page("practice")], ["rated a question", did("rate-question")]] },
    { title: "add a paper", steps: [["came", visitors], ["opened the page", page("add-paper")], ["sent a paper", did("send-paper")]] },
    { title: "focus", steps: [["came", visitors], ["opened focus", page("focus")], ["started the timer", did("start-focus")]] },
    { title: "squad", steps: [["came", visitors], ["opened squad", page("squad", "join-squad")], ["made or joined one", did("make-squad", "join-squad")]] },
    { title: "log in", steps: [["came", visitors], ["opened the page", page("login")], ["tapped log in", did("login")]] },
  ];
  return (
    <div className={styles.paths}>
      {paths.map(({ title, steps }) => (
        <div key={title}>
          <h3>{title}</h3>
          <ol>
            {steps.map(([label, count], i) => {
              const before = steps[i - 1]?.[1] ?? 0;
              return (
                <li key={label} style={vars({ w: Math.min(1, count / Math.max(1, visitors)) })}>
                  <span>{label}</span>
                  <span>
                    <b>{count}</b> {i > 0 && before > 0 && count <= before && <small>{pct(count / before)}</small>}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}
