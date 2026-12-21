// The way back and the way on. Back always says where it goes, and always goes to the same place:
// the page above this one, not whatever was open before.

import { Link } from "react-router";
import { ChevronLeft, ChevronRight } from "../Icons";
import { cx } from "../stamp/style";
import styles from "./Steps.module.css";

export type Step = { to: string; label: string };

export const Back = ({ to, label, className }: Step & { className?: string }) => (
  <Link to={to} className={cx(styles.back, className)}>
    <ChevronLeft size={20} />
    <span>
      <span className="dq-sr">back to </span>
      {label}
    </span>
  </Link>
);

/** Where a student is on the way to a first radar: log in, add the subject, add its first paper. */
const WAY = ["your course", "add your subject", "add its first paper"];
export const Progress = ({ at }: { at: 1 | 2 | 3 }) => (
  <p className={styles.progress}>
    step {at} of {WAY.length} · {WAY[at - 1]}
  </p>
);

/** The end of a page: the one before it and the one after it. */
export function Steps({ label, back, next, className }: { label: string; back?: Step | undefined; next?: Step | undefined; className?: string | undefined }) {
  return (
    <nav aria-label={label} className={cx(styles.steps, className)}>
      {back && (
        <Link to={back.to}>
          <ChevronLeft size={20} />
          <span>
            <small>back</small>
            {back.label}
          </span>
        </Link>
      )}
      {next && (
        <Link to={next.to} className={styles.next}>
          <span>
            <small>next</small>
            {next.label}
          </span>
          <ChevronRight size={20} />
        </Link>
      )}
    </nav>
  );
}
