import type { CSSProperties } from "react";

/** CSS custom properties for a stamp piece. React applies these through CSSOM, which the strict CSP allows. */
export function vars(v: Record<string, string | number | undefined>, extra?: CSSProperties): CSSProperties {
  const out: Record<string, string | number> = {};
  for (const [k, val] of Object.entries(v)) if (val !== undefined) out[`--${k}`] = val;
  return { ...out, ...extra } as CSSProperties;
}

export const deg = (n: number | undefined) => (n === undefined ? undefined : `${n}deg`);

export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");
