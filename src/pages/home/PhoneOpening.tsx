// The first thing a new student sees on a phone: a q jumps out of the headline, lands on every
// past paper and drops into the story below. The same idea as on a PC (Opening.tsx), in its own size.
// It plays once and then rests; a tap on the papers plays it again.

import { useEffect, useRef, type RefObject } from "react";
import { vars } from "../../components/stamp/style";
import { STILL, useMedia } from "../../lib/useMedia";
import { BUMP, curve, flight, middle, POP, reveal, type Hop } from "./hops";
import styles from "./PhoneHome.module.css";

/** A drawing of past papers, no real ones: it fits every subject. down = where on it the q is (0 to 1). */
const SHEETS = [
  { year: 2023, down: 0.12 },
  { year: 2024, down: 0.62 },
  { year: 2025, down: 0.3 },
  { year: 2026, down: 0.5 },
];
const LINES = 9;
const DEALT = 1050; // ms: the papers are all there

/** q = the q in the headline, go = the tab it drops behind. */
export function PhoneOpening({ q, go }: { q: RefObject<HTMLElement | null>; go: RefObject<HTMLElement | null> }) {
  const still = useMedia(STILL);
  const stage = useRef<HTMLDivElement>(null);
  const play = useRef(() => {});

  useEffect(() => {
    const root = stage.current!;
    const all = (name: string) => [...root.querySelectorAll<HTMLElement>(`[data-${name}]`)];
    const [chips, sheets] = [all("chip"), all("sheet")];
    const [ball, cover, line] = [all("ball")[0]!, all("cover")[0]!, all("line")[0]!];
    let running: Animation[] = [];

    /** From paper to paper, over their tops. */
    const path = () => {
      const spots = chips.map((chip) => middle(chip, root));
      const hops: Hop[] = spots.slice(1).map((p) => ({ ...p, top: 2, ms: 470 }));
      for (const p of root.querySelectorAll("path")) p.setAttribute("d", curve(spots[0]!, hops));
      return { first: spots[0]!, hops };
    };
    const rest = () => {
      for (const a of running) a.cancel();
      running = [];
      root.dataset.phase = "done";
    };
    play.current = () => {
      if (still) return;
      rest();
      const { first, hops } = path();
      const { clientWidth: width, clientHeight: height } = root;
      const way: Hop[] = [{ ...first, top: middle(q.current!, root).y - 24, ms: 680 }, ...hops, { x: width / 2, y: height + 60, top: 20, ms: 520 }];
      const { frames, ms, lands } = flight(middle(q.current!, root), way);
      const run = (el: Element | null, keys: Keyframe[], duration: number, delay = 0, easing = "ease-out") =>
        el && running.push(el.animate(keys, { duration, delay, easing, fill: "backwards" }));
      run(ball, frames, ms, 0, "linear");
      run(q.current, [{ transform: "none" }, { transform: "scale(1.2, 0.7)", offset: 0.4 }, { transform: "scale(0.9, 1.15)", offset: 0.7 }, { transform: "none" }], 460);
      const trail = reveal(first, hops, width);
      run(cover, trail.cover, trail.ms, lands[0], "linear");
      run(line, trail.line, trail.ms, lands[0], "linear");
      chips.forEach((chip, i) => run(chip, POP, 440, lands[i]));
      sheets.forEach((sheet, i) => run(sheet, BUMP, 520, lands[i]));
      run(go.current, [{ transform: "none" }, { transform: "scale(1.05)", offset: 0.4 }, { transform: "none" }], 460, lands.at(-1)! - 160);
    };

    // The screen turned or the address bar went away: the line follows the papers.
    let size = "";
    const resized = new ResizeObserver(() => {
      const now = `${root.clientWidth} ${root.clientHeight}`;
      if (now === size) return;
      if (size && root.dataset.phase === "done") rest();
      size = now;
      if (root.dataset.phase === "done") path();
    });
    root.dataset.phase = still ? "done" : "wait";
    resized.observe(root);
    const timer = still ? 0 : window.setTimeout(() => play.current(), DEALT);
    return () => {
      clearTimeout(timer);
      resized.disconnect();
      rest();
    };
  }, [still, q, go]);

  return (
    <div ref={stage} className={styles.stage} data-phase="wait" aria-hidden="true" onClick={() => play.current()}>
      {SHEETS.map(({ year, down }, i) => (
        <div key={year} className={styles.sheet} style={vars({ i, down })}>
          <div data-sheet>
            <strong>{year}</strong>
            {Array.from({ length: LINES }, (_, n) => (
              <i key={n} />
            ))}
          </div>
          <em data-chip>q</em>
        </div>
      ))}
      <div className={styles.cover} data-cover>
        <svg data-line>
          <path />
          <path />
        </svg>
      </div>
      <em className={styles.ball} data-ball>
        q
      </em>
    </div>
  );
}
