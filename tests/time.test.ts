// Runs in America/New_York on purpose (SPEC §6 "Time and dates"): the server's
// time zone must never change which IST day or week an instant belongs to.
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import { DAY_MS, istDay, istDayStart, istWeekStart } from "../shared/time.js";

const utc = (iso: string) => Date.parse(iso); // ISO strings here always carry Z

describe("test setup", () => {
  it("really runs in New York time", () => {
    // EST is UTC−5 (300 minutes) in January.
    expect(new Date(utc("2026-01-15T12:00:00Z")).getTimezoneOffset()).toBe(300);
  });
});

describe("istDay", () => {
  it("rolls over at 00:00 IST = 18:30 UTC the day before", () => {
    expect(istDay(utc("2026-12-13T18:29:59.999Z"))).toBe("2026-12-13");
    expect(istDay(utc("2026-12-13T18:30:00.000Z"))).toBe("2026-12-14");
  });

  it("differs from the UTC day and the New York day when they disagree", () => {
    const ms = utc("2026-12-13T20:00:00Z"); // 14 Dec 01:30 IST, 13 Dec 15:00 in New York
    expect(new Date(ms).toISOString().slice(0, 10)).toBe("2026-12-13");
    expect(new Date(ms).getDate()).toBe(13);
    expect(istDay(ms)).toBe("2026-12-14");
  });

  it("is unaffected by New York's daylight-saving switch (8 Mar 2026)", () => {
    expect(istDay(utc("2026-03-08T06:59:00Z"))).toBe("2026-03-08"); // 12:29 IST
    expect(istDay(utc("2026-03-08T07:01:00Z"))).toBe("2026-03-08");
    expect(istDay(utc("2026-03-08T18:30:00Z"))).toBe("2026-03-09");
  });

  it("handles month, year and leap-day boundaries", () => {
    expect(istDay(utc("2026-12-31T18:30:00Z"))).toBe("2027-01-01");
    expect(istDay(utc("2028-02-28T18:30:00Z"))).toBe("2028-02-29");
  });

  it("rejects invalid input", () => {
    expect(() => istDay(Number.NaN)).toThrow(RangeError);
  });
});

describe("istDayStart", () => {
  it("is 18:30 UTC of the previous UTC day", () => {
    expect(istDayStart(utc("2026-12-14T09:00:00Z"))).toBe(utc("2026-12-13T18:30:00Z"));
    expect(istDayStart(utc("2026-12-13T18:30:00Z"))).toBe(utc("2026-12-13T18:30:00Z"));
    expect(istDayStart(utc("2026-12-13T18:29:59Z"))).toBe(utc("2026-12-12T18:30:00Z"));
  });

  it("works before 1970", () => {
    expect(istDayStart(utc("1969-07-20T20:17:00Z"))).toBe(utc("1969-07-20T18:30:00Z"));
  });
});

describe("istWeekStart", () => {
  const monday14 = utc("2026-12-13T18:30:00Z"); // Mon 14 Dec 2026 00:00 IST

  it("is Monday 00:00 IST", () => {
    expect(istWeekStart(monday14)).toBe(monday14);
    expect(istDay(monday14)).toBe("2026-12-14");
    expect(new Date(monday14 + 5.5 * 3600 * 1000).getUTCDay()).toBe(1);
  });

  it("puts Sunday 23:59 IST in the previous week", () => {
    expect(istWeekStart(monday14 - 60_000)).toBe(monday14 - 7 * DAY_MS);
  });

  it("covers the whole week up to the next Monday", () => {
    for (let d = 0; d < 7; d++) {
      expect(istWeekStart(monday14 + d * DAY_MS + 12 * 3600 * 1000)).toBe(monday14);
    }
    expect(istWeekStart(monday14 + 7 * DAY_MS)).toBe(monday14 + 7 * DAY_MS);
  });

  it("is a Monday even when New York is still on Sunday", () => {
    // Mon 14 Dec 02:00 IST = Sun 13 Dec 15:30 in New York.
    const ms = utc("2026-12-13T20:30:00Z");
    expect(new Date(ms).getDay()).toBe(0);
    expect(istWeekStart(ms)).toBe(monday14);
  });
});
