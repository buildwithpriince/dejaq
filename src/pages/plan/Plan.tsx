// /s/<code>/plan: the exam countdown. Pick the exam date and the syllabus is spread over the days left,
// the topics asked most often first and the never-asked ones last, with the day before for a mock.
// It is kept on our server with the student's device (/api/plans), so it follows their account.

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { z } from "zod";
import { addDays, buildPlan, daysBetween, isDay, PLAN_MAX_DAYS, rankTopics, SavedPlanSchema, type PlanDay, type PlanTopic, type SavedPlan } from "@shared/plan";
import { istDay } from "@shared/time";
import { Disclaimer } from "../../components/Disclaimer";
import { CheckIcon, ChevronLeft } from "../../components/Icons";
import { ThemeToggle } from "../../components/ThemeToggle";
import { cx, vars } from "../../components/stamp/style";
import { marks, pct, plural } from "../../lib/format";
import { ensureSession, putMine, send } from "../../lib/session";
import { HttpError, useSubjectPage } from "../../lib/subjects";
import { PC, useMedia } from "../../lib/useMedia";
import NotFound from "../NotFound";
import styles from "./Plan.module.css";
import { useSubjectBase, useSubjectCode } from "../../lib/subjectCode";

// This browser keeps a copy (synced = the server has it too), so the page opens at once and works offline.
const Local = SavedPlanSchema.extend({ synced: z.boolean().optional() });
type Saved = SavedPlan;
const keyOf = (code: string) => `dq-plan-${code}`;

function load(code: string): z.infer<typeof Local> | null {
  try {
    return Local.safeParse(JSON.parse(localStorage.getItem(keyOf(code)) ?? "null")).data ?? null;
  } catch {
    return null;
  }
}

function keep(code: string, plan: Saved | null, synced = false): void {
  try {
    if (plan) localStorage.setItem(keyOf(code), JSON.stringify({ ...plan, synced }));
    else localStorage.removeItem(keyOf(code));
  } catch {
    // storage full or blocked: the server still has it
  }
}

const plain = ({ exam, made, skip, done }: Saved): Saved => ({ exam, made, skip, done });
const url = (code: string) => `/api/plans/${code}`;

async function upload(code: string, plan: Saved): Promise<void> {
  try {
    await putMine<void>(url(code), plain(plan));
    keep(code, plan, true);
  } catch {
    // offline or refused: the copy here stays unsynced and goes up on the next visit
  }
}

/**
 * The plan of one subject. It lives on our server with this student's device, so every browser they
 * log in on shows the same one; a copy made before it reached the server goes up on the next visit.
 */
function useSaved(code: string | undefined) {
  const [saved, setSaved] = useState<Saved | null>(() => (code ? load(code) : null));
  useEffect(() => {
    if (!code) return;
    setSaved(load(code));
    let live = true;
    send<unknown>("GET", url(code)).then(
      (data) => {
        const plan = SavedPlanSchema.safeParse(data).data;
        if (!live || !plan) return;
        setSaved(plan);
        keep(code, plan, true);
      },
      (err: unknown) => {
        if (!live || !(err instanceof HttpError) || (err.status !== 404 && err.status !== 401)) return;
        const here = load(code);
        if (here && !here.synced) void upload(code, here);
        else if (here) {
          // Removed in another browser.
          keep(code, null);
          setSaved(null);
        }
      },
    );
    return () => {
      live = false;
    };
  }, [code]);
  const save = (next: Saved | null) => {
    setSaved(next);
    if (!code) return;
    keep(code, next);
    if (next) void upload(code, next);
    else void ensureSession().then(() => send<void>("DELETE", url(code)).catch(() => undefined), () => undefined);
  };
  return [saved, save] as const;
}

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Mon 29 Dec" from "2026-12-29". */
function dayName(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return `${WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS[m - 1]}`;
}

const KIND: Record<PlanDay["kind"], string> = { learn: "learn", revise: "go over it all", mock: "mock paper day", exam: "exam day" };

export default function Plan() {
  const code = useSubjectCode();
  const base = useSubjectBase();
  const { entry, view } = useSubjectPage(code);
  const [saved, save] = useSaved(entry?.code);
  const [editing, setEditing] = useState(false);
  const pc = useMedia(PC);
  const today = istDay();

  useEffect(() => {
    if (entry) document.title = `${entry.name} · exam countdown · déjà q`;
  }, [entry]);

  if (!entry) return <NotFound />;
  const radarPath = base;

  return (
    <main className={styles.page}>
      <div className={styles.topBar}>
        <Link to={radarPath} aria-label="Back to radar" className={styles.back}>
          <ChevronLeft />
          {pc && "back to radar"}
        </Link>
        <span className={styles.topEnd}>
          <span className={styles.kicker}>{entry.shortName} · exam countdown</span>
          <ThemeToggle />
        </span>
      </div>
      <h1 className={styles.title}>
        the countdown<span className={styles.accent}>.</span>
      </h1>

      {view.state === "loading" && <p className={styles.status}>reading the pattern…</p>}
      {view.state === "error" && <p className={styles.status}>this subject didn't load. head back and try again.</p>}
      {view.state === "ready" &&
        (!saved || editing ? (
          <PickDate
            today={today}
            exam={saved?.exam}
            topics={rankTopics(view.data.radar).length}
            onPick={(exam) => {
              save({ exam, made: today, skip: [], done: saved?.done ?? [] });
              setEditing(false);
            }}
            onCancel={saved ? () => setEditing(false) : undefined}
          />
        ) : (
          <Countdown
            saved={saved}
            today={today}
            all={rankTopics(view.data.radar)}
            plan={buildPlan(view.data.radar, saved.made, saved.exam, saved.skip)}
            radarPath={radarPath}
            onTick={(key, on) => save({ ...saved, done: on ? [...new Set([...saved.done, key])] : saved.done.filter((k) => k !== key) })}
            onRemake={() => save({ ...saved, made: today, skip: saved.done })}
            onEdit={() => setEditing(true)}
            onClear={() => save(null)}
          />
        ))}

      <Disclaimer className={styles.disclaimer} />
    </main>
  );
}

function PickDate({
  today,
  exam,
  topics,
  onPick,
  onCancel,
}: {
  today: string;
  exam: string | undefined;
  topics: number;
  onPick: (exam: string) => void;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState(exam && exam >= today ? exam : "");
  const [said, setSaid] = useState("");
  const last = addDays(today, PLAN_MAX_DAYS);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!isDay(value)) return setSaid("pick the day of your exam.");
    if (value < today) return setSaid("that day is already gone. pick the exam that's coming.");
    if (value > last) return setSaid(`that's more than ${PLAN_MAX_DAYS} days away. come back closer to it.`);
    onPick(value);
  };
  return (
    <form className={styles.pick} onSubmit={submit} noValidate>
      <p className={styles.lead}>
        When's the exam? Every one of the {plural(topics, "topic")} gets a day, the ones asked most often first. The day before is for a mock paper.
      </p>
      <label htmlFor="exam-day">exam date</label>
      <input
        id="exam-day"
        type="date"
        value={value}
        min={today}
        max={last}
        onChange={(e) => {
          setValue(e.target.value);
          setSaid("");
        }}
        aria-describedby={said ? "exam-day-said" : undefined}
        aria-invalid={said ? true : undefined}
      />
      {said && (
        <p id="exam-day-said" role="alert" className={styles.said}>
          {said}
        </p>
      )}
      <div className={styles.buttons}>
        <button type="submit" className={styles.primary}>
          make my plan
        </button>
        {onCancel && (
          <button type="button" className={styles.secondary} onClick={onCancel}>
            keep the old date
          </button>
        )}
      </div>
      <p className={styles.small}>Only you can see it. Logged in, it is the same on every device you use.</p>
    </form>
  );
}

function Countdown({
  saved,
  today,
  all,
  plan,
  radarPath,
  onTick,
  onRemake,
  onEdit,
  onClear,
}: {
  saved: Saved;
  today: string;
  all: PlanTopic[];
  plan: PlanDay[];
  radarPath: string;
  onTick: (key: string, on: boolean) => void;
  onRemake: () => void;
  onEdit: () => void;
  onClear: () => void;
}) {
  const left = daysBetween(today, saved.exam);
  const done = useMemo(() => new Set(saved.done), [saved.done]);
  const doneCount = all.filter((t) => done.has(t.key)).length;
  const behind = plan.filter((d) => d.day < today).flatMap((d) => d.topics.filter((t) => !done.has(t.key)));
  const todays = plan.find((d) => d.day === today);
  const coming = plan.filter((d) => d.day > today);

  if (left < 0)
    return (
      <section className={styles.over}>
        <p className={styles.big}>it's done.</p>
        <p className={styles.lead}>
          The exam was on {dayName(saved.exam)}. You got through {doneCount} of {plural(all.length, "topic")}. W either way.
        </p>
        <div className={styles.buttons}>
          <button type="button" className={styles.primary} onClick={onClear}>
            plan the next one
          </button>
        </div>
      </section>
    );

  const headline = left === 0 ? "exam day." : left === 1 ? "tomorrow." : String(left);
  return (
    <div className={styles.board}>
      <section className={styles.hero} aria-label="How long to go">
        <p className={styles.big}>
          {headline}
          {left > 1 && <span> days to go</span>}
        </p>
        <p className={styles.when}>exam on {dayName(saved.exam)}</p>
        <div className={styles.progress} style={vars({ w: all.length ? doneCount / all.length : 0 })}>
          <span>
            <b>{doneCount}</b> of {plural(all.length, "topic")} done
          </span>
          <span>{all.length ? pct(doneCount / all.length) : "0%"}</span>
        </div>
        <div className={styles.buttons}>
          <button type="button" className={styles.secondary} onClick={onEdit}>
            change the date
          </button>
          {behind.length > 0 && (
            <button type="button" className={styles.secondary} onClick={onRemake}>
              spread what's left from today
            </button>
          )}
        </div>
      </section>

      <div className={styles.days}>
        {behind.length > 0 && (
          <section className={cx(styles.day, styles.behind)} aria-labelledby="behind">
            <h2 id="behind">
              catch up <small>{plural(behind.length, "topic")} from earlier days</small>
            </h2>
            <Topics list={behind} done={done} onTick={onTick} />
          </section>
        )}
        {todays && <DayCard day={todays} today done={done} onTick={onTick} radarPath={radarPath} />}
        {coming.length > 0 && (
          <ol className={styles.list} aria-label="The days after today">
            {coming.map((d) => (
              <li key={d.day}>
                <DayCard day={d} done={done} onTick={onTick} radarPath={radarPath} />
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function DayCard({
  day,
  today,
  done,
  onTick,
  radarPath,
}: {
  day: PlanDay;
  today?: boolean;
  done: Set<string>;
  onTick: (key: string, on: boolean) => void;
  radarPath: string;
}) {
  const Heading = today ? "h2" : "h3";
  const go: Partial<Record<PlanDay["kind"], [string, string]>> = {
    learn: [`${radarPath}/practice`, "practise these"],
    revise: [`${radarPath}/repeats`, "go over the repeat offenders"],
    mock: [`${radarPath}/mock`, "sit the mock paper"],
  };
  const link = go[day.kind];
  return (
    <section className={cx(styles.day, today && styles.today, styles[day.kind])}>
      <Heading>
        {today ? "today" : dayName(day.day)} <small>{KIND[day.kind]}</small>
      </Heading>
      {day.kind === "exam" && <p className={styles.note}>{day.topics.length > 0 ? "one quick look at the five asked most, then go. you've got this." : "you've got this."}</p>}
      {day.kind === "revise" && <p className={styles.note}>Everything you've done so far, once more. Start with the questions that keep coming back.</p>}
      {day.kind === "mock" && (
        <p className={styles.note}>{day.topics.length > 0 ? "The night before: sit the mock, then these five." : "A timed mock paper, like the real thing. Then sleep."}</p>
      )}
      {day.topics.length > 0 && <Topics list={day.topics} done={done} onTick={onTick} />}
      {link && (today || day.kind !== "learn") && (
        <Link to={link[0]} className={styles.go}>
          {link[1]}
        </Link>
      )}
    </section>
  );
}

function Topics({ list, done, onTick }: { list: PlanTopic[]; done: Set<string>; onTick: (key: string, on: boolean) => void }) {
  return (
    <ul className={styles.topics}>
      {list.map((t) => {
        const on = done.has(t.key);
        return (
          <li key={t.key}>
            <label className={cx(on && styles.ticked)}>
              <input type="checkbox" checked={on} onChange={(e) => onTick(t.key, e.target.checked)} />
              <span className={styles.box} aria-hidden="true">
                {on && <CheckIcon size={18} />}
              </span>
              <span>
                <b>{t.topic}</b>
                <small>
                  {t.yearsAsked > 0 ? `asked ${t.yearsAsked} of ${t.years} years · ${marks(t.marks)} marks` : "never asked yet. don't skip it"} · {t.unit}
                </small>
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
