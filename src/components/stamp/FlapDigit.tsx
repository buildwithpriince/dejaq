import { cx, vars } from "./style";

type Props = { value: string | number; className?: string; label?: string };

/**
 * Split-flap display. Each character flips in when it changes (the key changes,
 * so the cell remounts and replays its animation). Off with reduced motion.
 */
export function FlapDigit({ value, className, label }: Props) {
  const text = String(value);
  return (
    <span className={cx("dq-flap", className)} role="img" aria-label={label ?? text}>
      {[...text].map((ch, i) => (
        <span key={`${i}-${ch}`} className="dq-flap__cell" aria-hidden="true" style={vars({ i })}>
          {ch === " " ? " " : ch}
        </span>
      ))}
    </span>
  );
}
