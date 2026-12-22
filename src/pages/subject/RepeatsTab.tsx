import { Link } from "react-router";
import { Disclaimer } from "../../components/Disclaimer";
import { plural } from "../../lib/format";
import { useSubjectContext } from "./context";
import { OffenderCard } from "./OffenderCard";
import styles from "./Subject.module.css";
import { useSubjectBase } from "../../lib/subjectCode";

export default function RepeatsTab() {
  const base = useSubjectBase();
  const { radar } = useSubjectContext();
  const list = radar.repeatOffenders;
  return (
    <section aria-label="Repeat offenders" className={styles.tabPanel}>
      <p className={styles.basedOn}>
        {plural(list.length, "QUESTION").toUpperCase()} ASKED IN 2+ YEARS · OUT OF {plural(radar.basedOn.papers, "PAPER").toUpperCase()}
      </p>
      {list.length === 0 && <p className={styles.status}>no repeats found yet. every question was new.</p>}
      {list.length > 0 && (
        <div className={styles.wall}>
          {list.map((o) => (
            <OffenderCard key={o.group} o={o} years={radar.basedOn.years} className={styles.wallCard} />
          ))}
          <div className={styles.wallNext}>
            <p>know them. then cover the rest.</p>
            <Link to={`${base}/practice`} className={styles.primary}>
              practise these
            </Link>
          </div>
        </div>
      )}
      <Disclaimer className={styles.disclaimer} />
    </section>
  );
}
