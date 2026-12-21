// The phone home below its first screen: what déjà q does, told while you scroll. The browser does
// the scrolling: panels slide over each other (sticky), the rows of questions follow the scroll
// where it can do that by itself, and the rest moves once when it comes into view. Same made-up
// questions as on a PC (example.ts), and it says so.

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link } from "react-router";
import { EXAMPLE_CODE } from "@shared/catalog";
import { Disclaimer } from "../../components/Disclaimer";
import { cx, vars } from "../../components/stamp/style";
import { yy } from "../../lib/format";
import { EXAMPLE, WALL } from "./example";
import styles from "./PhoneStory.module.css";

const TOPICS = EXAMPLE.topics.slice(0, 5);
const MOST = Math.max(...TOPICS.flatMap((t) => t.marks));

/** start = where adding papers begins; null for someone who has subjects. how = the tab that peeks over the bar: on a first visit it is the cliffhanger. */
export function PhoneStory({ start, how }: { start: string | null; how?: RefObject<HTMLButtonElement> }) {
  const story = useRef<HTMLElement>(null);
  return (
    <section ref={story} className={styles.story} aria-label="How it works">
      <Scene className={styles.same}>
        <button ref={how} type="button" className={styles.how} onClick={() => story.current?.scrollIntoView()}>
          {how ? "okay, who is this q?" : "how it works"}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 4v16M5 13l7 7 7-7" />
          </svg>
        </button>
        <h2>same question. three different years.</h2>
        <p>The words change, the question doesn't. We call these repeat offenders.</p>
        <ol>
          {EXAMPLE.askings.map(({ year, text: [before, shared, after] }, i) => (
            <li key={year} style={vars({ i, side: i % 2 ? 1 : -1 })}>
              <b>{year}</b>
              <span>
                {before} <mark>{shared}</mark>
                {after.startsWith("?") ? "" : " "}
                {after}
              </span>
            </li>
          ))}
        </ol>
      </Scene>

      <Scene className={styles.read}>
        <h2>every question, read.</h2>
        <p>Add your past papers, any subject. Every question gets sorted by topic and weighed by marks.</p>
        <div className={styles.wall} aria-hidden="true">
          {WALL.slice(0, 5).map((row, r) => (
            <div key={r} style={vars({ from: r % 2 ? "-68%" : "-4%", to: r % 2 ? "-4%" : "-68%" })}>
              {row.map(([year, text]) => (
                <span key={text}>
                  <b>{yy(year)}</b>
                  {text}
                </span>
              ))}
            </div>
          ))}
        </div>
      </Scene>

      <Scene className={styles.pattern}>
        <h2>now zoom out. that's the pattern.</h2>
        <p>Every topic, every year. The greener the square, the more marks it got. This one is made up.</p>
        <div className={styles.grid} aria-hidden="true">
          <span />
          {EXAMPLE.years.map((y) => (
            <b key={y}>{yy(y)}</b>
          ))}
          {TOPICS.map((t, r) => [
            <span key={t.topic}>{t.topic}</span>,
            ...t.marks.map((m, i) => (
              <i key={`${t.topic}${i}`} className={m === 0 ? styles.none : undefined} style={vars({ n: r + i, light: `${Math.round((m / MOST) * 100)}%` })}>
                {m || ""}
              </i>
            )),
          ])}
        </div>
        <Link to={`/s/${EXAMPLE_CODE}`} className={styles.real}>
          see a real one
        </Link>
      </Scene>

      <Scene className={styles.end}>
        {start && (
          <>
            <h2>your turn.</h2>
            <p>One paper is enough to start.</p>
            <Link to={start} className={styles.begin}>
              start with one paper
            </Link>
          </>
        )}
        <footer>
          <Disclaimer />
          <Link to="/subjects">all subjects</Link>
          <Link to="/privacy">privacy</Link>
        </footer>
      </Scene>
    </section>
  );
}

/** One panel. Its things move into place the first time you see it. */
function Scene({ className, children }: { className: string | undefined; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        setSeen(true);
        watch.disconnect();
      },
      { threshold: 0.4 },
    );
    watch.observe(el.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={el} className={cx(styles.scene, className)} data-seen={seen}>
      {children}
    </div>
  );
}
