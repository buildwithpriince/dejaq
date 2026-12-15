// The opening headline, set by hand from outlines: where every letter goes, the hole of
// the q that the page zooms through, and how big the line is on a given screen.

import { GLYPHS, type Glyph } from "./glyphs";

export const HEADLINE = "seen this q before?";

const TRACK = -60; // letter spacing, in 1/1000 em
const SPACE = 215; // width of a space, tracking included

export type Letter = Glyph & { ch: string; x: number };

export const LETTERS: Letter[] = [];
let pen = 0;
for (const ch of HEADLINE) {
  const glyph = GLYPHS[ch];
  if (glyph) {
    LETTERS.push({ ...glyph, ch, x: pen });
    pen += glyph.advance + TRACK;
  } else pen += SPACE;
}
const WIDTH = pen - TRACK;

const q = LETTERS.find((l) => l.ch === "q")!;

/** A closed outline with its box. */
const contours = q.path
  .split("Z")
  .filter(Boolean)
  .map((d) => {
    const n = d.match(/-?\d+/g)!.map(Number);
    const xs = n.filter((_, i) => i % 2 === 0);
    const ys = n.filter((_, i) => i % 2 === 1);
    const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return { d: `${d}Z`, x: (left + right) / 2, y: (bottom + top) / 2, w: right - left, h: top - bottom };
  })
  .sort((a, b) => a.w * a.h - b.w * b.h);

/** The q itself: its outline, its start in the line and its middle. */
export const Q = { path: q.path, start: q.x, x: contours.at(-1)!.x, y: contours.at(-1)!.y };

/** The hole inside the q: its inner contour. */
export const HOLE = contours[0]!;

/** Size and place of the line on a w × h stage. em = pixels per unit, y = the baseline. */
export function headlineAt(w: number, h: number) {
  const side = Math.max(w * 0.04, (w - 1840) / 2 + 74);
  const em = Math.min((w - side * 2) / WIDTH, (h * 0.24) / 1000);
  return { em, x: side - 22 * em, y: Math.max(72, h * 0.085) + 715 * em };
}
