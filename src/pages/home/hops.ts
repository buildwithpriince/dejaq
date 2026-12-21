// The red q on phones: it jumps from place to place and lands. The whole flight is worked out
// once and handed to the browser as one transform animation, so nothing of ours runs per frame
// and it stays smooth on a slow phone. (The PC version draws per frame: Opening.tsx.)

export type Point = { x: number; y: number };
/** Where a hop ends, how high it goes (y of its top) and how long it takes. */
export type Hop = Point & { top: number; ms: number };

const REST = 60; // ms on the ground
const STEPS = 10; // straight pieces per curve: enough to look round

/** Where the bend of a curve has to be, so that it peaks at `top`. */
const bend = (a: Point, b: Hop): Point => ({ x: (a.x + b.x) / 2, y: 2 * Math.min(b.top, a.y, b.y) - (a.y + b.y) / 2 });

/** Keyframes for the ball (its middle at the point) and when it lands each time, in ms. */
export function flight(start: Point, hops: Hop[]): { frames: Keyframe[]; ms: number; lands: number[] } {
  const ms = hops.reduce((sum, h) => sum + h.ms + REST, 0);
  const frames: Keyframe[] = [];
  const lands: number[] = [];
  const at = (t: number, p: Point, more: string, opacity = 1) =>
    frames.push({ offset: Math.min(1, t / ms), opacity, transform: `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%) ${more}` });
  let t = 0;
  let from = start;
  hops.forEach((hop, n) => {
    const c = bend(from, hop);
    for (let i = n === 0 ? 0 : 1; i <= STEPS; i++) {
      const u = i / STEPS;
      const v = 1 - u;
      const p = { x: v * v * from.x + 2 * v * u * c.x + u * u * hop.x, y: v * v * from.y + 2 * v * u * c.y + u * u * hop.y };
      at(t + hop.ms * u, p, `rotate(${360 * (n + u)}deg) scale(1, 1)`, n === 0 && i === 0 ? 0 : 1);
    }
    t += hop.ms;
    lands.push(t);
    at(t + REST / 2, hop, `rotate(${360 * (n + 1)}deg) scale(1.25, 0.7)`);
    t += REST;
    at(t, hop, `rotate(${360 * (n + 1)}deg) scale(1, 1)`);
    from = hop;
  });
  return { frames, ms, lands };
}

/** The same curves as a line, for an SVG path. */
export function curve(start: Point, hops: Hop[]): string {
  let d = `M${start.x.toFixed(1)} ${start.y.toFixed(1)}`;
  let from = start;
  for (const hop of hops) {
    const c = bend(from, hop);
    d += `Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${hop.x.toFixed(1)} ${hop.y.toFixed(1)}`;
    from = hop;
  }
  return d;
}

/** Shows the line up to the ball: `cover` slides along with it and `line` slides back, so the line itself stands still. */
export function reveal(start: Point, hops: Hop[], width: number): { cover: Keyframe[]; line: Keyframe[]; ms: number } {
  const ms = hops.reduce((sum, h) => sum + h.ms + REST, 0);
  const stops = [{ t: 0, x: start.x }];
  let t = 0;
  for (const h of hops) stops.push({ t: (t += h.ms), x: h.x }, { t: (t += REST), x: h.x });
  const slide = (way: 1 | -1) => stops.map((s) => ({ offset: Math.min(1, s.t / ms), transform: `translateX(${way * (s.x - width)}px)` }));
  return { cover: slide(1), line: slide(-1), ms };
}

/** What a landing does to the thing under it. */
export const POP: Keyframe[] = [
  { transform: "scale(0.5, 0.3)", opacity: 0 },
  { transform: "scale(1.2, 0.8)", opacity: 1, offset: 0.35 },
  { transform: "scale(0.94, 1.08)", offset: 0.65 },
  { transform: "none", opacity: 1 },
];
export const BUMP: Keyframe[] = [{ transform: "none" }, { transform: "translateY(14px)", offset: 0.25 }, { transform: "translateY(-5px)", offset: 0.6 }, { transform: "none" }];

/** The middle of an element, seen from the top left corner of another one. */
export function middle(el: Element, of: Element): Point {
  const [a, b] = [el.getBoundingClientRect(), of.getBoundingClientRect()];
  return { x: a.left + a.width / 2 - b.left, y: a.top + a.height / 2 - b.top };
}
