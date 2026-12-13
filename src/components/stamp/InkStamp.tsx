import type { ReactNode } from "react";
import { cx, deg, vars } from "./style";

export type StampShape = "box" | "round" | "double" | "oval";
export type StampTone = "red" | "violet" | "ink" | "lime" | "green";

type Props = {
  children: ReactNode;
  shape?: StampShape;
  tone?: StampTone;
  rotate?: number;
  /** Diameter for round stamps, in px. */
  size?: number;
  /** "live" = SVG ink filter (screens); "print" = texture overlay (share cards); "none". */
  ink?: "live" | "live-light" | "print" | "none";
  /** Animate the stamp landing (off with prefers-reduced-motion). */
  land?: boolean;
  /** Stagger index for the landing animation. */
  index?: number;
  className?: string;
};

/** An inked rubber stamp. Text is real text, so screen readers read it. */
export function InkStamp({ children, shape = "box", tone = "red", rotate, size, ink = "live", land, index, className }: Props) {
  return (
    <span
      className={cx(
        "dq-stamp",
        `dq-stamp--${shape}`,
        `dq-stamp--${tone}`,
        ink === "live" && "dq-ink",
        ink === "live-light" && "dq-ink--light",
        ink === "print" && "dq-print",
        land && "dq-land",
        className,
      )}
      style={vars({ rot: deg(rotate), size: size ? `${size}px` : undefined, i: index })}
    >
      {children}
    </span>
  );
}
