// A repeated question on a PC: a colour panel with the path of the q through the years,
// the same drawing as on the landing page. Phones use OffenderSlip.

import type { ReactNode } from "react";
import type { RepeatOffender } from "@shared/radar";
import { cx, vars } from "../../components/stamp/style";
import { marks, yy } from "../../lib/format";
import styles from "./OffenderCard.module.css";

type Props = { o: RepeatOffender; years: number[]; className?: string | undefined; children?: ReactNode };

export function OffenderCard({ o, years, className, children }: Props) {
  return (
    <article className={cx(styles.card, className)}>
      <p className={styles.count}>
        asked in {o.count} of {years.length} papers
      </p>
      <h2 className={styles.text}>{o.latestText}</h2>
      <p className={styles.meta}>
        {o.topic.toLowerCase()}, {marks(o.marks)} marks in total
      </p>
      <YearPath years={years} asked={o.years} />
      {children}
    </article>
  );
}

const STEP = 100;
const GROUND = 66;

/** A q on every year the question was asked, joined by its bounces. */
export function YearPath({ years, asked }: { years: number[]; asked: number[] }) {
  const at = years.map((year, i) => ({ year, x: STEP / 2 + i * STEP, i }));
  const on = at.filter((p) => asked.includes(p.year));
  let d = "";
  on.forEach((p, n) => {
    const before = on[n - 1];
    d += before ? `Q${(before.x + p.x) / 2} ${GROUND - 78 - (p.i - before.i) * 14} ${p.x} ${GROUND}` : `M${p.x} ${GROUND}`;
  });
  return (
    <svg
      className={styles.path}
      viewBox={`26 0 ${years.length * STEP - 52} 116`}
      role="img"
      aria-label={`Asked in ${on.map((p) => p.year).join(", ")}`}
    >
      {at.map((p) => (
        <g key={p.year}>
          {!asked.includes(p.year) && <circle className={styles.miss} cx={p.x} cy={GROUND} r="11" />}
          <text className={styles.year} x={p.x} y="111">
            {yy(p.year)}
          </text>
        </g>
      ))}
      <path className={styles.outline} pathLength="1" d={d} />
      <path className={styles.line} pathLength="1" d={d} />
      {on.map((p, n) => (
        <g key={p.year} className={styles.q} style={vars({ n })}>
          <circle cx={p.x} cy={GROUND} r="22" />
          <text x={p.x} y={GROUND + 8}>
            q
          </text>
        </g>
      ))}
    </svg>
  );
}
