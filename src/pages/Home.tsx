import { Link } from "react-router";
import { APP_NAME, TAGLINE } from "@shared/brand";
import type { SubjectSummary } from "@shared/types";
import { Disclaimer } from "../components/Disclaimer";
import { ArrowRight } from "../components/Icons";
import { InkStamp, Sticker, TornSlip } from "../components/stamp";
import { deg, vars } from "../components/stamp/style";
import { useAlias, useAuraTotal, useSubjects } from "../lib/subjects";
import { PC, useMedia } from "../lib/useMedia";
import DesktopHome from "./home/DesktopHome";
import styles from "./Home.module.css";

export default function Home() {
  const subjects = useSubjects();
  const alias = useAlias();
  const aura = useAuraTotal();
  const desktop = useMedia(PC);
  const list = subjects.state === "ready" ? subjects.data : [];
  const open = list.filter((s) => s.status === "open");
  const soon = list.filter((s) => s.status === "soon");
  const locked = list.filter((s) => s.status === "locked");
  const first = open[0];

  if (desktop) return <DesktopHome subjects={subjects} alias={alias} aura={aura} />;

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

      <section className={styles.hero} aria-labelledby="hero-title">
        <p className={styles.kicker}>END-SEMS LOADING. ARE YOU…</p>
        <h2 id="hero-title" className={styles.heroTitle}>
          not
          <br />
          cooked<span className={styles.q}>?</span>
        </h2>
        {first?.topRepeatCount ? <RepeatSeal count={first.topRepeatCount} /> : null}
        <Sticker tone="violet" shape="bubble" rotate={5} className={styles.bubble}>
          clock the lore
        </Sticker>
      </section>

      <Link to={first ? `/s/${first.code}` : "/"} className={styles.lockIn} aria-disabled={!first}>
        lock in
        <span className={styles.lockInArrow}>
          <ArrowRight />
        </span>
      </Link>

      <nav className={styles.doors} aria-label="You and your squad">
        <Link to="/focus">focus</Link>
        <Link to="/squad">squad</Link>
        <Link to="/passport">passport</Link>
      </nav>

      <section className={styles.subjects} aria-label="Subjects">
        {subjects.state === "loading" && <TornSlip className={styles.slip}>loading the lore…</TornSlip>}
        {subjects.state === "error" && (
          <TornSlip className={styles.slip}>
            <span className={styles.slipTitle}>the lore didn't load.</span>
            <span className={styles.slipMeta}>check your connection and refresh.</span>
          </TornSlip>
        )}

        {open.map((s, i) => (
          <OpenSlip key={s.code} s={s} rotate={i % 2 ? 0.8 : -1} hot={i === 0} />
        ))}

        {soon.map((s, i) => (
          <TornSlip key={s.code} className={styles.slip} rotate={i % 2 ? -0.6 : 0.8}>
            <span className={styles.slipTitle}>{s.shortName}</span>
            <span className={styles.slipMeta}>papers landing soon</span>
            <Sticker tone="lime" mono rotate={-6} className={styles.soonTag}>
              SOON
            </Sticker>
          </TornSlip>
        ))}

        {locked.length > 0 && (
          <div className={styles.classified}>
            <div className={styles.bars} aria-hidden="true">
              <span />
              <span />
            </div>
            <p className={styles.classifiedMeta}>+{locked.length} subjects classified</p>
            <Link to="/unlock" className={styles.declassify}>
              declassify
            </Link>
          </div>
        )}
        {locked.length > 0 && <p className={styles.legends}>Bring 2 friends or drop a pre-2023 paper. Legends only.</p>}
      </section>

      <footer className={styles.footer}>
        <Disclaimer />
        <Link to="/privacy" className={styles.privacy}>
          privacy
        </Link>
        <Link to="/upload" className={styles.privacy}>
          add a paper
        </Link>
      </footer>
    </main>
  );
}

function OpenSlip({ s, rotate, hot }: { s: SubjectSummary; rotate: number; hot: boolean }) {
  const meta = [
    s.papers ? `${s.papers} papers` : null,
    s.questions ? `${s.questions} Qs` : null,
    s.clockIt ? `${s.clockIt.toLowerCase()} = main character` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Link to={`/s/${s.code}`} className={`dq-torn ${styles.slip} ${styles.slipLink} ${hot ? styles.slipHot : ""}`} style={vars({ rot: deg(rotate) })}>
      <span className={styles.slipTitle}>{s.name}</span>
      <span className={styles.slipMeta}>{meta}</span>
      {hot && (
        <InkStamp shape="box" tone="red" rotate={8} className={styles.hot}>
          HOT
        </InkStamp>
      )}
    </Link>
  );
}

/** Round "certified not cooked" seal with the subject's top repeat count. */
function RepeatSeal({ count }: { count: number }) {
  return (
    <svg className={`dq-ink ${styles.seal}`} viewBox="0 0 120 120" role="img" aria-label={`${count} times repeated`}>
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
