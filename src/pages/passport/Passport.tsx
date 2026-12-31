// /passport: on a phone the cover opens on tap to the data page. On a PC the book lies open.

import { useState } from "react";
import { Link } from "react-router";
import { nextTier, STAMPS, tierOf } from "@shared/aura";
import type { MeResponse } from "@shared/types";
import { cx } from "../../components/stamp/style";
import { ThemeSwitch } from "../../components/ThemeSwitch";
import { plural } from "../../lib/format";
import { useMe } from "../../lib/me";
import { useAccountsOn, type Loadable } from "../../lib/subjects";
import { PC, useMedia } from "../../lib/useMedia";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import { mrz, stampDate } from "./visas";
import styles from "./Passport.module.css";

const num = (n: number) => n.toLocaleString("en-IN");

export default function Passport() {
  const [me, reload] = useMe();
  return <PassportView me={me} reload={reload} />;
}

/** sample = a made-up student (the judge's tour). */
export function PassportView({ me, reload, sample = false }: { me: Loadable<MeResponse>; reload: () => void; sample?: boolean }) {
  const pc = useMedia(PC);
  const accounts = useAccountsOn();
  const [tapped, setTapped] = useState(false);
  const open = pc || tapped;
  const failed = me.state === "error";
  const data = me.state === "ready" ? me.data : null;
  const next = data && nextTier(data.aura.total);

  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop>
        {accounts && data && !sample ? (
          <Link to="/account" className={cx(you.quiet, styles.account)}>
            {data.signedIn ? "my account" : "log in"}
          </Link>
        ) : (
          <span className={styles.gate}>{sample ? "SAMPLE DATA" : "GATE 3 · IMMIGRATION"}</span>
        )}
      </PageTop>
      <h1 className="dq-sr">your study passport</h1>

      <div className={styles.book} data-open={open}>
        {pc ? (
          <div className={styles.cover}>
            <Cover />
          </div>
        ) : (
          <button type="button" className={styles.cover} disabled={open} onClick={() => setTapped(true)}>
            <span className="dq-sr">Open passport</span>
            <Cover />
          </button>
        )}
        {/* a closed passport can't be read, by anyone */}
        <div className={styles.data} aria-hidden={!open}>
          {data ? <DataPage me={data} /> : <p>{failed ? "your passport didn't load." : "checking your papers…"}</p>}
        </div>
      </div>

      <div className={styles.say} role="status">
        {open ? <p>{data?.alias ? `welcome back, ${data.alias}` : "welcome, stranger"}</p> : <p>your study passport</p>}
        <p>
          {failed
            ? "it didn't load. check your connection."
            : !open
              ? "tap the cover to open"
              : data && `${num(data.aura.total)} aura · ${plural(data.stamps.length, "stamp")} · ${STAMPS.length - data.stamps.length} to go`}
        </p>
        {open && data && next && (
          <p>
            {num(next.from - data.aura.total)} aura to {next.name}
          </p>
        )}
      </div>

      {open && data && (
        <p className={styles.explain}>
          aura is what you earn by studying: a point for every focus minute, and more for practice and mocks. Collect it to climb from NPC to side character and beyond. Stamps are the badges you win on the way.
        </p>
      )}

      <div className={styles.buttons}>
        {failed ? (
          <button type="button" className={styles.gold} onClick={reload}>
            try again
          </button>
        ) : (
          <Link to={sample ? "/judge/stamps" : "/passport/stamps"} className={styles.gold}>
            see my stamps
          </Link>
        )}
        {!sample && (
          <Link to="/start" state="/passport" className={styles.line}>
            {data && !data.alias ? "pick an alias" : "change alias"}
          </Link>
        )}
      </div>

      <ThemeSwitch className={styles.paper} />
    </main>
  );
}

function Cover() {
  return (
    <span className={styles.coverIn} aria-hidden="true">
      <span className={styles.republic}>
        Republic of
        <br />
        Not Cooked
      </span>
      <span className={styles.hindi} lang="hi">
        गणराज्य · नॉट कुक्ड
      </span>
      <svg viewBox="0 0 132 132" fill="none" stroke="currentColor" className={styles.crest}>
        <circle cx="66" cy="66" r="62" strokeWidth="1.5" />
        <circle cx="66" cy="66" r="54" strokeWidth="0.8" strokeDasharray="2 3" />
        <circle cx="66" cy="66" r="38" strokeWidth="1.5" />
        <path d="M66 4v10M66 118v10M4 66h10M118 66h10M22 22l7 7M103 103l7 7M110 22l-7 7M29 103l-7 7" strokeWidth="1.5" strokeLinecap="round" />
        <text x="66" y="73" textAnchor="middle" fill="currentColor" stroke="none">
          déjà q
        </text>
      </svg>
      <span className={styles.word}>Passport</span>
      <span className={styles.hindi} lang="hi">
        पासपोर्ट
      </span>
      <svg viewBox="0 0 34 22" fill="none" stroke="currentColor" strokeWidth="1.6" className={styles.chip}>
        <rect x="1" y="1" width="32" height="20" rx="3" />
        <circle cx="17" cy="11" r="5" />
        <path d="M1 11h11M22 11h11" />
      </svg>
    </span>
  );
}

function DataPage({ me }: { me: MeResponse }) {
  const initials = (me.alias ?? "?").split("_").filter(Boolean).map((w) => w[0]).slice(0, 2).join("");
  const fields = [
    ["passport no.", me.passport.number],
    ["alias", me.alias ?? "none yet"],
    ["nationality", "not cooked"],
    ["place of issue", "the back bench"],
    ["date of issue", stampDate(me.passport.issuedAt)],
    ["valid until", "finals"],
    ["aura · lifetime", num(me.aura.total)],
    ["tier", tierOf(me.aura.total)],
  ] as const;
  return (
    <>
      <p className={styles.dataTop}>
        <span>Republic of Not Cooked</span>
        <span>P · DJQ</span>
      </p>
      <div className={styles.photo} aria-hidden="true">
        {initials}
      </div>
      <dl className={styles.fields}>
        {fields.map(([k, v]) => (
          <div key={k} data-field={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.mrz} aria-hidden="true">
        {mrz(me.alias, me.passport.number, me.stamps.length).map((l) => (
          <span key={l}>{l}</span>
        ))}
      </p>
    </>
  );
}
