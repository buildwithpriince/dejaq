import { Link } from "react-router";
import type { RepeatOffender } from "@shared/radar";
import { Disclaimer } from "../../components/Disclaimer";
import { PassportStamp, Sticker } from "../../components/stamp";
import { marks, pct, plural, yearSpan } from "../../lib/format";
import { cx } from "../../components/stamp/style";
import { PC, useMedia } from "../../lib/useMedia";
import { useSubjectContext } from "./context";
import { HeatTable } from "./HeatTable";
import { OffenderCard } from "./OffenderCard";
import styles from "./Subject.module.css";

export default function RadarTab() {
  const { radar, entry, own } = useSubjectContext();
  const pc = useMedia(PC);
  const years = radar.basedOn.years;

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

        <HeatTable radar={radar} />
      </div>

      <div className={styles.side}>
        <p className={styles.stickerHint}>
          wrapped: this subject's pattern as a story. receipt: one page of it to print or share. focus: a timer that earns aura.
        </p>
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

        <Link to={own ? `/s/${entry.code}/add` : "/upload"} className={cx(styles.textLink, styles.ownPaper)}>
          {own ? "got another paper? add it" : "got a paper of your own? add it"}
        </Link>

        <div className={cx(styles.actions, styles.next)}>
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
