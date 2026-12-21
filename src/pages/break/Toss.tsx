// The Paper Toss board (mockup B2-Break): a canvas you flick. The flight itself is
// worked out in lib/toss.ts; this file only listens and draws.

import { useCallback, useEffect, useRef, useState } from "react";
import { cx } from "../../components/stamp/style";
import { BALL, BIN, BOARD, fly, position, throwFrom, throwFromDrag, windFor, type Flight, type Outcome, type Throw } from "../../lib/toss";
import styles from "./Break.module.css";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const BEST_KEY = "dq-toss-best";
const AFTER_MS = 800; // how long a result stays before the next ball
const WORDS: Record<Outcome, string> = { in: "W. it's in", short: "short. flick harder", over: "into the fan. softer", wide: "wide. mind the wind" };

const readBest = () => {
  try {
    return Math.max(0, Number(localStorage.getItem(BEST_KEY)) || 0);
  } catch {
    return 0;
  }
};

/** A throw on screen: where it is now, and whether it is dropping into the bin. */
type Shot = { x: number; y: number; inside: boolean };

function draw(ctx: CanvasRenderingContext2D, shot: Shot | null, aim: number, fan: number) {
  ctx.clearRect(0, 0, BOARD.w, BOARD.h);

  // floor planks
  ctx.fillStyle = "#d9d3c4";
  ctx.fillRect(0, 232, BOARD.w, BOARD.h - 232);
  ctx.fillStyle = "#d2cbba";
  for (let x = 64; x < BOARD.w; x += 66) ctx.fillRect(x, 232, 2, BOARD.h - 232);

  ctx.strokeStyle = "#121212";
  ctx.fillStyle = "#121212";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // ceiling fan
  ctx.save();
  ctx.translate(195, 52);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate(fan + (i * Math.PI * 2) / 3);
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.bezierCurveTo(-6, -22, -16, -32, -32, -34);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  const bin = () => {
    const { x, y, half, bottom } = BIN;
    ctx.fillStyle = "#4b3fd6";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x - half, y);
    ctx.lineTo(x + half, y);
    ctx.lineTo(x + half - 9, bottom);
    ctx.lineTo(x - half + 9, bottom);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(18,18,18,0.35)";
    ctx.lineWidth = 2;
    for (const dx of [-22, 0, 22]) {
      ctx.beginPath();
      ctx.moveTo(x + dx, y + 16);
      ctx.lineTo(x + dx, bottom - 12);
      ctx.stroke();
    }
    ctx.strokeStyle = "#121212";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - half - 6, y);
    ctx.lineTo(x + half + 6, y);
    ctx.stroke();
  };

  const ball = ({ x, y }: { x: number; y: number }) => {
    // farther up the room is farther away
    const far = Math.max(0, Math.min(1, (BALL.y - y) / (BALL.y - BIN.y)));
    const r = BALL.r - 17 * far;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((x - y) / 90);
    ctx.shadowColor = "rgba(18,18,18,0.2)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const k = r * (i % 2 ? 0.93 : 1.04);
      if (i) ctx.lineTo(Math.cos(a) * k, Math.sin(a) * k);
      else ctx.moveTo(Math.cos(a) * k, Math.sin(a) * k);
    }
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "rgba(18,18,18,0.18)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.6, -r * 0.2);
    ctx.lineTo(0, r * 0.15);
    ctx.lineTo(r * 0.5, -r * 0.45);
    ctx.stroke();
    ctx.fillStyle = "#6a665d";
    ctx.font = `${Math.round(r * 0.3)}px "Bricolage Grotesque Variable", sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("Q.4 (b)", 0, r * 0.55);
    ctx.restore();
  };

  if (!shot) {
    // the aim line
    ctx.save();
    ctx.setLineDash([2, 9]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(BALL.x + aim * 12, BALL.y - BALL.r - 10);
    ctx.quadraticCurveTo(BALL.x + aim * 40, 300, BALL.x + aim * 110, BIN.y + 20);
    ctx.stroke();
    ctx.restore();
  }
  if (shot?.inside) {
    ball(shot);
    bin();
  } else {
    bin();
    ball(shot ?? BALL);
  }
}

export function Toss({ over }: { over: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState(readBest);
  const [wind, setWind] = useState(() => windFor(Math.random()));
  const [said, setSaid] = useState("drag up to throw");
  const view = useRef({ shot: null as Shot | null, aim: 0, fan: 0 });
  const flying = useRef(false);
  const frame = useRef(0);
  const timer = useRef(0);
  const samples = useRef<{ x: number; y: number; t: number }[]>([]);
  const start = useRef<{ x: number; y: number } | null>(null);

  const paint = useCallback(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const k = el.width / BOARD.w;
    ctx.setTransform(k, 0, 0, el.height / BOARD.h, 0, 0);
    draw(ctx, view.current.shot, view.current.aim, view.current.fan);
  }, []);

  useEffect(() => {
    const el = canvas.current!;
    const fit = () => {
      // The board keeps its shape inside the box it is given (object-fit: contain).
      const k = Math.min(el.clientWidth / BOARD.w, el.clientHeight / BOARD.h) * window.devicePixelRatio;
      el.width = Math.round(BOARD.w * k);
      el.height = Math.round(BOARD.h * k);
      paint();
    };
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    void document.fonts.ready.then(paint);
    return () => watch.disconnect();
  }, [paint]);

  // Time's up: whatever is in the air stays there.
  useEffect(() => {
    if (!over) return;
    cancelAnimationFrame(frame.current);
    window.clearTimeout(timer.current);
  }, [over]);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      window.clearTimeout(timer.current);
    },
    [],
  );

  function land(flight: Flight) {
    const next = flight.outcome === "in" ? streak + 1 : 0;
    setStreak(next);
    if (next > best) {
      setBest(next);
      try {
        localStorage.setItem(BEST_KEY, String(next));
      } catch {
        // storage blocked: the best lasts until the tab closes
      }
    }
    setSaid(WORDS[flight.outcome]);
    timer.current = window.setTimeout(() => {
      view.current.shot = null;
      flying.current = false;
      setWind(windFor(Math.random()));
      paint();
    }, AFTER_MS);
  }

  function send(v: Throw) {
    const flight = fly(v, wind);
    flying.current = true;
    const inside = (t: number) => flight.outcome === "in" && t > flight.seconds;
    // Keep falling a moment after it arrives: into the bin, past it, or down from the fan.
    const total = flight.seconds + (flight.outcome === "short" ? 0 : 0.25);
    const at = (t: number): Shot => {
      if (flight.outcome === "over" && t > flight.seconds) {
        const hit = position(flight.seconds, v, wind);
        return { x: hit.x, y: hit.y + 1600 * (t - flight.seconds) ** 2, inside: false };
      }
      return { ...position(t, v, wind), inside: inside(t) };
    };
    if (reducedMotion()) {
      view.current.shot = at(total);
      paint();
      land(flight);
      return;
    }
    let from = 0;
    const step = (now: number) => {
      from ||= now;
      const t = Math.min(total, (now - from) / 1000);
      view.current.shot = at(t);
      view.current.fan += wind * 0.05;
      paint();
      if (t < total) frame.current = requestAnimationFrame(step);
      else land(flight);
    };
    frame.current = requestAnimationFrame(step);
  }

  /** Screen pixels for one board unit. */
  const scaleOf = (el: HTMLElement) => Math.min(el.clientWidth / BOARD.w, el.clientHeight / BOARD.h);
  const rest = () => {
    start.current = null;
    samples.current = [];
    view.current.shot = null;
    paint();
  };

  const sample = (e: React.PointerEvent) => {
    const now = e.timeStamp;
    samples.current = [...samples.current.filter((s) => now - s.t < 120), { x: e.clientX, y: e.clientY, t: now }];
  };

  return (
    <>
      <div className={styles.score}>
        <div>
          <p className={styles.kicker}>brain break</p>
          <h1 className={styles.title}>paper toss</h1>
        </div>
        <p className={styles.streak}>
          <b>{streak}</b>
          <span>
            in a row · best {best}
          </span>
        </p>
      </div>
      <p className={styles.wind}>
        ceiling fan wind: {Math.abs(wind)}
        {wind !== 0 && (
          <svg aria-hidden="true" className={cx(wind < 0 && styles.left)} width="26" height="12" viewBox="0 0 26 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 6h21M18 1l5 5-5 5" />
          </svg>
        )}
        <span className="dq-sr">{wind > 0 ? "to the right" : wind < 0 ? "to the left" : ""}</span>
      </p>
      <canvas
        ref={canvas}
        className={styles.board}
        role="application"
        tabIndex={0}
        aria-label="Paper toss. Drag or flick upwards to throw. On a keyboard: left and right arrows aim, space throws."
        onPointerDown={(e) => {
          if (over || flying.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = { x: e.clientX, y: e.clientY };
          samples.current = [];
          sample(e);
        }}
        onPointerMove={(e) => {
          const from = start.current;
          if (!from || over) return;
          sample(e);
          // The ball leans after the finger, so it is clear the drag is being felt.
          const k = scaleOf(e.currentTarget);
          const lean = (px: number, min: number, max: number) => Math.max(min, Math.min(max, (px / k) * 0.35));
          view.current.shot = { x: BALL.x + lean(e.clientX - from.x, -90, 90), y: BALL.y + lean(e.clientY - from.y, -110, 24), inside: false };
          paint();
        }}
        onPointerUp={(e) => {
          const from = start.current;
          if (!from) return;
          sample(e);
          const [first] = samples.current;
          const last = samples.current.at(-1)!;
          rest();
          if (over || flying.current) return;
          const k = scaleOf(e.currentTarget);
          const seconds = Math.max(16, last.t - first!.t) / 1000;
          const v = throwFromDrag((e.clientX - from.x) / k, (e.clientY - from.y) / k, (first!.y - last.y) / k / seconds);
          if (v) send(v);
          else setSaid("drag up to throw");
        }}
        onPointerCancel={rest}
        onKeyDown={(e) => {
          const turn = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
          const go = e.key === " " || e.key === "Enter";
          if (!turn && !go) return;
          e.preventDefault();
          if (over || flying.current) return;
          if (turn) {
            view.current.aim = Math.max(-1, Math.min(1, view.current.aim + turn * 0.125));
            paint();
          } else send(throwFrom(view.current.aim * 520, -850)!);
        }}
      />
      <p className={styles.said} role="status">
        {over ? "the bin is closed" : said}
      </p>
    </>
  );
}
