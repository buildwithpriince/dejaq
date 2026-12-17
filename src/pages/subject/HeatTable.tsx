// The stamped heatmap: required marks per topic per year. On the radar, and on the
// personal radar with your own paper as one more year.

import { useState } from "react";
import type { Radar, TopicStat } from "@shared/radar";
import { cx, deg, vars } from "../../components/stamp/style";
import { marks, yy } from "../../lib/format";
import styles from "./Subject.module.css";

const COLLAPSED_ROWS = 8;
const LEVELS = [0.4, 0.55, 0.7, 0.85, 1]; // five opacity levels (SPEC §6)
const TILT = [-4, 3, -2, 5, -6, 2, -3, 4, -5, 6];

type Props = {
  radar: Radar;
  /** Columns to show. Default: every year. */
  years?: number[];
  /** Your own paper's year: its topics come first, and it gets its own colour. */
  mine?: number;
};

export function HeatTable({ radar, years = radar.basedOn.years, mine }: Props) {
  const [all, setAll] = useState(false);
  const own = (t: TopicStat) => (mine === undefined ? 0 : (t.heat[mine] ?? 0));
  const rows = [...radar.topics].sort((a, b) => own(b) - own(a) || b.marks - a.marks || b.yearsAsked - a.yearsAsked);
  const shown = all ? rows : mine === undefined ? rows.filter((t) => t.marks > 0).slice(0, COLLAPSED_ROWS) : rows.filter((t) => own(t) > 0);
  const maxCell = Math.max(1, ...radar.topics.flatMap((t) => years.map((y) => t.heat[y] ?? 0)));

  return (
    <>
      <table className={styles.heat} style={vars({ years: years.length })}>
        <caption className="dq-sr">Required marks per topic per year. Darker stamp means more marks.</caption>
        <colgroup>
          <col />
          {years.map((y) => (
            <col key={y} className={styles.yearCol} />
          ))}
          <col className={styles.marksCol} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">
              <span className="dq-sr">Topic</span>
            </th>
            {years.map((y, i) => (
              <th scope="col" key={y}>
                <span className={cx("dq-ink", styles.postmark, y === mine && styles.mine)} style={vars({ rot: deg(TILT[i % TILT.length]) })}>
                  {yy(y)}
                  {y === mine && <span className="dq-sr"> (your paper)</span>}
                </span>
              </th>
            ))}
            <th scope="col" className={styles.marksHead}>
              MARKS
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((t, r) => (
            <HeatRow key={t.topic} t={t} years={years} mine={mine} maxCell={maxCell} row={r} />
          ))}
        </tbody>
      </table>

      {rows.length > COLLAPSED_ROWS && (
        <button type="button" className={styles.more} onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? "show fewer" : `show all ${rows.length} topics`}
        </button>
      )}
    </>
  );
}

type RowProps = { t: TopicStat; years: number[]; mine: number | undefined; maxCell: number; row: number };

function HeatRow({ t, years, mine, maxCell, row }: RowProps) {
  return (
    <tr className={row === 0 ? styles.firstRow : t.inCurrentSyllabus ? undefined : styles.greyRow} style={vars({ r: Math.min(row, COLLAPSED_ROWS) })}>
      <th scope="row" className={styles.topic}>
        {t.topic}
        {!t.inCurrentSyllabus && <span className={styles.offSyllabus}> (not in current syllabus)</span>}
      </th>
      {years.map((y, i) => {
        const m = t.heat[y] ?? 0;
        const level = LEVELS[Math.min(LEVELS.length - 1, Math.floor((m / maxCell) * LEVELS.length))]!;
        return (
          <td key={y} className={styles.cell}>
            {m > 0 ? (
              <span
                className={cx("dq-ink", styles.square, y === mine && styles.mine)}
                style={vars({ rot: deg(TILT[(i + t.topic.length) % TILT.length]), level, i })}
              >
                <b aria-hidden="true">{marks(m)}</b>
              </span>
            ) : (
              <span className={styles.empty} style={vars({ i })} />
            )}
            <span className="dq-sr">{m > 0 ? `${marks(m)} marks in ${y}` : `not asked in ${y}`}</span>
          </td>
        );
      })}
      <td className={styles.total}>{marks(t.marks)}</td>
    </tr>
  );
}
