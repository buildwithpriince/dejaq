// One page, big, to cover parts of it. Drag over a part, or use the buttons with a keyboard.

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { Box, Page } from "../../lib/pages";
import styles from "./Own.module.css";

/** Smaller than this is a tap that slipped, not a cover. */
const SMALLEST = 0.01;
const TOP: Box = { x: 0, y: 0, w: 1, h: 0.12 };
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const percent = (n: number) => `${n * 100}%`;

export const Covers = ({ boxes }: { boxes: readonly Box[] }) => (
  <>
    {boxes.map((b, i) => (
      <span key={i} className={styles.cover} aria-hidden="true" style={{ left: percent(b.x), top: percent(b.y), width: percent(b.w), height: percent(b.h) }} />
    ))}
  </>
);

type Props = { page: Page; nr: number; onCover: (boxes: Box[]) => void; onClose: () => void };

export function CoverPage({ page, nr, onCover, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [drawing, setDrawing] = useState<Box | null>(null);
  useEffect(() => dialog.current?.showModal(), []);

  const at = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: clamp((e.clientX - box.left) / box.width), y: clamp((e.clientY - box.top) / box.height) };
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = at(e);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const from = start.current;
    if (!from) return;
    const to = at(e);
    setDrawing({ x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(from.x - to.x), h: Math.abs(from.y - to.y) });
  };
  const up = () => {
    start.current = null;
    if (drawing && drawing.w > SMALLEST && drawing.h > SMALLEST / 2) onCover([...page.covered, drawing]);
    setDrawing(null);
  };

  return (
    <dialog ref={dialog} className={styles.cover_} aria-label={`Page ${nr}`} onClose={onClose}>
      <p>drag over what others shouldn't see.</p>
      <div
        className={styles.canvas}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          start.current = null;
          setDrawing(null);
        }}
      >
        <img src={page.url} alt={`Page ${nr} of your paper`} draggable={false} />
        <Covers boxes={drawing ? [...page.covered, drawing] : page.covered} />
      </div>
      <div className={styles.coverTools}>
        <button type="button" onClick={() => onCover([...page.covered, TOP])}>
          cover the top
        </button>
        <button type="button" disabled={page.covered.length === 0} onClick={() => onCover(page.covered.slice(0, -1))}>
          undo
        </button>
        <button type="button" onClick={() => dialog.current?.close()}>
          done
        </button>
      </div>
    </dialog>
  );
}
