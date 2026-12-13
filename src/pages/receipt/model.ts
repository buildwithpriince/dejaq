import type { Radar } from "@shared/radar";

export type UnitLine = { unit: string; marks: number; share: number; bars: number };

const MAX_BARS = 11;

/** Required marks per syllabus unit, biggest first (receipt lines). */
export function unitLines(radar: Radar): UnitLine[] {
  const byUnit = new Map<string, number>();
  for (const t of radar.topics) {
    if (!t.inCurrentSyllabus && t.marks === 0) continue;
    byUnit.set(t.unit, (byUnit.get(t.unit) ?? 0) + t.marks);
  }
  const total = radar.totalMaxMarks || 1;
  const max = Math.max(1, ...byUnit.values());
  return [...byUnit]
    .map(([unit, marks]) => ({
      unit,
      marks,
      share: marks / total,
      bars: marks > 0 ? Math.max(1, Math.round((marks / max) * MAX_BARS)) : 0,
    }))
    .sort((a, b) => b.marks - a.marks || a.unit.localeCompare(b.unit));
}

/** "DEC 2026" in India time (never toISOString). */
export function printedMonth(now = Date.now()): string {
  return new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" })
    .format(now)
    .toUpperCase();
}
