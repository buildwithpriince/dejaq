// The hook on a phone: four papers slapped on top of each other, and the same q turning
// up on every one of them. Then it drops behind the tab that asks who it is: the answer is a
// scroll away (PhoneStory.tsx). It plays once and then rests; a tap plays it again.

import { useEffect, useRef, type RefObject } from "react";
import { vars } from "../../components/stamp/style";
import { STILL, useMedia } from "../../lib/useMedia";
import { BUMP, flight, middle, POP, type Hop } from "./hops";
import styles from "./PhoneHome.module.css";

/** How often you have met the q. No years, papers or subject, so it never gets old. The words are the ones of the PC opening. */
const TIMES = [
  { times: 1, says: "new here" },
  { times: 2, says: "wait, you again" },
  { times: 3, says: "rent free" },
  { times: 4, says: "main character" },
];
const DEALT = 1000; // ms: the cards are all there

/** q = the q in the headline, tab = where it drops behind. */
export function PhoneOpening({ q, tab }: { q: RefObject<HTMLElement | null>; tab: RefObject<HTMLElement | null> }) {
  const still = useMedia(STILL);
  const stage = useRef<HTMLDivElement>(null);
  const play = useRef(() => {});

  useEffect(() => {
    const root = stage.current!;
    const all = (name: string) => [...root.querySelectorAll<HTMLElement>(`[data-${name}]`)];
    let running: Animation[] = [];
    const rest = () => {
      for (const a of running) a.cancel();
      running = [];
      root.dataset.phase = "done";
    };
    play.current = () => {
      if (still) return;
      rest();
      const start = middle(q.current!, root);
      const spots = all("chip").map((chip) => middle(chip, root));
      const { clientWidth: width, clientHeight: height } = root;
      const lift = height * 0.1;
      const hops: Hop[] = spots.map((p, i) => ({ ...p, top: (i === 0 ? start.y : spots[i - 1]!.y) - lift, ms: i === 0 ? 620 : 400 }));
      const { frames, ms, lands } = flight(start, [...hops, { x: width / 2, y: height + 40, top: spots.at(-1)!.y - lift, ms: 460 }]);
      const run = (el: Element | null | undefined, keys: Keyframe[], duration: number, delay = 0, easing = "ease-out") =>
        el && running.push(el.animate(keys, { duration, delay, easing, fill: "backwards" }));
      run(all("ball")[0], frames, ms, 0, "linear");
      run(q.current, [{ transform: "none" }, { transform: "scale(1.2, 0.7)", offset: 0.4 }, { transform: "scale(0.9, 1.15)", offset: 0.7 }, { transform: "none" }], 460);
      all("says").forEach((el, i) => run(el, POP, 420, lands[i]));
      all("line").forEach((el, i) => run(el, BUMP, 420, lands[i]));
      run(tab.current, [{ transform: "none" }, { transform: "translateY(7px) scale(1.06, 0.92)", offset: 0.3 }, { transform: "translateY(-5px)", offset: 0.65 }, { transform: "none" }], 520, lands.at(-1)! - 120);
    };

    root.dataset.phase = still ? "done" : "wait";
    const timer = still ? 0 : window.setTimeout(() => play.current(), DEALT);
    return () => {
      clearTimeout(timer);
      rest();
    };
  }, [still, q, tab]);

  return (
    <div ref={stage} className={styles.stage} data-phase="wait" aria-hidden="true" onClick={() => play.current()}>
      <div className={styles.pile}>
        {TIMES.map(({ times, says }, i) => (
          <div key={times} className={styles.sheet} style={vars({ i })}>
            <div>
              <p data-line>
                <strong>{times}×</strong>
                <span className={styles.says} data-says>
                  <em data-chip>q</em>
                  {says}
                </span>
              </p>
            </div>
          </div>
        ))}
        <em className={styles.ball} data-ball>
          q
        </em>
      </div>
    </div>
  );
}
