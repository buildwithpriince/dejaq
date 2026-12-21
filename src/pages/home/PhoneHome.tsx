// Home on phones and tablets ("Drop your papers", docs/PLAN-ACCOUNTS.md). A first visit has one
// thing to do: add your papers. After that your subjects are a stack of cards.

import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { APP_NAME } from "@shared/brand";
import { EXAMPLE_CODE } from "@shared/catalog";
import { Disclaimer } from "../../components/Disclaimer";
import { cx, vars } from "../../components/stamp/style";
import { plural } from "../../lib/format";
import { useSubjectPage } from "../../lib/subjects";
import styles from "./PhoneHome.module.css";

/** One subject on the stack. No repeats = count them from its papers. */
export type SubjectCard = { code: string; name: string; papers: number; repeats?: number };

const Logo = () => (
  <h1 className={styles.mark} aria-label={APP_NAME}>
    <span aria-hidden="true">
      déjà<span> q</span>
    </span>
  </h1>
);

const Foot = () => (
  <footer className={styles.foot}>
    <Disclaimer />
    <Link to="/subjects">all subjects</Link>
    <Link to="/privacy">privacy</Link>
  </footer>
);

/** Until we know which of the two it is. */
export const Waiting = () => (
  <main className={styles.page}>
    <div className={styles.screen}>
      <header className={styles.head}>
        <Logo />
      </header>
      <p role="status" className={styles.status}>
        loading the lore…
      </p>
    </div>
  </main>
);

// ---------------------------------------------------------------- first visit

/** A drawing of past papers, no real ones: it fits every subject. */
const SHEETS = [
  { year: 2023, tilt: -24 },
  { year: 2026, tilt: 24 },
  { year: 2024, tilt: -8 },
  { year: 2025, tilt: 9 },
];

/** start = where adding papers begins for this student. */
export function FirstVisit({ start }: { start: string }) {
  return (
    <main className={cx(styles.page, styles.first)}>
      <div className={styles.screen}>
        <header className={styles.head}>
          <Logo />
        </header>
        <h2 className={styles.title}>seen this q before?</h2>
        <div className={styles.fan} aria-hidden="true">
          {SHEETS.map(({ year, tilt }, i) => (
            <div key={year} style={vars({ i, tilt: `${tilt}deg` })}>
              <strong>{year}</strong>
              <i />
              <i />
              <em>q</em>
              <i />
              <i />
              <i />
            </div>
          ))}
        </div>
        <div className={styles.drop}>
          <p>Add your past papers. See which questions keep coming back.</p>
          <Link to={start} className={styles.go}>
            add my papers
          </Link>
          <Link to={`/s/${EXAMPLE_CODE}`} className={styles.example}>
            no papers on you? try an example
          </Link>
        </div>
      </div>
      <Foot />
    </main>
  );
}

// ---------------------------------------------------------------- after that

const OPEN = 318; // px: a card that is out, and what a waiting one shows of itself
const STEP = 70;
const NAME_MAX = 40;
let lastOut = ""; // the card that was out when you left the page

/** onRetry = set when the student's own subjects didn't load. */
export function Wallet({ cards, onRetry }: { cards: SubjectCard[]; onRetry: (() => void) | null }) {
  const [out, setOut] = useState(lastOut);
  const picked = Math.max(0, cards.findIndex((c) => c.code === out));
  return (
    <main className={styles.page}>
      <div className={styles.screen}>
        <header className={styles.head}>
          <Logo />
          <Link to="/subjects" className={styles.add}>
            + subject
          </Link>
        </header>
        <h2 className="dq-sr">your subjects</h2>
        {onRetry && (
          <p role="status" className={styles.lost}>
            your subjects didn't load.
            <button type="button" onClick={onRetry}>
              try again
            </button>
          </p>
        )}
        <div className={styles.wallet} style={vars({ tall: `${OPEN + Math.max(0, cards.length - 1) * STEP}px` })}>
          {cards.map((c, i) => {
            const isOut = i === picked;
            const place = isOut ? 0 : i < picked ? i + 1 : i; // 0 = out, the others wait below it in their order
            const papers = c.papers === 0 ? "no papers yet" : plural(c.papers, "paper");
            return (
              <article key={c.code} className={styles.card} data-colour={i % 4} style={vars({ y: isOut ? "0px" : `${OPEN + (place - 1) * STEP}px`, place })}>
                <h3>
                  <button
                    type="button"
                    aria-expanded={isOut}
                    className={c.name.length > 17 ? styles.long : undefined}
                    onClick={() => {
                      lastOut = c.code;
                      setOut(c.code);
                    }}
                  >
                    <span aria-hidden="true">{c.name.length > NAME_MAX ? `${c.name.slice(0, NAME_MAX - 1).trim()}…` : c.name}</span>
                    <span className="dq-sr">{c.name}, </span>
                    <small>{papers}</small>
                  </button>
                </h3>
                {isOut && <Out card={c} />}
              </article>
            );
          })}
        </div>
      </div>
      <Foot />
    </main>
  );
}

/** What is on the card that is out. */
function Out({ card }: { card: SubjectCard }) {
  const to = `/s/${card.code}`;
  if (card.papers === 0)
    return (
      <>
        <p>Add its first paper and the radar starts.</p>
        <div className={styles.ways}>
          <Link to={`${to}/add`}>add a paper</Link>
        </div>
      </>
    );
  return (
    <>
      {card.repeats === undefined ? <CountedRepeats card={card} /> : <Repeats n={card.repeats} papers={card.papers} />}
      <div className={styles.ways}>
        <Link to={to}>see what repeats</Link>
        <Link to={`${to}/mock`}>mock paper</Link>
        <Link to={`${to}/practice`}>practice</Link>
      </div>
    </>
  );
}

function CountedRepeats({ card }: { card: SubjectCard }) {
  const { view } = useSubjectPage(card.code);
  if (view.state === "loading") return <Line>counting what repeats…</Line>;
  if (view.state === "error") return <Line>Open it to see what repeats.</Line>;
  return <Repeats n={view.data.radar.repeatOffenders.length} papers={view.data.radar.basedOn.papers} />;
}

function Repeats({ n, papers }: { n: number; papers: number }) {
  if (n > 0)
    return (
      <Line>
        <b>{n}</b> {n === 1 ? "question keeps coming back" : "questions keep coming back"}
      </Line>
    );
  return <Line>{papers === 1 ? "One paper in. Add another one to see what comes back." : `Nothing repeats in these ${papers} papers so far.`}</Line>;
}

const Line = ({ children }: { children: ReactNode }) => <p>{children}</p>;
