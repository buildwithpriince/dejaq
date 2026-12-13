import { Disclaimer } from "../../components/Disclaimer";
import { plural } from "../../lib/format";
import { useSubjectContext } from "./context";
import { OffenderSlip } from "./RadarTab";
import styles from "./Subject.module.css";

export default function RepeatsTab() {
  const { radar } = useSubjectContext();
  const list = radar.repeatOffenders;
  return (
    <section aria-label="Repeat offenders" className={styles.tabPanel}>
      <p className={styles.basedOn}>
        {plural(list.length, "QUESTION").toUpperCase()} ASKED IN 2+ YEARS · OUT OF {plural(radar.basedOn.papers, "PAPER").toUpperCase()}
      </p>
      {list.length === 0 && <p className={styles.status}>no repeats found yet. every question was new.</p>}
      <div className={styles.offenderList}>
        {list.map((o) => (
          <OffenderSlip key={o.group} o={o} />
        ))}
      </div>
      <Disclaimer className={styles.disclaimer} />
    </section>
  );
}
