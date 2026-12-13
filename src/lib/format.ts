// Small text helpers shared by the screens.

/** "'23" from 2023. */
export const yy = (year: number) => `'${String(year).slice(-2)}`;

/** Years as a compact range: [2023, 2024, 2025] → "'23–'25", [2023, 2025] → "'23, '25". */
export function yearSpan(years: number[]): string {
  if (years.length === 0) return "";
  const consecutive = years.every((y, i) => i === 0 || y === years[i - 1]! + 1);
  if (consecutive && years.length > 2) return `${yy(years[0]!)}–${yy(years.at(-1)!)}`;
  return years.map(yy).join(", ");
}

/** Marks to show: whole numbers stay whole, fractions get one decimal ("16.5"). */
export function marks(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** Percentage of a 0–1 share, rounded to a whole number. */
export const pct = (share: number) => `${Math.round(share * 100)}%`;

/** "1 paper" / "4 papers". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
