// Paper Toss: the flight of the paper ball. Pure maths, in the game's own units
// (a 390 × 500 board, y down), so it is the same on every screen size and testable.

export const BOARD = { w: 390, h: 500 };
export const BALL = { x: 195, y: 432, r: 37 };
/** The bin: its mouth is at `y`, and the ball drops in within `half` of `x`. */
export const BIN = { x: 195, y: 176, half: 40, bottom: 268 };
/** Higher than this and the ball hits the ceiling fan. */
export const FAN_Y = 14;
export const WIND_MAX = 4;

const GRAVITY = 2200;
const WIND_PULL = 55; // sideways acceleration for one unit of wind
/** A flick's speed is squashed into a throwable range: thumbs are not that precise. */
const BASE_SPEED = 950;
const FLICK_SHARE = 0.25;
const MIN_FLICK = 250; // slower than this is not a throw
const MAX_SIDEWAYS = 0.8; // vx / vy

export type Throw = { vx: number; vy: number };
export type Outcome = "in" | "short" | "over" | "wide";
export type Flight = { outcome: Outcome; /** seconds until it lands */ seconds: number };

/** What a flick (board units per second) throws. Null unless it goes up with some speed. */
export function throwFrom(flickX: number, flickY: number): Throw | null {
  if (!(flickY < 0) || Math.hypot(flickX, flickY) < MIN_FLICK) return null;
  const vy = BASE_SPEED + FLICK_SHARE * -flickY;
  const aim = Math.max(-MAX_SIDEWAYS, Math.min(MAX_SIDEWAYS, flickX / -flickY));
  return { vx: vy * aim * 0.5, vy: -vy };
}

const DRAG_MIN = 30; // board units upwards before it counts as a throw
const DRAG_POWER = 4.5; // flick speed a slow drag is worth, per unit dragged

/**
 * What a whole gesture throws: it went (dx, dy), and left the finger going up at `flickUp`.
 * A quick flick counts by its speed, a slow drag (a trackpad, a mouse) by how far it went.
 */
export function throwFromDrag(dx: number, dy: number, flickUp: number): Throw | null {
  if (dy > -DRAG_MIN) return null;
  const up = Math.max(MIN_FLICK, flickUp, -dy * DRAG_POWER);
  return throwFrom((up * dx) / -dy, -up);
}

/** A new fan speed for each throw: -4 to 4 in halves. Negative blows left. */
export const windFor = (random: number) => Math.round((random * 2 - 1) * WIND_MAX * 2) / 2 || 0;

export function position(t: number, v: Throw, wind: number) {
  return {
    x: BALL.x + v.vx * t + 0.5 * wind * WIND_PULL * t * t,
    y: BALL.y + v.vy * t + 0.5 * GRAVITY * t * t,
  };
}

export function fly(v: Throw, wind: number): Flight {
  const peakAt = -v.vy / GRAVITY;
  const peak = position(peakAt, v, wind).y;
  // Too weak to get over the rim.
  if (peak > BIN.y - 8) return { outcome: "short", seconds: peakAt * 2 };
  // Into the fan: it stops there and drops.
  if (peak < FAN_Y) return { outcome: "over", seconds: peakAt };
  const down = peakAt + Math.sqrt((2 * (BIN.y - peak)) / GRAVITY);
  const off = Math.abs(position(down, v, wind).x - BIN.x);
  return { outcome: off <= BIN.half ? "in" : "wide", seconds: down };
}
