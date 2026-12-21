// Subject data on the client: fetched once per page load, cached in memory,
// radar stats computed locally with the same shared code the server uses.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CATALOG, type CatalogEntry } from "@shared/catalog";
import { asSubjectFile, OWN_CODE, type OwnSubject } from "@shared/own";
import { computeRadar, type Radar } from "@shared/radar";
import type { SubjectFile } from "@shared/subject";
import type { SubjectsResponse, SubjectSummary } from "@shared/types";
import { countAction } from "./count";
import { noteTotal, useAura } from "./aura";
import { forgetOwn, useOwn } from "./own";
import { putMine } from "./session";

export type Loadable<T> =
  | { state: "loading" }
  | { state: "ready"; data: T }
  | { state: "error"; status: number; retry?: () => void };

const LIST = "/api/subjects";
const cache = new Map<string, Promise<unknown>>();

async function getJson<T>(url: string): Promise<T> {
  let p = cache.get(url) as Promise<T> | undefined;
  if (!p) {
    p = fetch(url, { headers: { Accept: "application/json" }, credentials: "same-origin" }).then(async (res) => {
      if (!res.ok) throw new HttpError(res.status);
      return (await res.json()) as T;
    });
    // Don't keep failures: the next visit retries.
    p.catch(() => cache.delete(url));
    if (url === LIST) p.then((list) => noteTotal((list as SubjectsResponse).aura ?? 0, false), () => undefined);
    cache.set(url, p);
  }
  return p;
}

/** Drops everything loaded so far, so the next screen asks again (after an alias, an unlock or a delete). */
export function forgetLoaded(): void {
  cache.clear();
  forgetOwn();
}

// Every screen that shows the list follows a change to it.
let listVersion = 0;
const listeners = new Set<() => void>();
const onList = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Puts one of our subjects on this student's list, or takes it off. */
export async function setMine(code: string, mine: boolean): Promise<void> {
  await putMine<void>(`/api/subjects/${code}/mine`, { mine });
  if (mine) countAction("keep-subject");
  const now = await getJson<SubjectsResponse>(LIST);
  cache.set(LIST, Promise.resolve({ ...now, subjects: now.subjects.map((s) => (s.code === code ? { ...s, mine } : s)) }));
  listVersion += 1;
  for (const l of listeners) l();
}

/** After practising: home asks again which subjects are on your list. */
export const forgetList = (): void => void cache.delete(LIST);

export class HttpError extends Error {
  constructor(public status: number) {
    super(`HTTP ${status}`);
  }
}

function useJson<T>(url: string | null): Loadable<T> {
  const [value, setValue] = useState<Loadable<T>>({ state: "loading" });
  const [again, setAgain] = useState(0);
  const version = useSyncExternalStore(onList, () => (url === LIST ? listVersion : 0));
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    if (shown.current !== url) setValue({ state: "loading" }); // a newer list replaces the old one in place
    shown.current = url;
    getJson<T>(url).then(
      (data) => live && setValue({ state: "ready", data }),
      (err: unknown) =>
        live &&
        setValue({
          state: "error",
          status: err instanceof HttpError ? err.status : 0,
          retry: () => (setValue({ state: "loading" }), setAgain((n) => n + 1)),
        }),
    );
    return () => {
      live = false;
    };
  }, [url, version, again]);
  return value;
}

export function useSubjects(): Loadable<SubjectSummary[]> {
  const res = useJson<SubjectsResponse>(LIST);
  return res.state === "ready" ? { state: "ready", data: res.data.subjects } : res;
}

/** This device's alias, null when it has none yet. Undefined until the answer is in. */
export function useAlias(): string | null | undefined {
  const res = useJson<SubjectsResponse>(LIST);
  return res.state === "ready" ? res.data.alias : undefined;
}

/** True when students can log in here. False until the answer is in. */
export function useAccountsOn(): boolean {
  const res = useJson<SubjectsResponse>(LIST);
  return res.state === "ready" && res.data.accounts === true; // an offline copy from before has no such field
}

/** True when this browser is logged in. */
export function useSignedIn(): boolean {
  const res = useJson<SubjectsResponse>(LIST);
  return res.state === "ready" && res.data.accounts === true && res.data.signedIn === true;
}

/** Lifetime aura as far as this device knows. */
export function useAuraTotal(): number {
  const res = useJson<SubjectsResponse>(LIST);
  const { total } = useAura();
  return total ?? (res.state === "ready" ? res.data.aura : 0);
}

/** own = set for a subject a student added. */
export type SubjectView = { subject: SubjectFile; radar: Radar; own: OwnSubject | null };

const NAME_SHORT = 24;
/**
 * What the pages of one subject need: ours or one a student added. No entry = no such subject.
 * One without any papers yet is an error 404 here; its papers page still works.
 */
export function useSubjectPage(code: string | undefined): { entry: CatalogEntry | undefined; view: Loadable<SubjectView>; isOwn: boolean } {
  const isOwn = OWN_CODE.test(code ?? "");
  const listed = CATALOG.find((c) => c.code === code);
  const ours = useSubject(listed ? code : undefined);
  const own = useOwn(isOwn ? code : undefined);
  const mine = useMemo((): Loadable<SubjectView> => {
    if (own.state !== "ready") return own;
    const subject = asSubjectFile(own.data.subject);
    return subject ? { state: "ready", data: { subject, radar: computeRadar(subject), own: own.data.subject } } : { state: "error", status: 404 };
  }, [own]);
  if (!isOwn) return { entry: listed, view: ours, isOwn };
  const name = own.state === "ready" ? own.data.subject.name : "your subject";
  const shortName = name.length > NAME_SHORT ? `${name.slice(0, NAME_SHORT - 1).trim()}…` : name;
  return { entry: { code: code!, name, shortName, access: "open" }, view: mine, isOwn };
}

export function useSubject(code: string | undefined): Loadable<SubjectView> {
  const valid = !!code && /^[a-z0-9]{2,8}$/.test(code);
  const res = useJson<SubjectFile>(valid ? `/api/subjects/${code}` : null);
  const radar = useMemo(() => (res.state === "ready" ? computeRadar(res.data) : null), [res]);
  if (!valid) return { state: "error", status: 404 };
  if (res.state !== "ready" || !radar) return res as Loadable<SubjectView>;
  return { state: "ready", data: { subject: res.data, radar, own: null } };
}
