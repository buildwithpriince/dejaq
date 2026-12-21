// The owner's numbers on /admin: totals per day and hour, never who (shared/numbers.ts).

import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { CATALOG } from "@shared/catalog";
import { NUMBERS_DAYS, type ActionName, type NumbersResponse, type PageName, type Tally } from "@shared/numbers";
import { cx, vars } from "../../components/stamp/style";
import { pct, plural } from "../../lib/format";
import styles from "./Numbers.module.css";

const PAGE: Partial<Record<PageName, string>> = {
  radar: "subject",
  papers: "own papers",
  "add-paper": "add a paper",
  subjects: "your subjects",
  "new-subject": "new subject",
  break: "brain break",
  "join-squad": "squad invite",
  stamps: "my stamps",
  login: "log in",
  invite: "opened an invite",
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
const pageName = (name: string) => PAGE[name as PageName] ?? name.replaceAll("-", " ");
const actionName = (name: string) => DID[name as ActionName] ?? name;
const subjectName = (code: string) => (code === "own" ? "subjects students added" : (CATALOG.find((c) => c.code === code)?.shortName ?? code));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "22 Dec" from the IST day "2026-12-22". */
const shortDay = (day: string) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const clockHour = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

type Column = { label: string; parts: number[] };
type Series = { name: string; tone: string | undefined };

export function Numbers({ read }: { read: (days: number) => Promise<NumbersResponse> }) {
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
          <Board n={data.is} />
        </div>
      )}
      <p className={styles.note}>Totals only, nobody can be looked up. Browsers that ask not to be tracked are missing, and this browser isn't counted anymore.</p>
    </>
  );
}

function Board({ n }: { n: NumbersResponse }) {
  const fresh = n.days.reduce((sum, d) => sum + d.new, 0);
  const back = n.days.reduce((sum, d) => sum + d.back, 0);
  const all = fresh + back;
  const today = n.days.at(-1)!;
  if (all === 0 && n.pages.length === 0) return <p className={styles.empty}>no visits counted in this time yet.</p>;
  const busiest = n.hours.indexOf(Math.max(...n.hours));
  return (
    <>
      <dl className={styles.tiles}>
        <Tile value={all} label="visitors" more="each person once a day" />
        <Tile value={today.new + today.back} label="today" more={`${today.new} new, ${today.back} back`} />
        <Tile value={all ? pct(back / all) : "0%"} label="came back" more={`${back} of ${all}`} />
        <Tile value={all ? pct(n.screens.phone / all) : "0%"} label="on a phone" more={`${n.screens.phone} phone, ${n.screens.pc} PC`} />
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

      <Panel title="where people stop" wide>
        <Journeys n={n} />
      </Panel>

      <Panel title="busiest hours">
        <Columns
          what={`Pages opened per hour, most at ${clockHour(busiest)}`}
          series={[{ name: "pages opened", tone: styles.violet }]}
          columns={n.hours.map((times, h) => ({ label: clockHour(h), parts: [times] }))}
        />
      </Panel>

      <Panel title="subjects">
        <Bars list={n.subjects} name={subjectName} none="nobody opened a subject yet." />
      </Panel>
      <Panel title="pages">
        <Bars list={n.pages} name={pageName} none="no pages yet." />
      </Panel>
      <Panel title="what they did">
        <Bars list={n.actions} name={actionName} none="nobody did anything yet." />
      </Panel>
    </>
  );
}

function Tile({ value, label, more }: { value: number | string; label: string; more: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <b>{value}</b>
        <span>{more}</span>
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
  const [over, setOver] = useState<number | null>(null);
  const at = over !== null && over < columns.length ? over : highest;
  const shown = columns[at]!;
  const point = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const box = e.currentTarget.getBoundingClientRect();
      const i = Math.floor(((e.clientX - box.left) / box.width) * columns.length);
      setOver(Math.min(columns.length - 1, Math.max(0, i)));
    },
    [columns.length],
  );
  return (
    <>
      <p className={styles.readout}>
        <span>{over === null ? `most: ${shown.label}` : shown.label}</span>
        {series.map((s, i) => (
          <span key={s.name}>
            <i className={s.tone} aria-hidden="true" />
            <b>{shown.parts[i]}</b> {s.name}
          </span>
        ))}
      </p>
      <div
        className={styles.columns}
        role="img"
        aria-label={`${what}. The numbers are in the table below.`}
        style={vars({ n: columns.length })}
        onPointerDown={point}
        onPointerMove={point}
        onPointerLeave={(e) => e.pointerType === "mouse" && setOver(null)}
      >
        {columns.map((c, i) => (
          <span key={c.label} className={cx(styles.column, i === at && styles.on)}>
            {c.parts.map((v, s) => v > 0 && <i key={series[s]!.name} className={series[s]!.tone} style={vars({ h: v / max })} />)}
          </span>
        ))}
      </div>
      <p className={styles.axis} aria-hidden="true">
        <span>{columns[0]!.label}</span>
        <span>{columns[Math.floor(columns.length / 2)]!.label}</span>
        <span>{columns.at(-1)!.label}</span>
      </p>
      <details className={styles.more}>
        <summary>all the numbers</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">when</th>
              {series.map((s) => (
                <th key={s.name} scope="col">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {columns.map((c) => (
              <tr key={c.label}>
                <th scope="row">{c.label}</th>
                {c.parts.map((v, i) => (
                  <td key={series[i]!.name}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

const TOP = 6;

/** Most people first. The bar is people, because one person can open a page ten times. */
function Bars({ list, name, none }: { list: Tally[]; name: (n: string) => string; none: string }) {
  if (list.length === 0) return <p className={styles.none}>{none}</p>;
  const sorted = [...list].sort((a, b) => b.people - a.people || b.times - a.times);
  const max = Math.max(1, sorted[0]!.people);
  const rows = (part: Tally[]) => (
    <ul className={styles.bars}>
      {part.map((t) => (
        <li key={t.name} style={vars({ w: t.people / max })}>
          <span>{name(t.name)}</span>
          <span>
            <b>{t.people}</b> {t.times !== t.people && <small>{plural(t.times, "time")}</small>}
          </span>
        </li>
      ))}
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
