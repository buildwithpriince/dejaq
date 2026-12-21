import { Link } from "react-router";
import { APP_NAME, TAGLINE } from "@shared/brand";
import type { SubjectSummary } from "@shared/types";
import { Disclaimer } from "../components/Disclaimer";
import { ArrowRight, ChevronRight } from "../components/Icons";
import { Sticker, TornSlip } from "../components/stamp";
import { plural } from "../lib/format";
import { useOwnList } from "../lib/own";
import { useAccountsOn, useAlias, useAuraTotal, useSignedIn, useSubjects } from "../lib/subjects";
import { PC, useMedia } from "../lib/useMedia";
import DesktopHome from "./home/DesktopHome";
import styles from "./Home.module.css";

/** Phones and tablets: pick a subject and what to do with it. The rest is in the dock (Nav.tsx). */
export default function Home() {
  const subjects = useSubjects();
  const alias = useAlias();
  const aura = useAuraTotal();
  const accountsOn = useAccountsOn();
  const [own] = useOwnList(useSignedIn());
  const mine = own.state === "ready" ? own.data.mine : [];
  const desktop = useMedia(PC);
  const list = subjects.state === "ready" ? subjects.data : [];
  const open = list.filter((s) => s.status === "open");
  const soon = list.filter((s) => s.status === "soon");
  const locked = list.filter((s) => s.status === "locked");

  if (desktop) return <DesktopHome subjects={subjects} alias={alias} aura={aura} mine={mine} ownOn={accountsOn} />;

  return (
    <main className={styles.page}>
      <header className={styles.top}>
        <h1 className={styles.wordmark} aria-label={APP_NAME}>
          <span aria-hidden="true">
            déjà<span className={styles.q}> q</span>
          </span>
        </h1>
        {alias !== undefined && (
          <Sticker tone="lime" mono rotate={4} to={alias ? "/passport" : "/start"} className={styles.who}>
            {alias ? `${alias} · ${aura.toLocaleString("en-IN")}` : "pick your alias"}
            {alias && <span className="dq-sr"> aura, open your passport</span>}
          </Sticker>
        )}
        <p className={styles.tagline}>{TAGLINE.toUpperCase()}</p>
      </header>

      <section className={styles.subjects} aria-labelledby="pick">
        <h2 id="pick" className={styles.pick}>
          pick your subject<span className={styles.q}>.</span>
        </h2>

        {subjects.state === "loading" && <TornSlip className={`${styles.slip} ${styles.waiting}`}>loading the lore…</TornSlip>}
        {subjects.state === "error" && (
          <TornSlip className={styles.slip}>
            <span className={styles.name}>the lore didn't load.</span>
            <span className={styles.meta}>check your connection and refresh.</span>
          </TornSlip>
        )}

        {open.map((s) => (
          <OpenSubject key={s.code} s={s} />
        ))}

        {list.length > 0 && (
          <ul className={styles.rest}>
            {mine.map((s) => (
              <li key={s.code}>
                <Link to={`/s/${s.code}`} className={styles.row}>
                  <span>
                    {s.name}
                    <small>{s.papers === 0 ? "no papers yet" : plural(s.papers, "paper")}</small>
                  </span>
                  <span className={styles.go}>
                    open <ChevronRight size={16} />
                  </span>
                </Link>
              </li>
            ))}
            {accountsOn && (
              <li>
                <Link to="/subjects" className={styles.row}>
                  <span>
                    another subject?
                    <small>any subject, any university</small>
                  </span>
                  <span className={styles.go}>
                    add it <ChevronRight size={16} />
                  </span>
                </Link>
              </li>
            )}
            {soon.map((s) => (
              <li key={s.code} className={styles.row}>
                <span>{s.shortName}</span>
                <span className={styles.tag}>soon</span>
              </li>
            ))}
            {locked.length > 0 && (
              <li>
                <Link to="/unlock" className={styles.row}>
                  <span>
                    {plural(locked.length, "locked subject")}
                    <small>bring 2 friends or an old paper</small>
                  </span>
                  <span className={styles.go}>
                    declassify <ChevronRight size={16} />
                  </span>
                </Link>
              </li>
            )}
            <li>
              <Link to="/upload" className={styles.row}>
                <span>
                  got your own papers?
                  <small>get a radar made from them</small>
                </span>
                <span className={styles.go}>
                  add <ChevronRight size={16} />
                </span>
              </Link>
            </li>
          </ul>
        )}
      </section>

      <footer className={styles.footer}>
        <Disclaimer />
        <Link to="/privacy" className={styles.privacy}>
          privacy
        </Link>
      </footer>
    </main>
  );
}

/** An open subject with its three ways in, so nobody has to guess where to tap. */
function OpenSubject({ s }: { s: SubjectSummary }) {
  const to = `/s/${s.code}`;
  return (
    <article className={`dq-torn ${styles.slip}`}>
      <h3 className={styles.name}>
        <Link to={to}>{s.name}</Link>
      </h3>
      <p className={styles.meta}>{[plural(s.papers ?? 0, "paper"), plural(s.questions ?? 0, "question")].join(" · ")}</p>
      {s.topRepeatCount ? <RepeatSeal count={s.topRepeatCount} /> : null}
      <div className={styles.ways}>
        <Link to={to} className={styles.main}>
          see what repeats
          <span className={styles.arrow}>
            <ArrowRight />
          </span>
        </Link>
        <Link to={`${to}/mock`}>mock paper</Link>
        <Link to={`${to}/practice`}>practice</Link>
      </div>
    </article>
  );
}

/** Round "certified not cooked" seal with the subject's top repeat count. */
function RepeatSeal({ count }: { count: number }) {
  return (
    <svg className={`dq-ink ${styles.seal}`} viewBox="0 0 120 120" role="img" aria-label={`One question came up ${count} times`}>
      <defs>
        <path id="dq-seal-ring" d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" />
      </defs>
      <circle cx="60" cy="60" r="56" fill="none" stroke="currentColor" strokeWidth="3.5" />
      <circle cx="60" cy="60" r="33" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <text className={styles.sealRing}>
        <textPath href="#dq-seal-ring">CERTIFIED · NOT COOKED · MSU ·</textPath>
      </text>
      <text x="60" y="58" textAnchor="middle" className={styles.sealCount}>
        {count}×
      </text>
      <text x="60" y="74" textAnchor="middle" className={styles.sealLabel}>
        REPEATS
      </text>
    </svg>
  );
}
