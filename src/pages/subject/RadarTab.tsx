import { Link } from "react-router";
import { Disclaimer } from "../../components/Disclaimer";
import { pct, plural, yearSpan } from "../../lib/format";
import { cx } from "../../components/stamp/style";
import { useSubjectContext } from "./context";
import { HeatTable } from "./HeatTable";
import { OffenderCard } from "./OffenderCard";
import styles from "./Subject.module.css";
import { useSubjectBase } from "../../lib/subjectCode";

export default function RadarTab() {
  const base = useSubjectBase();
  const { radar, entry, own } = useSubjectContext();
  const years = radar.basedOn.years;

  const top = radar.repeatOffenders[0];
  const clock = radar.clockIt;

  return (
    <section aria-label="Radar" className={`${styles.tabPanel} ${styles.radar}`}>
      <div>
        <p className={styles.basedOn}>
          BASED ON {plural(radar.basedOn.papers, "PAPER").toUpperCase()} · {yearSpan(years)} · REQUIRED MARKS
        </p>

        <HeatTable radar={radar} />
      </div>

      <div className={styles.side}>
        {clock && (
          <p className={styles.clockIt}>
            <span className={styles.clockLabel}>CLOCK IT</span>{" "}
            <span className={styles.clockText}>
              {clock.topic.toLowerCase()} showed up{" "}
              {clock.presence === 1 ? "every year" : `in ${clock.yearsAsked} of ${years.length} years`}. {pct(clock.marksShare)} of
              marks.
            </span>
          </p>
        )}

        {top && (
          <OffenderCard o={top} years={years} className={styles.topOffender}>
            {radar.repeatOffenders.length > 1 && (
              <Link to={`${base}/repeats`} className={styles.textLink}>
                see all {radar.repeatOffenders.length} repeat offenders
              </Link>
            )}
          </OffenderCard>
        )}

        <div className={cx(styles.actions, styles.next)}>
          <Link to={`${base}/mock`} className={styles.primary}>
            print a mock paper
          </Link>
          <Link to={`${base}/practice`} className={styles.secondary}>
            practice
          </Link>
        </div>

        <Disclaimer className={styles.disclaimer} />

        <Link to={own ? `${base}/add` : `/upload?subject=${entry.code}`} className={cx(styles.textLink, styles.ownPaper)}>
          {own ? "got another paper? add it" : "got a paper of your own? add it"}
        </Link>
      </div>
    </section>
  );
}
