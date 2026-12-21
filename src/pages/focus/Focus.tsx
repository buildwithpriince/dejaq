// /focus: the timer, phone-down mode and breaks (SPEC §6 "Focus timer").

import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { FOCUS_MAX_PER_DAY, STREAK_MINUTES } from "@shared/aura";
import { BREAK_AFTER_MINUTES, BREAK_MS } from "@shared/focus";
import { FlapDigit } from "../../components/stamp";
import { cx } from "../../components/stamp/style";
import { plural } from "../../lib/format";
import { clock, startFocus, stopFocus, useFocus } from "../../lib/focus";
import { useMe } from "../../lib/me";
import { useMySubjects } from "../../lib/mine";
import { useSubjects } from "../../lib/subjects";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import { PhoneDown } from "./PhoneDown";
import styles from "./Focus.module.css";

export default function Focus() {
  const { run, busy, problem, capped } = useFocus();
  const { state } = useLocation();
  const navigate = useNavigate();
  const subjects = useSubjects();
  const { list } = useMySubjects();
  const [me, reload] = useMe();
  const [picked, setPicked] = useState<string | null>(() => (state as { subject?: string } | null)?.subject ?? null);
  const [down, setDown] = useState(false);
  const goUp = useCallback(() => setDown(false), []);

  const focusing = run?.kind === "focus";
  const onBreak = run?.kind === "break";
  const subject = focusing ? run.subject : picked;
  // Yours, and the one you came from or that is running when it isn't on your list.
  const other = subjects.state === "ready" && !list.some((s) => s.code === subject) ? subjects.data.find((s) => s.code === subject && s.status === "open") : undefined;
  const choices = other ? [...list, other] : list;
  const name = choices.find((s) => s.code === subject)?.shortName;

  // The server's numbers from when they were loaded, plus the whole minutes since then.
  const minutes = focusing ? Math.floor(run.shownMs / 60_000) : 0;
  const latest = useRef(0);
  latest.current = minutes;
  const [atLoad, setAtLoad] = useState(0);
  useEffect(() => setAtLoad(latest.current), [me]);
  const loadedFor = useRef(run?.id);
  useEffect(() => {
    if (loadedFor.current === run?.id) return;
    loadedFor.current = run?.id;
    reload();
  }, [run?.id, reload]);
  const fresh = Math.max(0, minutes - atLoad);
  const mine = me.state === "ready" ? me.data : null;
  const today = mine && Math.min(FOCUS_MAX_PER_DAY, mine.focus.today + fresh);
  const toBreak = mine && Math.max(0, BREAK_AFTER_MINUTES - mine.focus.sinceBreak - fresh);

  const pick = (code: string | null) => {
    setPicked(code);
    if (focusing) void startFocus({ kind: "focus", subject: code });
  };
  const phoneDown = () => {
    setDown(true);
    document.documentElement.requestFullscreen?.().catch(() => undefined); // only allowed inside the tap
    void startFocus({ kind: "focus", subject, phoneDown: true }).then((ok) => !ok && setDown(false));
  };

  const left = onBreak ? Math.max(0, BREAK_MS - run.shownMs) : 0;
  const shown = clock(onBreak ? left : focusing ? run.shownMs : 0);

  return (
    <main className={cx(you.page, styles.page)} data-mode={run?.kind ?? "idle"}>
      <PageTop />
      <div className={styles.head}>
        <h1 className={cx(you.title, styles.title)}>
          {onBreak ? "touch grass" : focusing ? "locked in" : "lock in"}
          <span>.</span>
        </h1>
        <p className={cx(you.lead, styles.lead)}>
          {!onBreak
            ? "1 minute = 1 aura. It counts while déjà q is on your screen, so study in here or put the phone face-down."
            : left > 0
              ? "15 minutes, then back. End it yourself before the clock runs out and it counts for a stamp."
              : "break's over. back to it."}
        </p>
      </div>

      <section className={styles.board} aria-label="Timer">
        <p className={styles.label}>
          <span className={run ? styles.on : undefined}>{onBreak ? "ON BREAK" : focusing ? "IN FLIGHT" : "AT THE GATE"}</span>
          {!onBreak && <span>{name ?? "anything"}</span>}
        </p>
        <FlapDigit value={shown} label={onBreak ? `${shown} left` : `${shown} on the timer`} className={cx(styles.clock, shown.length > 7 && styles.long)} />
        <p className={styles.today}>
          <span>{today === null ? "…" : `${today} min today`}</span>
          <span>{mine && (mine.streak > 0 ? `${plural(mine.streak, "day")} streak` : `${STREAK_MINUTES} min = a streak day`)}</span>
        </p>
      </section>

      {(problem || capped) && (
        <p className={cx(you.problem, styles.problem)} role="status">
          {problem || `${FOCUS_MAX_PER_DAY} minutes counted today, that's the max. go sleep.`}
        </p>
      )}

      <div className={styles.controls}>
        {!onBreak && (
          <fieldset className={styles.subjects}>
            <legend>what are you on?</legend>
            {[...choices.map((s) => ({ code: s.code as string | null, label: s.shortName })), { code: null, label: "something else" }].map((s) => (
              <label key={s.code ?? ""} className={subject === s.code ? styles.picked : undefined}>
                <input type="radio" name="subject" checked={subject === s.code} onChange={() => pick(s.code)} />
                <span>{s.label}</span>
              </label>
            ))}
            <Link to="/subjects" className={styles.more}>
              {list.length > 0 ? "edit list" : "add a subject"}
            </Link>
          </fieldset>
        )}
        <div className={styles.buttons}>
          {focusing ? (
            <button type="button" className={you.primary} aria-disabled={busy} onClick={() => !busy && void stopFocus()}>
              I'm done
            </button>
          ) : (
            <button type="button" className={you.primary} aria-disabled={busy} onClick={() => !busy && void startFocus({ kind: "focus", subject: picked })}>
              {onBreak ? "back to it" : "lock in"}
            </button>
          )}
          {onBreak && left > 0 && (
            <Link to="/break" className={styles.second}>
              paper toss
            </Link>
          )}
          {onBreak ? (
            <button type="button" className={styles.second} aria-disabled={busy} onClick={() => !busy && void stopFocus()}>
              done for today
            </button>
          ) : (
            <>
              <button type="button" className={styles.second} onClick={phoneDown}>
                phone-down
              </button>
              <button
                type="button"
                className={styles.second}
                aria-disabled={toBreak !== 0 || busy}
                onClick={() => toBreak === 0 && !busy && void startFocus({ kind: "break" }).then((ok) => ok && navigate("/break"))}
              >
                {toBreak === 0 ? "15 min break" : `break in ${toBreak ?? BREAK_AFTER_MINUTES} min`}
              </button>
            </>
          )}
        </div>
      </div>

      {down && <PhoneDown shownMs={focusing ? run.shownMs : 0} subject={name} running={focusing || busy} onExit={goUp} />}
    </main>
  );
}
