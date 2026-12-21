import { createContext, useContext } from "react";
import { InkStamp, type StampShape, type StampTone } from "./InkStamp";

type Props = {
  year: number;
  /** Position in the sequence (0 = first time asked). Picks the stamp style. */
  index: number;
  ink?: "live" | "print";
  land?: boolean;
  size?: number;
};

// First asking gets the round entry stamp, later ones "seen again" / "back in".
const STYLES: { shape: StampShape; tone: StampTone; rotate: number }[] = [
  { shape: "round", tone: "red", rotate: -14 },
  { shape: "double", tone: "violet", rotate: 8 },
  { shape: "oval", tone: "ink", rotate: -6 },
  { shape: "box", tone: "green", rotate: 5 },
];

/** Whose papers these are. A subject a student added can be from anywhere. */
export const Campus = createContext("MSU");

/** One passport-style stamp per year a question was asked in. */
export function PassportStamp({ year, index, ink = "live", land, size = 62 }: Props) {
  const s = STYLES[Math.min(index, STYLES.length - 1)]!;
  const campus = useContext(Campus);
  const short = `'${String(year).slice(-2)}`;
  return (
    <InkStamp shape={s.shape} tone={s.tone} rotate={s.rotate} size={size} ink={ink} land={land} index={index}>
      {index === 0 ? (
        <>
          {campus}<span className="dq-stamp__big">{year}</span>ENTRY
        </>
      ) : index === 1 ? (
        <>
          SEEN
          <br />
          AGAIN {short}
        </>
      ) : (
        <>
          BACK
          <br />
          IN {short}
        </>
      )}
    </InkStamp>
  );
}
