// The mock paper you're on, kept on this device so a reload (or the phone killing
// the tab mid-exam) doesn't lose the paper, the clock or your marks. The paper
// itself is rebuilt from its seed. No personal data in here.

import { z } from "zod";
import { MOCK_MARKS } from "@shared/mock";
import { UploadedPaperSchema } from "@shared/upload";

const AttemptSchema = z.strictObject({
  marks: z.literal(MOCK_MARKS),
  seed: z.string().regex(/^[a-z0-9]{1,16}$/),
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
  scored: z.boolean(),
  scores: z.record(z.string(), z.number()),
  /** Your uploaded papers this mock was started with. */
  papers: z.array(UploadedPaperSchema).default([]),
  /** The server's id for this attempt, until its score is in. */
  runId: z.string().nullable().default(null),
  /** What the score brought: 0 when the paper was done too fast to count. */
  aura: z.number().nullable().default(null),
});
export type MockAttempt = z.infer<typeof AttemptSchema>;

const key = (code: string) => `dq-mock-${code}`;

export const newSeed = () => Math.random().toString(36).slice(2, 10) || "a";

export const freshAttempt = (marks: MockAttempt["marks"] = 60): MockAttempt => ({
  marks,
  seed: newSeed(),
  startedAt: null,
  endedAt: null,
  scored: false,
  scores: {},
  papers: [],
  runId: null,
  aura: null,
});

export function loadAttempt(code: string): MockAttempt {
  try {
    const parsed = AttemptSchema.safeParse(JSON.parse(localStorage.getItem(key(code)) ?? "null"));
    if (parsed.success) return parsed.data;
  } catch {
    // storage blocked or corrupted: start fresh
  }
  return freshAttempt();
}

export function saveAttempt(code: string, attempt: MockAttempt): void {
  try {
    localStorage.setItem(key(code), JSON.stringify(attempt));
  } catch {
    // private mode: the paper still works, it just won't survive a reload
  }
}
