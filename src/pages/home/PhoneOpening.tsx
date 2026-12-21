// The first screen of the phone home says what déjà q does: one sentence over three big cards,
// slapped on top of each other. The q jumps out of the headline and lands on each card, which then
// does what it says, and drops behind the tab that shows how it works (PhoneStory.tsx). The same
// sentence as on a PC (Opening.tsx). It plays once and then rests; a tap plays it again.

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { vars } from "../../components/stamp/style";
import { STILL, useMedia } from "../../lib/useMedia";
import { BUMP, flight, middle, type Hop } from "./hops";
import styles from "./PhoneHome.module.css";

const DEALT = 900; // ms: the cards are all there

const Lines = ({ widths }: { widths: number[] }) => widths.map((width, i) => <i key={i} style={vars({ width: `${width}%` })} />);

/** What a card says, and the drawing that acts it out. */
const CARDS: { says: [string, string]; drawing: ReactNode }[] = [
  {
    says: ["drop your", "papers in."],
    drawing: [0, 1, 2].map((i) => (
      <span key={i} className={styles.paper} style={vars({ i })}>
        <Lines widths={[80, 55, 90, 65]} />
      </span>
    )),
  },
  {
    says: ["we catch", "the repeats."],
    drawing: [0, 1, 2].map((i) => (
      <span key={i} className={styles.row} data-hit={i !== 1 ? "" : undefined} style={vars({ i })}>
        <Lines widths={[i === 1 ? 62 : 78]} />
      </span>
    )),
  },
  {
    says: ["you practise", "those first."],
    drawing: (
      <span className={styles.practice}>
        {[0, 1, 2].map((i) => (
          <span key={i}>
            <em>q</em>
            <Lines widths={[[62, 48, 56][i]!]} />
          </span>
        ))}
      </span>
    ),
  },
];

/** q = the q in the headline, tab = where it drops behind. */
export function PhoneOpening({ q, tab }: { q: RefObject<HTMLElement | null>; tab: RefObject<HTMLElement | null> }) {
  const still = useMedia(STILL);
  const stage = useRef<HTMLDivElement>(null);
  const play = useRef(() => {});

  useEffect(() => {
    const root = stage.current!;
    const all = (name: string) => [...root.querySelectorAll<HTMLElement>(`[data-${name}]`)];
    let running: Animation[] = [];
    let timers: number[] = [];
    const rest = () => {
      for (const a of running) a.cancel();
      timers.forEach(clearTimeout);
      [running, timers] = [[], []];
      root.dataset.phase = "done";
      root.dataset.landed = String(CARDS.length);
    };
    play.current = () => {
      if (still) return;
      rest();
      root.dataset.landed = "0";
      const start = middle(q.current!, root);
      const spots = all("drawing").map((el) => middle(el, root));
      const { clientWidth: width, clientHeight: height } = root;
      const lift = height * 0.12;
      const hops: Hop[] = spots.map((p, i) => ({ ...p, top: (i === 0 ? start.y : spots[i - 1]!.y) - lift, ms: i === 0 ? 640 : 620 }));
      const { frames, ms, lands } = flight(start, [...hops, { x: width / 2, y: height + 40, top: spots.at(-1)!.y - lift, ms: 460 }]);
      const run = (el: Element | null | undefined, keys: Keyframe[], duration: number, delay = 0, easing = "ease-out") =>
        el && running.push(el.animate(keys, { duration, delay, easing, fill: "backwards" }));
      run(all("ball")[0], frames, ms, 0, "linear");
      run(q.current, [{ transform: "none" }, { transform: "scale(1.2, 0.7)", offset: 0.4 }, { transform: "scale(0.9, 1.15)", offset: 0.7 }, { transform: "none" }], 460);
      all("line").forEach((el, i) => run(el, BUMP, 420, lands[i]));
      timers = CARDS.map((_, i) => window.setTimeout(() => (root.dataset.landed = String(i + 1)), lands[i]));
      run(tab.current, [{ transform: "none" }, { transform: "translateY(7px) scale(1.06, 0.92)", offset: 0.3 }, { transform: "translateY(-5px)", offset: 0.65 }, { transform: "none" }], 520, lands.at(-1)! - 120);
    };

    root.dataset.phase = still ? "done" : "wait";
    root.dataset.landed = still ? String(CARDS.length) : "0";
    const timer = still ? 0 : window.setTimeout(() => play.current(), DEALT);
    return () => {
      clearTimeout(timer);
      rest();
    };
  }, [still, q, tab]);

  return (
    <div ref={stage} className={styles.stage} data-phase="wait" data-landed="0" onClick={() => play.current()}>
      <div className={styles.pile}>
        {CARDS.map(({ says, drawing }, i) => (
          <div key={i} className={styles.sheet} style={vars({ i })}>
            <div>
              <p data-line>
                <strong>
                  {says[0]} <br />
                  {says[1]}
                </strong>
                <span className={styles.drawing} data-drawing aria-hidden="true">
                  {drawing}
                </span>
              </p>
            </div>
          </div>
        ))}
        <em className={styles.ball} data-ball aria-hidden="true">
          q
        </em>
      </div>
    </div>
  );
}
