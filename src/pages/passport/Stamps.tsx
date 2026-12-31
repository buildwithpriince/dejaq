// /passport/stamps: the visa page. Earned stamps are inked with their date, the others
// are dashed and say how to get them and how far you are.

import { useState } from "react";
import { Link } from "react-router";
import { STAMPS, stampName, tierOf, type StampId } from "@shared/aura";
import type { MeResponse } from "@shared/types";
import { TopLinks } from "../../components/nav/Nav";
import { ChevronLeft } from "../../components/Icons";
import { ThemeToggle } from "../../components/ThemeToggle";
import { CardFrame } from "../../components/share/CardFrame";
import { ShareSheet } from "../../components/share/ShareSheet";
import { InkStamp } from "../../components/stamp";
import { cx, deg, vars } from "../../components/stamp/style";
import { useMe } from "../../lib/me";
import type { Loadable } from "../../lib/subjects";
import you from "../you/You.module.css";
import { stampDate, VISAS } from "./visas";
import styles from "./Stamps.module.css";

export default function Stamps() {
  const [me, reload] = useMe();
  return <StampsView me={me} reload={reload} />;
}

/** sample = a made-up student (the judge's tour), so there is nothing to share. */
export function StampsView({ me, reload, sample = false }: { me: Loadable<MeResponse>; reload: () => void; sample?: boolean }) {
  const [sharing, setSharing] = useState(false);
  const data = me.state === "ready" ? me.data : null;
  const failed = me.state === "error";
  const earned = new Map(data?.stamps.map((s) => [s.stamp, s.earnedAt]));

  return (
    <main className={cx(you.page, styles.page)}>
      <TopLinks className={styles.places} />
      <header className={styles.top}>
        <Link to={sample ? "/judge/passport" : "/passport"} aria-label="Back to passport" className={styles.back}>
          <ChevronLeft />
        </Link>
        <h1>my stamps</h1>
        {data && (
          <p>
            {sample ? "sample data" : `${earned.size} of ${STAMPS.length}`}
          </p>
        )}
        <ThemeToggle />
      </header>

      <div className={styles.visa}>
        <p className={styles.visaTop}>
          <span>Visas · Stamps</span>
          <span>{data?.passport.number}</span>
        </p>
        {data ? (
          <ul className={styles.grid}>
            {STAMPS.map((id, i) => (
              <li key={id} data-earned={earned.has(id)} style={vars({ i })}>
                <Visa id={id} at={earned.get(id)} progress={data.progress[id]} index={i} />
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className={styles.wait}>
            {failed ? "your stamps didn't load. check your connection." : "finding the right page…"}
          </p>
        )}
      </div>

      <div className={styles.buttons}>
        {!sample && (
          <button type="button" className={styles.gold} aria-disabled={!data && !failed} onClick={() => (failed ? reload() : data && setSharing(true))}>
            {failed ? "try again" : "flex my passport"}
          </button>
        )}
        <Link to={sample ? "/judge/squad" : "/squad"} className={styles.line}>
          squad
        </Link>
      </div>

      <ShareSheet
        open={sharing}
        onClose={() => setSharing(false)}
        filename="dejaq-passport.png"
        title="my study passport"
        card={data && <PassportCard me={data} />}
      />
    </main>
  );
}

type VisaProps = { id: StampId; at: number | undefined; progress: { done: number; of: number } | undefined; index: number };

function Visa({ id, at, progress, index }: VisaProps) {
  const v = VISAS[id];
  if (at !== undefined) {
    return (
      <InkStamp shape={v.shape} tone={v.tone} rotate={v.rotate} size={132} land index={index} className={styles.stamp}>
        <small>{v.kicker}</small>
        <b>{stampName(id)}</b>
        <small>{stampDate(at)}</small>
      </InkStamp>
    );
  }
  return (
    <div className={styles.pending}>
      <small>visa pending</small>
      <b>{stampName(id)}</b>
      <p>{v.how}</p>
      {progress && (
        <p>
          {progress.done} of {progress.of}
        </p>
      )}
    </div>
  );
}

function PassportCard({ me }: { me: MeResponse }) {
  return (
    <CardFrame theme="night" kicker={`STUDY PASSPORT · ${me.passport.number}`}>
      <div className={styles.card}>
        <p className={styles.cardName}>{me.alias ?? "no name, just aura"}</p>
        <p className={styles.cardFacts}>
          <b>{me.aura.total.toLocaleString("en-IN")}</b> aura
          <span>{tierOf(me.aura.total)}</span>
        </p>
        <div className={styles.cardPage}>
          {me.stamps.length === 0 && (
            <p>
              no stamps yet.
              <br />
              the era starts now.
            </p>
          )}
          {me.stamps.map(({ stamp }) => (
            <span key={stamp} data-tone={VISAS[stamp].tone} className="dq-print" style={vars({ rot: deg(VISAS[stamp].rotate / 2) })}>
              {stampName(stamp)}
            </span>
          ))}
        </div>
      </div>
    </CardFrame>
  );
}
