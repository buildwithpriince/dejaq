import { useState } from "react";
import { Link } from "react-router";
import type { Radar } from "@shared/radar";
import { ChevronLeft, ShareIcon } from "../components/Icons";
import { ThemeToggle } from "../components/ThemeToggle";
import { CardFrame } from "../components/share/CardFrame";
import { ShareSheet } from "../components/share/ShareSheet";
import { InkStamp } from "../components/stamp";
import { deg, vars } from "../components/stamp/style";
import { pct, plural } from "../lib/format";
import { useSubjectPage } from "../lib/subjects";
import { PC, useMedia } from "../lib/useMedia";
import NotFound from "./NotFound";
import { printedMonth, unitLines } from "./receipt/model";
import { ReceiptPaper } from "./receipt/ReceiptPaper";
import styles from "./receipt/Receipt.module.css";
import { useSubjectBase, useSubjectCode } from "../lib/subjectCode";

export default function Receipt() {
  const code = useSubjectCode();
  const base = useSubjectBase();
  const { entry, view, isOwn } = useSubjectPage(code);
  const [sharing, setSharing] = useState(false);
  const pc = useMedia(PC);
  if (!entry) return <NotFound />;
  const campus = isOwn ? "" : " · MSU";
  const radarPath = base;

  return (
    <main className={styles.page}>
      <div className={styles.topBar}>
        <Link to={radarPath} aria-label="Back to radar" className={styles.back}>
          <ChevronLeft />
          {pc && "back to radar"}
        </Link>
        <span className={styles.topEnd}>
          <span className={styles.printing}>PRINTING YOUR LORE…</span>
          <ThemeToggle />
        </span>
      </div>
      <h1 className={pc ? styles.title : "dq-sr"}>{pc ? "got the receipts." : `${entry.name} receipt`}</h1>

      {view.state === "loading" && <p className={styles.status}>warming up the printer…</p>}
      {view.state === "error" && <p className={styles.status}>the printer jammed. head back and try again.</p>}

      {view.state === "ready" && (
        <>
          <div className={styles.slot} aria-hidden="true" />
          <ReceiptPaper radar={view.data.radar} entry={entry} campus={campus} ink="live" />

          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={() => setSharing(true)}>
              <ShareIcon /> post my receipt
            </button>
            <Link to={`${radarPath}/mock`} className={styles.secondary}>
              mock paper
            </Link>
          </div>

          <ShareSheet
            open={sharing}
            onClose={() => setSharing(false)}
            filename={`dejaq-${entry.code}-receipt.png`}
            title={`my ${entry.shortName} receipt`}
            card={
              <CardFrame theme="red" kicker={`${entry.shortName}${campus} · ${printedMonth()}`} cta="get your receipt">
                <ShareReceipt radar={view.data.radar} shortName={entry.shortName} />
              </CardFrame>
            }
          />
        </>
      )}
    </main>
  );
}

/** Story-sized receipt (B2-Receipt-Share). Only real numbers: no invented scores. */
function ShareReceipt({ radar, shortName }: { radar: Radar; shortName: string }) {
  const top = unitLines(radar)[0];
  const repeats = radar.repeatOffenders.length;
  return (
    <div className={styles.share}>
      <p className={styles.shareTitle}>
        my {shortName}
        <br />
        receipt.
      </p>
      <div className={`dq-zigzag ${styles.mini}`} style={vars({ rot: deg(2) })}>
        <p className={styles.miniBrand}>déjà q</p>
        <hr className={styles.dash} />
        <Row k="TOP UNIT" v={top ? top.unit.toUpperCase() : "-"} />
        <Row k="MARKS SHARE" v={top ? pct(top.share) : "-"} />
        <Row k="REPEATS FOUND" v={String(repeats)} />
        <Row k="SIDE QUESTS" v={String(radar.sideQuests.length)} />
        <Row k="PAPERS READ" v={String(radar.basedOn.papers)} />
        <hr className={styles.dash} />
        <Row k="STATUS" v="LORE CLOCKED" bold />
        <div className={styles.miniBarcode} aria-hidden="true" />
        <InkStamp shape="box" tone="violet" rotate={-10} ink="print" className={styles.miniStamp}>
          CLOCKED
        </InkStamp>
      </div>
      <p className={styles.shareLine}>
        {plural(repeats, "question")} came back
        <br />
        across {plural(radar.basedOn.papers, "paper")}.
      </p>
    </div>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={bold ? `${styles.kv} ${styles.kvBold}` : styles.kv}>
      <span>{k}</span>
      <span>{v}</span>
    </div>
  );
}
