// /break: 15 minutes of Paper Toss, earned by 45 focus minutes (SPEC §6 "Break").

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { BREAK_AFTER_MINUTES, BREAK_MS } from "@shared/focus";
import { cx } from "../../components/stamp/style";
import { clock, startFocus, stopFocus, useFocus } from "../../lib/focus";
import { useMe } from "../../lib/me";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import { Toss } from "./Toss";
import styles from "./Break.module.css";

export default function Break() {
  const { run, busy, problem } = useFocus();
  const navigate = useNavigate();
  const [me, reload] = useMe();
  const [ending, setEnding] = useState(false);
  const onBreak = run?.kind === "break";
  const left = onBreak ? Math.max(0, BREAK_MS - run.shownMs) : 0;
  const over = onBreak && left === 0;
  const toBreak = me.state === "ready" ? Math.max(0, BREAK_AFTER_MINUTES - me.data.focus.sinceBreak) : null;
  // The minutes counted by a timer that was just stopped.
  useEffect(() => {
    if (!onBreak) reload();
  }, [onBreak, reload]);

  const end = () => {
    if (ending) return;
    setEnding(true);
    void stopFocus().then(() => navigate("/focus"));
  };

  if (!onBreak && !ending)
    return (
      <main className={cx(you.page, styles.page)}>
        <PageTop>
          <Link to="/focus" className={you.textLink}>
            focus
          </Link>
        </PageTop>
        <p className={styles.kicker}>BRAIN BREAK</p>
        <h1 className={styles.title}>paper toss</h1>
        <p className={you.lead}>
          {toBreak === 0
            ? "you earned it. 15 minutes, then back."
            : `breaks are earned. ${toBreak ?? BREAK_AFTER_MINUTES} more focus min and the bin opens.`}
        </p>
        {problem && (
          <p className={you.problem} role="status">
            {problem}
          </p>
        )}
        <div className={styles.foot}>
          {toBreak === 0 ? (
            <button type="button" className={you.primary} aria-disabled={busy} onClick={() => !busy && void startFocus({ kind: "break" })}>
              start 15 min break
            </button>
          ) : (
            <Link to="/focus" className={you.primary}>
              go lock in
            </Link>
          )}
          <p className={styles.rule}>breaks unlock after 45 min of focus · game stops at 15 min</p>
        </div>
      </main>
    );

  return (
    <main className={cx(you.page, styles.page, styles.playing)}>
      <PageTop>
        <span className={styles.pill}>{over ? "break's over" : `break · ${clock(left).slice(2)} left`}</span>
      </PageTop>
      <Toss over={over} />
      <div className={styles.foot}>
        {over && (
          <p className={styles.over} role="alert">
            break's over, lock back in
          </p>
        )}
        <button type="button" className={you.primary} aria-disabled={ending} onClick={end}>
          end break, lock back in
        </button>
        <p className={styles.rule}>breaks unlock after 45 min of focus · game stops at 15 min</p>
      </div>
    </main>
  );
}
