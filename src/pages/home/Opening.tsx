// The opening screen of the PC landing. The headline itself is in the cover (DesktopHome.tsx),
// because the page zooms through its q. This is everything below it: the past papers,
// your practice paper, and a q that jumps out of the headline and bounces through them.
// The line it draws is the point: the same question, every year, into your practice.
//
// The papers are a drawing (no real questions), so they fit any subject.

import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { EXAMPLE_CODE } from "@shared/catalog";
import { Disclaimer } from "../../components/Disclaimer";
import { ArrowRight } from "../../components/Icons";
import { cx, vars } from "../../components/stamp/style";
import { EXAMPLE } from "./example";
import { HEADLINE, headlineAt, Q } from "./headline";
import home from "./DesktopHome.module.css";
import styles from "./Opening.module.css";

const MARKS = [7, 5, 10, 7, 5, 10];
/** Per paper: where the q lands, what its sticker says, and how long the lines are (%). */
const PAPERS = [
  { hit: 1, says: "new here", lines: [72, 50, 84, 60, 76, 48] },
  { hit: 3, says: "wait, you again", lines: [58, 80, 46, 70, 62, 82] },
  { hit: 0, says: "rent free", lines: [66, 78, 52, 86, 60, 70] },
  { hit: 2, says: "main character", lines: [82, 56, 74, 48, 80, 64] },
];
const PRACTICE = { hit: 0, says: "got you", lines: [70, 84, 56] };

type Props = {
  active: boolean;
  still: boolean;
  /** Where adding papers begins for this student. */
  start: string;
  /** Has subjects already: goes to them instead. */
  returning: boolean;
  onHow: () => void;
};

export function Opening({ active, still, start, returning, onHow }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const bounce = useRef<Bounce | null>(null);

  useEffect(() => {
    const b = new Bounce(root.current!, still);
    bounce.current = b;
    return () => b.stop();
  }, [still]);
  useEffect(() => bounce.current?.show(active), [active, still]);

  return (
    <div ref={root} className={cx(styles.opening, active && styles.on)}>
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
          <button type="button" className={home.how} onClick={() => bounce.current?.play()}>
            bounce it again
          </button>
        )}
      </div>

      <div className={styles.papers} data-papers>
        {EXAMPLE.years.map((year, i) => (
          <div key={i} className={styles.lift} style={vars({ i })} aria-hidden="true">
            <div className={styles.paper} data-paper>
              <p className={styles.year}>{year}</p>
              <Lines {...PAPERS[i]!} />
            </div>
          </div>
        ))}
        <div className={cx(styles.lift, styles.practice)} style={vars({ i: PAPERS.length })}>
          <div className={styles.paper} data-paper>
            <p className={styles.yours}>
              your practice
              <br />
              paper
            </p>
            <Lines {...PRACTICE} />
            <Link to={`/s/${EXAMPLE_CODE}/mock`} className={cx(home.lockIn, styles.lockIn)} viewTransition data-lock>
              try one
              <span className={home.arrow}>
                <ArrowRight size={22} />
              </span>
            </Link>
          </div>
        </div>
      </div>

      <svg className={styles.trail} aria-hidden="true">
        <path data-trail />
        <path data-trail />
      </svg>
      <div aria-hidden="true">
        {[...PAPERS, PRACTICE].map((p) => (
          <span key={p.says} className={styles.sticker} data-sticker>
            <b>q</b>
            {p.says}
          </span>
        ))}
      </div>
      <svg className={styles.ball} aria-hidden="true">
        <path data-ball d={Q.path} />
      </svg>
      <Disclaimer className={styles.disclaimer} />
    </div>
  );
}

/** The questions of a paper, as lines. The one the q lands on is left empty for its sticker. */
function Lines({ hit, lines }: { hit: number; lines: number[] }) {
  return (
    <ol className={styles.lines} aria-hidden="true">
      {lines.map((width, i) => (
        <li key={i} data-hit={i === hit ? "" : undefined}>
          <span>Q{i + 1}</span>
          {i !== hit && <i style={vars({ width: `${width * 0.72}%` })} />}
          <span>{MARKS[i]}</span>
        </li>
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------- the bounce

type Point = { x: number; y: number };

const HOPS = [880, 640, 640, 640, 640]; // ms: the jump out of the headline, then from paper to paper
const REST = 70; // ms on the ground
const WAVES = 3; // after landing, the stickers hop a few more times and then stay still
const TILT = [-4, 3, -3, 4, -3];

/** Moves the q, draws its line and drops the stickers. Runs only while the opening is on screen. */
class Bounce {
  private readonly stage: HTMLElement;
  private readonly ball: SVGPathElement;
  private readonly trail: SVGPathElement[];
  private readonly stickers: HTMLElement[];
  private readonly papers: HTMLElement[];
  private readonly hits: HTMLElement[];
  private readonly resized: ResizeObserver;
  private points: Point[] = [];
  private spots: string[] = []; // transform of every sticker at rest
  private size = { from: 1, to: 1, top: 0 };
  private state: "new" | "playing" | "done" = "new";
  private frame = 0;
  private timer = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly still: boolean,
  ) {
    const all = <E extends Element>(name: string) => [...root.querySelectorAll<E>(`[data-${name}]`)];
    this.stage = root.parentElement!;
    this.ball = all<SVGPathElement>("ball")[0]!;
    this.trail = all<SVGPathElement>("trail");
    this.stickers = all<HTMLElement>("sticker");
    this.papers = all<HTMLElement>("paper");
    this.hits = all<HTMLElement>("hit");
    this.resized = new ResizeObserver(() => this.measure());
    this.resized.observe(root);
    void document.fonts.ready.then(() => this.measure());
    this.measure();
  }

  stop() {
    this.halt();
    this.resized.disconnect();
  }

  /** The opening comes on screen, or leaves it. */
  show(active: boolean) {
    this.halt();
    if (!active) {
      if (this.state === "playing") this.finish();
    } else if (this.state === "done") return;
    else if (this.still) this.finish();
    else this.timer = window.setTimeout(() => this.play(), 1500); // the letters and papers arrive first
  }

  play() {
    this.halt();
    this.state = "playing";
    this.draw(0, 0);
    for (const s of this.stickers) {
      s.getAnimations().forEach((a) => a.cancel());
      s.style.opacity = "0";
    }
    this.stage.querySelector("[data-q]")?.animate(
      [
        { transform: "none" },
        { transform: "scale(1.16, .7)", offset: 0.55 },
        { transform: "scale(.9, 1.16)", offset: 0.75 },
        { transform: "none" },
      ],
      { duration: 620, easing: "ease-in-out" },
    );

    const last = this.hits.length - 1;
    let hop = 0;
    let start = performance.now() + 400;
    let landed = false;
    const tick = (now: number) => {
      const u = (now - start) / HOPS[hop]!;
      if (u >= 0) this.ball.style.opacity = "1";
      this.move(hop, Math.min(1, Math.max(0, u)), u >= 1);
      if (u >= 1 && !landed) {
        landed = true;
        this.land(hop);
      }
      if (now - start > HOPS[hop]! + REST) {
        if (hop === last) {
          this.finish();
          this.wave(WAVES);
          return;
        }
        hop++;
        start = now;
        landed = false;
      }
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private halt() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    this.ball.style.opacity = "0";
  }

  /** How it looks in the end; also the whole show with reduced motion. */
  private finish() {
    this.state = "done";
    this.ball.style.opacity = "0";
    this.draw(this.hits.length - 1, 1);
    for (const s of this.stickers) s.style.opacity = "1";
  }

  private measure() {
    const { offsetWidth: w, offsetHeight: h } = this.root;
    const line = headlineAt(w, h);
    const place = (el: HTMLElement) => {
      let [x, y] = [0, 0];
      for (let o: HTMLElement | null = el; o && o !== this.root; o = o.offsetParent as HTMLElement | null) {
        x += o.offsetLeft;
        y += o.offsetTop;
      }
      return { x, y };
    };
    const font = parseFloat(getComputedStyle(this.stickers[0]!).fontSize);
    const top = place(this.root.querySelector<HTMLElement>("[data-papers]")!).y;
    this.size = { from: line.em, to: (font * 2) / 1000, top };
    this.points = [
      { x: line.x + (Q.start + Q.x) * line.em, y: line.y - Q.y * line.em },
      ...this.hits.map((hit) => {
        const at = place(hit);
        return { x: at.x + font * 1.2, y: at.y + hit.offsetHeight / 2 };
      }),
    ];
    this.spots = this.points.slice(1).map((p, i) => `translate(${p.x - font * 1.25}px, ${p.y - font * 1.2}px) rotate(${TILT[i]}deg)`);
    this.stickers.forEach((s, i) => (s.style.transform = this.spots[i]!));
    if (this.state === "done") this.finish();
  }

  /** A hop is a curve: up towards the top of the papers and down on the next one. */
  private at(hop: number, u: number) {
    const [a, b] = [this.points[hop]!, this.points[hop + 1]!];
    const high = Math.min(a.y, b.y);
    const peak =
      hop === 0
        ? { x: a.x + (b.x - a.x) * 0.62, y: a.y - 70 }
        : { x: (a.x + b.x) / 2, y: high - Math.max(100, (high - this.size.top) * 1.25) };
    const v = 1 - u;
    const bend = { x: v * a.x + u * peak.x, y: v * a.y + u * peak.y };
    const end = { x: v * peak.x + u * b.x, y: v * peak.y + u * b.y };
    return { x: v * bend.x + u * end.x, y: v * bend.y + u * end.y, bend };
  }

  private move(hop: number, u: number, down: boolean) {
    const { x, y } = this.at(hop, u);
    const { from, to } = this.size;
    const scale = hop === 0 ? from + (to - from) * u : to;
    const stretch = down ? 0.72 : 1 + 0.16 * Math.abs(2 * u - 1); // long in flight, flat on landing
    const turn = (hop === 0 ? -360 : 360) * u;
    this.ball.setAttribute(
      "transform",
      `translate(${x} ${y}) rotate(${turn}) scale(${scale * (down ? 1.2 : 2 - stretch)} ${-scale * stretch}) translate(${-Q.x} ${-Q.y})`,
    );
    this.draw(hop, u);
  }

  /** The line, from the first paper to wherever the q is. */
  private draw(hop: number, u: number) {
    const first = this.points[1]!;
    let d = "";
    for (let i = 1; i <= hop; i++) {
      const { x, y, bend } = this.at(i, i < hop ? 1 : u);
      d += `Q${bend.x.toFixed(1)} ${bend.y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    for (const path of this.trail) path.setAttribute("d", d && `M${first.x} ${first.y}${d}`);
  }

  private land(i: number) {
    const [sticker, at] = [this.stickers[i]!, this.spots[i]!];
    sticker.style.opacity = "1";
    sticker.animate(
      [
        { transform: `${at} scale(.5, .3)` },
        { transform: `${at} scale(1.16, .84)`, offset: 0.35 },
        { transform: `${at} scale(.96, 1.06)`, offset: 0.65 },
        { transform: at },
      ],
      { duration: 520, easing: "ease-out" },
    );
    // "top", not a transform: a transform would lift the year out from in front of the line
    this.papers[i]!.animate([{ top: "0" }, { top: "22px", offset: 0.22 }, { top: "-7px", offset: 0.6 }, { top: "0" }], {
      duration: 620,
      easing: "ease-out",
    });
    if (i === this.hits.length - 1)
      this.root.querySelector("[data-lock]")?.animate([{ scale: 1 }, { scale: 1.07 }, { scale: 1 }], {
        duration: 520,
        delay: 260,
        easing: "ease-in-out",
      });
  }

  private wave(left: number) {
    if (left === 0) return;
    this.timer = window.setTimeout(() => {
      this.stickers.forEach((s, i) => {
        const at = this.spots[i]!;
        s.animate([{ transform: at }, { transform: `translateY(-14px) ${at}`, offset: 0.4 }, { transform: at }], {
          duration: 560,
          delay: i * 120,
          easing: "cubic-bezier(.3, 0, .3, 1)",
        });
      });
      this.wave(left - 1);
    }, 5000);
  }
}
