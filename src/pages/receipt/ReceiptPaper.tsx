import type { CatalogEntry } from "@shared/catalog";
import type { Radar } from "@shared/radar";
import { Disclaimer } from "../../components/Disclaimer";
import { FlapDigit, InkStamp } from "../../components/stamp";
import { deg, vars } from "../../components/stamp/style";
import { marks, yearSpan } from "../../lib/format";
import { unitLines } from "./model";
import styles from "./Receipt.module.css";

const STYLE_WORD = { theory: "theory", code: "code", numerical: "numericals", diagram: "diagrams" } as const;
const STYLE_SHORT = { theory: "THEORY", code: "CODE", numerical: "NUM", diagram: "DIAG" } as const;

/** The full thermal receipt (B2-Receipt). */
type Props = { radar: Radar; entry: CatalogEntry; campus: string; ink: "live" | "print" };

export function ReceiptPaper({ radar, entry, campus, ink }: Props) {
  const lines = unitLines(radar);
  const split = [...radar.styleSplit].filter((s) => s.marks > 0).sort((a, b) => b.marks - a.marks);
  const top = split[0];
  const total = Math.round(radar.totalMaxMarks);

  return (
    <div className={`dq-zigzag ${styles.paper}`} style={vars({ rot: deg(-1) })}>
      <p className={styles.brand}>déjà q</p>
      <p className={styles.center}>PYQ RECEIPT · {entry.name.toUpperCase()}</p>
      <p className={styles.center}>PAPERS {radar.basedOn.years.join(" / ")}{campus}</p>

      <hr className={styles.dash} />
      <table className={styles.table}>
        <caption className="dq-sr">Required marks per unit across {radar.basedOn.papers} papers</caption>
        <thead>
          <tr>
            <th scope="col">UNIT</th>
            <th scope="col" className={styles.num}>
              MARKS
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.unit}>
              <th scope="row">
                {l.unit.toUpperCase()}{" "}
                {l.bars > 0 ? (
                  <span className={styles.bar} aria-hidden="true">
                    {"█".repeat(l.bars)}
                  </span>
                ) : (
                  <span className={styles.side}>side quest</span>
                )}
              </th>
              <td className={styles.num}>{marks(l.marks).padStart(2, "0")}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <hr className={styles.dash} />
      <p className={styles.section}>REPEAT OFFENDERS</p>
      <ul className={styles.list}>
        {radar.repeatOffenders.slice(0, 5).map((o) => (
          <li key={o.group}>
            <span>
              {o.count}x {o.topic.toUpperCase()}
            </span>
            <span>{yearSpan(o.years)}</span>
          </li>
        ))}
        {radar.repeatOffenders.length > 5 && (
          <li>
            <span>+{radar.repeatOffenders.length - 5} MORE ON THE RADAR</span>
            <span />
          </li>
        )}
      </ul>

      <hr className={styles.dash} />
      <p className={styles.section}>STYLE</p>
      <div className={styles.kv}>
        <span>it's giving {top ? STYLE_WORD[top.style] : "-"}</span>
        <span />
      </div>
      <div className={styles.kv}>
        <span>{split.map((s) => STYLE_SHORT[s.style]).join(" / ")}</span>
        <span>{split.map((s) => s.percent).join("/")}</span>
      </div>

      <hr className={styles.dashBold} />
      <div className={styles.total}>
        <span>TOTAL ANALYSED</span>
        <FlapDigit value={`${total} MKS`} label={`${total} marks`} className={styles.flap} />
      </div>

      <div className={styles.barcode} aria-hidden="true" />
      <p className={styles.thanks}>THANK YOU FOR NOT BEING COOKED</p>
      <Disclaimer className={styles.disclaimer} />

      <InkStamp shape="double" tone="red" rotate={-14} ink={ink} className={styles.clocked}>
        CLOCKED
      </InkStamp>
    </div>
  );
}
