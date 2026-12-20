import { useEffect, useRef } from "react";
import { cx, vars } from "./style";

type Props = { value: string | number; className?: string; label?: string };

/**
 * Split-flap display. Each character flips in when it changes (the key changes,
 * so the cell remounts and replays its animation). They only come in one after the other
 * the first time: on a running clock that wait would hide the seconds. Off with reduced motion.
 */
export function FlapDigit({ value, className, label }: Props) {
  const text = String(value);
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
  }, []);
  return (
    <span className={cx("dq-flap", className)} role="img" aria-label={label ?? text}>
      {[...text].map((ch, i) => (
        <span key={`${i}-${ch}`} className="dq-flap__cell" aria-hidden="true" style={vars({ i: shown.current ? 0 : i })}>
          {ch === " " ? " " : ch}
        </span>
      ))}
    </span>
  );
}
