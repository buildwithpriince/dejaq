// Is this question from a subject this student is in? Practice and mocks ask that on every tap,
// so the answer is kept for a few minutes instead of asking Supabase each time.

import { withTopics } from "../../shared/own.js";
import { openSubject } from "./db/own.js";
import type { Supabase } from "./db/supabase.js";
import { MINUTE } from "./limits.js";

const KEPT_MS = 10 * MINUTE;
const KEPT_MAX = 300; // about 200 short ids each

export type OwnSubjects = ReturnType<typeof ownSubjects>;

export function ownSubjects(sb: Supabase | null) {
  const kept = new Map<string, { at: number; ids: ReadonlySet<string> }>();

  /** The ids of the questions this student can see, null when it isn't their subject. */
  const load = async (key: string, accountId: string, code: string): Promise<ReadonlySet<string> | null> => {
    const subject = sb && (await openSubject(sb, accountId, code));
    kept.delete(key);
    if (!subject) return null;
    const ids = new Set(subject.papers.flatMap((p) => withTopics(p.content, subject.topics).questions.map((q) => q.id)));
    if (kept.size >= KEPT_MAX) kept.delete(kept.keys().next().value!); // the oldest
    kept.set(key, { at: Date.now(), ids });
    return ids;
  };
  const fresh = (key: string) => {
    const entry = kept.get(key);
    return entry && Date.now() - entry.at < KEPT_MS ? entry.ids : null;
  };

  return {
    async isMine(accountId: string | null, code: string): Promise<boolean> {
      if (!accountId) return false;
      const key = `${accountId} ${code}`;
      return (fresh(key) ?? (await load(key, accountId, code))) !== null;
    },
    /** Looks again when it doesn't know the question: a paper can have been added since. */
    async hasQuestion(accountId: string | null, code: string, questionId: string): Promise<boolean> {
      if (!accountId) return false;
      const key = `${accountId} ${code}`;
      return fresh(key)?.has(questionId) || ((await load(key, accountId, code))?.has(questionId) ?? false);
    },
    forget: (accountId: string, code: string) => void kept.delete(`${accountId} ${code}`),
  };
}
