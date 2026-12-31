// Home on phones and tablets ("Drop your papers", docs/PLAN-ACCOUNTS.md). A first visit has one
// thing to do: add your papers. After that your subjects are a stack of cards. Below both, the story.

import { useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { APP_NAME } from "@shared/brand";
import { EXAMPLE_CODE } from "@shared/catalog";
import { cx, vars } from "../../components/stamp/style";
import { ThemeToggle } from "../../components/ThemeToggle";
import { plural } from "../../lib/format";
import type { MySubject } from "../../lib/mine";
import { useSubjectPage } from "../../lib/subjects";
import { PhoneOpening } from "./PhoneOpening";
import { PhoneStory } from "./PhoneStory";
import { QuestionBack } from "./QuestionBack";
import styles from "./PhoneHome.module.css";

const Logo = () => (
  <h1 className={styles.mark} aria-label={APP_NAME}>
    <span aria-hidden="true">
      déjà<span> q</span>
    </span>
  </h1>
);

/** Until we know which of the two it is. */
export const Waiting = () => (
  <main className={styles.page}>
    <div className={styles.screen}>
      <header className={styles.head}>
        <Logo />
        <ThemeToggle />
      </header>
      <p role="status" className={styles.status}>
        loading the lore…
      </p>
    </div>
  </main>
);

// ---------------------------------------------------------------- first visit

/** One screen with one thing to do; scroll for how it works. start = where adding papers begins for this student. */
export function FirstVisit({ start }: { start: string }) {
  const q = useRef<HTMLElement>(null);
  const how = useRef<HTMLButtonElement>(null);
  return (
    <main className={cx(styles.page, styles.first)}>
      <div className={styles.screen}>
        <header className={styles.head}>
          <Logo />
          <span className={styles.end}>
            <Link to="/judge" className={styles.judge}>
              judging?
            </Link>
            <ThemeToggle />
          </span>
        </header>
        <h2 className={styles.title}>
          seen this <span ref={q}>q</span> before?
        </h2>
        <p className={styles.what}>déjà q finds exam questions that repeat.</p>
        <div className={styles.drop}>
          <Link to={start} className={styles.go}>
            add my papers
          </Link>
          <Link to={`/s/${EXAMPLE_CODE}`} className={styles.example}>
            try an example
          </Link>
        </div>
        <PhoneOpening q={q} tab={how} />
      </div>
      <PhoneStory start={start} how={how} />
    </main>
  );
}

// ---------------------------------------------------------------- after that

const OPEN = 318; // px: a card that is out, and what a waiting one shows of itself
const STEP = 70;
const NAME_MAX = 40;
let lastOut = ""; // the card that was out when you left the page

/** onRetry = set when the student's own subjects didn't load. */
export function Wallet({ cards, onRetry }: { cards: MySubject[]; onRetry: (() => void) | null }) {
  const [out, setOut] = useState(lastOut);
  const picked = Math.max(0, cards.findIndex((c) => c.code === out));
  return (
    <main className={styles.page}>
      <div className={styles.screen}>
        <header className={styles.head}>
          <Logo />
          <span className={styles.end}>
            <Link to="/subjects" className={styles.add}>
              + subject
            </Link>
            <ThemeToggle />
          </span>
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
              <article key={c.code} className={styles.card} data-colour={i % 4} data-solo={cards.length === 1 || undefined} style={vars({ y: isOut ? "0px" : `${OPEN + (place - 1) * STEP}px`, place })}>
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
          {cards.length === 1 && (
            <Link to="/subjects" className={styles.another}>
              + add another subject
            </Link>
          )}
        </div>
      </div>
      <PhoneStory start={null} />
    </main>
  );
}

/** What is on the card that is out. */
function Out({ card }: { card: MySubject }) {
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

function CountedRepeats({ card }: { card: MySubject }) {
  const { view } = useSubjectPage(card.code);
  if (view.state === "loading") return <Line>counting what repeats…</Line>;
  if (view.state === "error") return <Line>Open it to see what repeats.</Line>;
  return <Repeats n={view.data.radar.repeatOffenders.length} papers={view.data.radar.basedOn.papers} />;
}

function Repeats({ n, papers }: { n: number; papers: number }) {
  if (n > 0)
    return (
      <Line>
        <b>
          {n}
          <QuestionBack />
        </b>{" "}
        {n === 1 ? "question keeps coming back" : "questions keep coming back"}
      </Line>
    );
  return <Line>{papers === 1 ? "One paper in. Add another one to see what comes back." : `Nothing repeats in these ${papers} papers so far.`}</Line>;
}

const Line = ({ children }: { children: ReactNode }) => <p>{children}</p>;
