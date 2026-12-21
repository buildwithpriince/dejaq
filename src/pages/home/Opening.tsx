// The opening screen of the PC landing. The headline itself is in the cover (DesktopHome.tsx),
// because the page zooms through its q. This is everything below it: what déjà q does, in one
// sentence over three panels. A q jumps out of the headline and lands on each of them, and the
// panel then does what it says. It plays once and rests.
//
// It is a drawing without years, subjects or real questions, so it never has to change.

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link } from "react-router";
import { EXAMPLE_CODE } from "@shared/catalog";
import { Disclaimer } from "../../components/Disclaimer";
import { ArrowRight } from "../../components/Icons";
import { cx, vars } from "../../components/stamp/style";
import { HEADLINE, headlineAt, Q } from "./headline";
import { flight, middle } from "./hops";
import home from "./DesktopHome.module.css";
import styles from "./Opening.module.css";

type Props = {
  active: boolean;
  still: boolean;
  /** Where adding papers begins for this student. */
  start: string;
  /** Has subjects already: goes to them instead. */
  returning: boolean;
  onHow: () => void;
};

const WAIT = 1300; // ms: the letters and panels arrive first
const LANDINGS = 3;
const SQUASH: Keyframe[] = [
  { transform: "none" },
  { transform: "scale(1.16, .7)", offset: 0.55 },
  { transform: "scale(.9, 1.16)", offset: 0.75 },
  { transform: "none" },
];

export function Opening({ active, still, start, returning, onHow }: Props) {
  const panels = useRef<HTMLDivElement>(null);
  const [landed, play] = useFlight(panels, active, still);

  return (
    <div className={cx(styles.opening, active && styles.on)}>
      <div className={styles.dots} />
      <div className={styles.intro}>
        <h2 className={home.srOnly}>{HEADLINE}</h2>
        <p>Past papers repeat themselves. déjà q finds the questions that keep coming back and turns them into practice.</p>
        <Link to={returning ? "/#subjects" : start} className={styles.start} viewTransition={!returning}>
          {returning ? "my subjects" : "add my papers"}
        </Link>
        <button type="button" className={home.how} onClick={onHow}>
          see how it works
        </button>
        {!still && (
          <button type="button" className={home.how} onClick={play}>
            play it again
          </button>
        )}
      </div>

      <div className={styles.room}>
        <div ref={panels} className={styles.panels} data-landed={landed}>
          <Panel i={0} landed={landed > 0} title={["drop your", "papers in."]}>
            <div className={styles.fan} aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} style={vars({ i })}>
                  {[80, 58, 88, 44, 72, 86, 52].map((width) => (
                    <Bar key={width} width={width} />
                  ))}
                </div>
              ))}
            </div>
          </Panel>
          <Panel i={1} landed={landed > 1} title={["we catch", "the repeats."]}>
            <ul className={styles.catch} aria-hidden="true">
              {[64, 82, 64, 50, 64].map((width, i) => (
                <li key={i} data-hit={i % 2 === 0 ? "" : undefined} style={vars({ i })}>
                  <b>q</b>
                  <Bar width={width} />
                </li>
              ))}
            </ul>
          </Panel>
          <Panel i={2} landed={landed > 2} title={["you practise", "those first."]}>
            <Link to={`/s/${EXAMPLE_CODE}/mock`} className={cx(home.lockIn, styles.lockIn)} viewTransition>
              try one
              <span className={home.arrow}>
                <ArrowRight size={22} />
              </span>
            </Link>
            <div className={styles.practice} aria-hidden="true">
              {[72, 84, 60].map((width) => (
                <p key={width}>
                  <b>q</b>
                  <Bar width={width} />
                </p>
              ))}
            </div>
          </Panel>
          <b className={styles.ball} data-ball aria-hidden="true">
            q
          </b>
        </div>
      </div>
      <Disclaimer className={styles.disclaimer} />
    </div>
  );
}

const Bar = ({ width }: { width: number }) => <i className={styles.bar} style={vars({ width: `${width}%` })} />;

const Panel = ({ i, landed, title, children }: { i: number; landed: boolean; title: [string, string]; children: ReactNode }) => (
  <section className={styles.panel} style={vars({ i })}>
    <h3>
      {title[0]} <br />
      {title[1]}
    </h3>
    <b className={cx(styles.spot, landed && styles.landed)} data-spot aria-hidden="true">
      q
    </b>
    {children}
  </section>
);

/** Sends the q from the headline to every panel. Gives how many it has landed on, and a replay. */
function useFlight(panels: RefObject<HTMLDivElement | null>, active: boolean, still: boolean): [number, () => void] {
  const [landed, setLanded] = useState(0);
  const played = useRef(false);
  const stop = useRef(() => {});

  const play = () => {
    stop.current();
    played.current = true;
    setLanded(0);
    const el = panels.current!;
    const stage = el.closest<HTMLElement>("[data-scene]")!;
    const [box, all] = [el.getBoundingClientRect(), stage.getBoundingClientRect()];
    const line = headlineAt(all.width, all.height);
    const from = { x: line.x + (Q.start + Q.x) * line.em - (box.left - all.left), y: line.y - Q.y * line.em - (box.top - all.top) };
    const hops = [...el.querySelectorAll("[data-spot]")].map((spot, i) => ({
      ...middle(spot, el),
      top: i === 0 ? from.y - 30 : -20,
      ms: i === 0 ? 760 : 820,
    }));
    const { frames, ms, lands } = flight(from, hops);
    const ball = el.querySelector("[data-ball]")!.animate(frames, { duration: ms });
    const jump = stage.querySelector("[data-q]")?.animate(SQUASH, { duration: 460, easing: "ease-in-out" });
    const timers = lands.map((t, i) => window.setTimeout(() => setLanded(i + 1), t));
    stop.current = () => {
      timers.forEach(clearTimeout);
      ball.cancel();
      jump?.cancel();
    };
  };

  useEffect(() => {
    if (still || played.current) return setLanded(LANDINGS);
    if (!active) return;
    const timer = window.setTimeout(play, WAIT);
    return () => clearTimeout(timer);
  }, [active, still]);
  useEffect(() => {
    if (active) return () => stop.current(); // gone from the screen: the rest is not played
  }, [active]);

  return [landed, play];
}
