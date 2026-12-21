// "My subjects": one list for home, the subjects page and the focus timer. The ones a student
// added or joined, then the ones of ours they put there or have worked in.

import { useOwnList } from "./own";
import { useSignedIn, useSubjects, type Loadable } from "./subjects";

/** No repeats = count them from its papers. */
export type MySubject = { code: string; name: string; shortName: string; papers: number; repeats?: number };

export type MySubjects = {
  /** What is known so far: ours can be there while the student's own are still on their way. */
  list: MySubject[];
  loading: boolean;
  /** Set when the student's own subjects didn't load. */
  retry: (() => void) | null;
};

export function useMySubjects(): MySubjects {
  const ours = useSubjects();
  const signedIn = useSignedIn();
  const [own, reload] = useOwnList(signedIn);
  return {
    list: [
      ...(ready(own)?.mine ?? []).map(({ code, name, papers }) => ({ code, name, shortName: name, papers })),
      ...(ready(ours) ?? [])
        .filter((s) => s.status === "open" && s.mine)
        .map((s) => ({ code: s.code, name: s.name, shortName: s.shortName, papers: s.papers ?? 0, repeats: s.repeats ?? 0 })),
    ],
    loading: ours.state === "loading" || (signedIn && own.state === "loading"),
    retry: signedIn && own.state === "error" ? reload : null,
  };
}

const ready = <T>(l: Loadable<T>): T | undefined => (l.state === "ready" ? l.data : undefined);
