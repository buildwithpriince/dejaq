import { useState } from "react";
import { Link } from "react-router";
import type { RepeatOffender, TopicStat } from "@shared/radar";
import { Disclaimer } from "../../components/Disclaimer";
import { PassportStamp, Sticker } from "../../components/stamp";
import { deg, vars } from "../../components/stamp/style";
import { marks, pct, plural, yearSpan, yy } from "../../lib/format";
import { PC, useMedia } from "../../lib/useMedia";
import { useSubjectContext } from "./context";
import { OffenderCard } from "./OffenderCard";
import styles from "./Subject.module.css";

const COLLAPSED_ROWS = 8;
const LEVELS = [0.4, 0.55, 0.7, 0.85, 1]; // five opacity levels (SPEC §6)
const TILT = [-4, 3, -2, 5, -6, 2, -3, 4, -5, 6];

export default function RadarTab() {
  const { radar, entry } = useSubjectContext();
  const [all, setAll] = useState(false);
  const pc = useMedia(PC);
  const years = radar.basedOn.years;

  const rows = [...radar.topics].sort((a, b) => b.marks - a.marks || b.yearsAsked - a.yearsAsked);
  const shown = all ? rows : rows.filter((t) => t.marks > 0).slice(0, COLLAPSED_ROWS);
  const maxCell = Math.max(1, ...radar.topics.flatMap((t) => years.map((y) => t.heat[y] ?? 0)));
  const top = radar.repeatOffenders[0];
  const clock = radar.clockIt;
  const more = radar.repeatOffenders.length > 1 && (
    <Link to={`/s/${entry.code}/repeats`} className={styles.textLink}>
      see all {radar.repeatOffenders.length} repeat offenders
    </Link>
  );

  return (
    <section aria-label="Radar" className={`${styles.tabPanel} ${styles.radar}`}>
      <div>
        <p className={styles.basedOn}>
          BASED ON {plural(radar.basedOn.papers, "PAPER").toUpperCase()} · {yearSpan(years)} · REQUIRED MARKS
        </p>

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
                  <span className={`dq-ink ${styles.postmark}`} style={vars({ rot: deg(TILT[i % TILT.length]) })}>
                    {yy(y)}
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
              <HeatRow key={t.topic} t={t} years={years} maxCell={maxCell} row={r} />
            ))}
          </tbody>
        </table>

        {rows.length > COLLAPSED_ROWS && (
          <button type="button" className={styles.more} onClick={() => setAll((v) => !v)} aria-expanded={all}>
            {all ? "show fewer" : `show all ${rows.length} topics`}
          </button>
        )}
      </div>

      <div className={styles.side}>
        {clock && (
          <Sticker tone="lime" shape="tag" rotate={-1.5} className={styles.clockIt}>
            <span className={styles.clockLabel}>CLOCK IT</span>
            <span className={styles.clockText}>
              {clock.topic.toLowerCase()} showed up{" "}
              {clock.presence === 1 ? "every year" : `in ${clock.yearsAsked} of ${years.length} years`}. {pct(clock.marksShare)} of
              marks.
            </span>
          </Sticker>
        )}

        {top && (pc ? <OffenderCard o={top} years={years} className={styles.topOffender}>{more}</OffenderCard> : <OffenderSlip o={top} featured />)}
        {!pc && more}

        <Disclaimer className={styles.disclaimer} />

        <div className={styles.actions}>
          <Link to={`/s/${entry.code}/mock`} className={styles.primary}>
            print a mock paper
          </Link>
          <Link to={`/s/${entry.code}/practice`} className={styles.secondary}>
            practice
          </Link>
        </div>
      </div>
    </section>
  );
}

function HeatRow({ t, years, maxCell, row }: { t: TopicStat; years: number[]; maxCell: number; row: number }) {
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
                className={`dq-ink ${styles.square}`}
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

export function OffenderSlip({ o, featured }: { o: RepeatOffender; featured?: boolean }) {
  return (
    <article className={featured ? `${styles.offender} ${styles.offenderFeatured}` : styles.offender}>
      <p className={styles.offenderKicker}>
        REPEAT OFFENDER · {o.count} STAMPS · {yearSpan(o.years)}
      </p>
      <p className={styles.offenderText}>{o.latestText}</p>
      <p className={styles.offenderMeta}>
        {o.topic.toLowerCase()} · {marks(o.marks)} required marks across {plural(o.count, "paper")}
        {featured ? ". this question has a passport." : ""}
      </p>
      <div className={styles.stamps}>
        {o.years.map((y, i) => (
          <PassportStamp key={y} year={y} index={i} size={56} land />
        ))}
      </div>
    </article>
  );
}
