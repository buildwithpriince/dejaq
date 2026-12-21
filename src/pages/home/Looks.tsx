// PREVIEW, not for main: three new openings for the PC landing, /?look=1 to 3. Each one sits
// under the same headline, so the page still zooms through its q into the question wall.
// They say what déjà q does without years or real papers.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { EXAMPLE_CODE } from "@shared/catalog";
import { Disclaimer } from "../../components/Disclaimer";
import { ArrowRight } from "../../components/Icons";
import { cx, vars } from "../../components/stamp/style";
import { HEADLINE, headlineAt, Q } from "./headline";
import { flight, middle } from "./hops";
import home from "./DesktopHome.module.css";
import open from "./Opening.module.css";
import styles from "./Looks.module.css";

type Props = { look: string; active: boolean; still: boolean; start: string; returning: boolean; onHow: () => void };
type Scene = { active: boolean; still: boolean };

const TryOne = () => (
  <Link to={`/s/${EXAMPLE_CODE}/mock`} className={cx(home.lockIn, open.lockIn, styles.tryOne)} viewTransition data-lock>
    try one
    <span className={home.arrow}>
      <ArrowRight size={22} />
    </span>
  </Link>
);

export function Looks({ look, active, still, start, returning, onHow }: Props) {
  const Body = look === "1" ? Steps : look === "2" ? Marker : Scan;
  return (
    <div className={cx(open.opening, active && open.on)} data-look={look}>
      <div className={open.dots} />
      <div className={open.intro}>
        <h2 className={home.srOnly}>{HEADLINE}</h2>
        <p>Past papers repeat themselves. déjà q finds the questions that keep coming back and turns them into practice.</p>
        <Link to={returning ? "/#subjects" : start} className={open.start} viewTransition={!returning}>
          {returning ? "my subjects" : "add my papers"}
        </Link>
        <button type="button" className={home.how} onClick={onHow}>
          see how it works
        </button>
      </div>
      <div className={cx(styles.room, active && styles.here, look !== "1" && styles.wide)}>
        <Body key={look} active={active} still={still} />
      </div>
      <Disclaimer className={cx(open.disclaimer, styles.note)} />
    </div>
  );
}

/** Counts up through the given times (ms) once the opening is there. It never plays twice. */
function usePhase({ active, still }: Scene, times: number[]): number {
  const [phase, setPhase] = useState(0);
  const plan = useRef(times).current;
  useEffect(() => {
    if (still) return setPhase(plan.length);
    if (!active) return;
    const timers = plan.map((ms, i) => window.setTimeout(() => setPhase((p) => Math.max(p, i + 1)), ms));
    return () => timers.forEach(clearTimeout);
  }, [active, still, plan]);
  return phase;
}

const Bars = ({ widths }: { widths: number[] }) => widths.map((width, i) => <i key={i} className={styles.bar} style={vars({ width: `${width}%` })} />);

// ---------------------------------------------------------------- 1: the whole product in one sentence

const WAIT = 1300;

function Steps(scene: Scene) {
  const { active, still } = scene;
  const root = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState(0);
  const done = useRef(false);

  useEffect(() => {
    const el = root.current!;
    const ball = el.querySelector<HTMLElement>("[data-ball]")!;
    if (still || done.current) return setPhase(3);
    if (!active) return;
    let play: Animation | undefined;
    const timers = [
      window.setTimeout(() => {
        const stage = el.closest<HTMLElement>("[data-scene]")!;
        const [box, all] = [el.getBoundingClientRect(), stage.getBoundingClientRect()];
        const line = headlineAt(all.width, all.height);
        const from = { x: line.x + (Q.start + Q.x) * line.em - (box.left - all.left), y: line.y - Q.y * line.em - (box.top - all.top) };
        const to = [...el.querySelectorAll("[data-land]")].map((n) => middle(n, el));
        const { frames, ms, lands } = flight(from, to.map((p, i) => ({ ...p, top: i === 0 ? from.y - 30 : -20, ms: i === 0 ? 760 : 820 })));
        play = ball.animate(frames, { duration: ms, fill: "backwards" });
        done.current = true;
        lands.forEach((t, i) => timers.push(window.setTimeout(() => setPhase(i + 1), t)));
      }, WAIT),
    ];
    return () => {
      timers.forEach(clearTimeout);
      play?.cancel();
    };
  }, [active, still]);

  return (
    <div ref={root} className={styles.steps} data-phase={phase}>
      <Step i={0} landed={phase > 0} title={["drop your", "papers in."]}>
        <div className={styles.fan} aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} style={vars({ i })}>
              <Bars widths={[80, 58, 88, 44, 72, 86, 52]} />
            </div>
          ))}
        </div>
      </Step>
      <Step i={1} landed={phase > 1} title={["we catch", "the repeats."]}>
        <ul className={styles.catch} aria-hidden="true">
          {[1, 0, 1, 0, 1].map((hit, i) => (
            <li key={i} data-hit={hit ? "" : undefined} style={vars({ i })}>
              <b>q</b>
              <Bars widths={[hit ? 64 : [0, 82, 0, 50][i]!]} />
            </li>
          ))}
        </ul>
      </Step>
      <Step i={2} landed={phase > 2} title={["you practise", "those first."]}>
        <TryOne />
        <div className={styles.sheet} aria-hidden="true">
          {[72, 84, 60].map((w) => (
            <p key={w}>
              <b>q</b>
              <Bars widths={[w]} />
            </p>
          ))}
        </div>
      </Step>
      <b className={styles.ball} data-ball aria-hidden="true">
        q
      </b>
    </div>
  );
}

const Step = ({ i, landed, title, children }: { i: number; landed: boolean; title: string[]; children: ReactNode }) => (
  <section className={styles.step} style={vars({ i })}>
    <h3>
      {title[0]}
      <br />
      {title[1]}
    </h3>
    <b className={cx(styles.land, landed && styles.landed)} data-land aria-hidden="true">
      q
    </b>
    {children}
  </section>
);

// ---------------------------------------------------------------- 2: the highlighter

const ROWS: (string | [string, string, string])[] = [
  ["State ", "the law of demand", " and draw its curve."],
  "Derive the lens maker's formula.",
  ["Explain ", "the law of demand", " with an example."],
  "What makes a contract void?",
  ["What is ", "the law of demand", "? List its exceptions."],
  "Describe the cardiac cycle.",
];

function Marker(scene: Scene) {
  const phase = usePhase(scene, [1500, 2200, 2900, 3600]);
  let n = 0;
  return (
    <div className={styles.marker} data-phase={phase}>
      <p className={styles.label}>your past papers</p>
      <ul className={styles.rows} aria-hidden="true">
        {ROWS.map((row, i) => {
          const hit = typeof row !== "string";
          if (hit) n++;
          return (
            <li key={i} data-on={hit ? phase >= n || undefined : undefined} data-dim={!hit && phase >= 3 ? "" : undefined} style={vars({ i, side: i % 2 ? 1 : -1 })}>
              <span>
                {hit ? (
                  <>
                    {row[0]}
                    <mark>{row[1]}</mark>
                    {row[2]}
                  </>
                ) : (
                  row
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <div className={styles.card} data-on={phase >= 4 || undefined}>
        <p className={styles.from}>your practice paper</p>
        <p className={styles.found}>
          <b>q</b>the law of demand
        </p>
        <p className={styles.times}>came back 3 times. start with it.</p>
        <TryOne />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 3: try it yourself

const SHEETS = [
  ["star", "q", "square", "cross", "round"],
  ["q", "round", "drop", "square", "kite"],
  ["tri", "half", "q", "slab", "bean"],
];
const FOUND = [
  { shape: "q", times: 3 },
  { shape: "square", times: 2 },
  { shape: "round", times: 2 },
];
const Shape = ({ is }: { is: string }) => (is === "q" ? <b className={styles.q}>q</b> : <i className={styles.shape} data-shape={is} />);

function Scan({ still }: Scene) {
  const [state, setState] = useState<"" | "scan" | "done">("");
  useEffect(() => {
    if (state !== "scan") return;
    const t = window.setTimeout(() => setState("done"), still ? 0 : 1700);
    return () => clearTimeout(t);
  }, [state, still]);
  return (
    <div className={styles.scan} data-state={state}>
      <div className={styles.hand} aria-hidden="true">
        {SHEETS.map((sheet, p) => (
          <div key={p} style={vars({ i: p })}>
            {sheet.map((shape, r) => (
              <p key={shape} data-hit={FOUND.some((f) => f.shape === shape) ? shape : undefined} style={vars({ p })}>
                <Shape is={shape} />
                <i className={styles.bar} style={vars({ width: `${[62, 44, 70, 52, 36][(r * 2 + p) % 5]}%` })} />
              </p>
            ))}
          </div>
        ))}
        <span className={styles.beam} />
      </div>
      <div className={styles.result} role="status">
        <h3>{state === "done" ? "clocked it." : state === "scan" ? "reading..." : "what keeps coming back?"}</h3>
        {state === "done" ? (
          <>
            <ul>
              {FOUND.map(({ shape, times }, i) => (
                <li key={shape} style={vars({ i })}>
                  <Shape is={shape} />
                  <span className={styles.count} aria-hidden="true">
                    {[1, 2, 3].map((t) => (
                      <i key={t} data-on={t <= times || undefined} />
                    ))}
                  </span>
                  <span>{times} of 3 papers</span>
                </li>
              ))}
            </ul>
            <TryOne />
          </>
        ) : (
          <button type="button" className={styles.find} aria-disabled={state === "scan"} onClick={() => setState((s) => s || "scan")}>
            find the repeats
          </button>
        )}
      </div>
    </div>
  );
}

/** Only for the preview: jump between the looks. */
export const LookSwitch = ({ look }: { look: string }) => (
  <nav className={styles.switch} aria-label="Preview">
    {["1", "2", "3"].map((n) => (
      <a key={n} href={`/?look=${n}`} aria-current={n === look ? "page" : undefined}>
        {n}
      </a>
    ))}
    <a href="/?look=old" aria-current={look === "old" ? "page" : undefined}>
      now
    </a>
  </nav>
);
