import { describe, expect, it } from "vitest";
import { BALL, BIN, fly, position, throwFrom, WIND_MAX, windFor } from "../src/lib/toss.js";

const flick = (speed: number, sideways = 0, wind = 0) => fly(throwFrom(sideways, -speed)!, wind).outcome;

describe("paper toss", () => {
  it("only an upward flick with some speed throws", () => {
    expect(throwFrom(0, 900)).toBeNull();
    expect(throwFrom(900, 0)).toBeNull();
    expect(throwFrom(0, -100)).toBeNull();
    expect(throwFrom(0, -600)).not.toBeNull();
  });

  it("a normal flick scores, a weak one falls short, a wild one hits the fan", () => {
    for (const speed of [600, 800, 1000, 1200]) expect(flick(speed), `${speed}`).toBe("in");
    expect(flick(300)).toBe("short");
    expect(flick(2500)).toBe("over");
  });

  it("aim and the fan move the ball", () => {
    expect(flick(900, 700)).toBe("wide");
    expect(flick(900, 0, WIND_MAX)).toBe("wide");
    expect(flick(900, 0, -WIND_MAX)).toBe("wide");
    expect(flick(900, 0, 0.5)).toBe("in");
  });

  it("aiming into the wind wins it back", () => {
    const wins = [-400, -350, -300, -250, -200, -150].filter((x) => flick(900, x, WIND_MAX) === "in");
    expect(wins.length).toBeGreaterThan(0);
  });

  it("starts at the ball and lands at the rim", () => {
    const v = throwFrom(0, -900)!;
    expect(position(0, v, 2)).toEqual({ x: BALL.x, y: BALL.y });
    expect(position(fly(v, 0).seconds, v, 0).y).toBeCloseTo(BIN.y);
  });

  it("wind stays between -4 and 4", () => {
    expect([windFor(0), windFor(0.5), windFor(0.999999)]).toEqual([-4, 0, 4]);
    for (let r = 0; r < 1; r += 0.01) expect(Math.abs(windFor(r))).toBeLessThanOrEqual(WIND_MAX);
  });
});
