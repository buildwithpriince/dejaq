// Subject data on the client: fetched once per page load, cached in memory,
// radar stats computed locally with the same shared code the server uses.

import { useEffect, useMemo, useState } from "react";
import { computeRadar, type Radar } from "@shared/radar";
import type { SubjectFile } from "@shared/subject";
import type { SubjectsResponse, SubjectSummary } from "@shared/types";
import { noteTotal, useAura } from "./aura";

export type Loadable<T> =
  | { state: "loading" }
  | { state: "ready"; data: T }
  | { state: "error"; status: number };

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
export const forgetLoaded = () => cache.clear();

export class HttpError extends Error {
  constructor(public status: number) {
    super(`HTTP ${status}`);
  }
}

function useJson<T>(url: string | null): Loadable<T> {
  const [value, setValue] = useState<Loadable<T>>({ state: "loading" });
  useEffect(() => {
    if (!url) return;
    let live = true;
    setValue({ state: "loading" });
    getJson<T>(url).then(
      (data) => live && setValue({ state: "ready", data }),
      (err: unknown) => live && setValue({ state: "error", status: err instanceof HttpError ? err.status : 0 }),
    );
    return () => {
      live = false;
    };
  }, [url]);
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

/** Lifetime aura as far as this device knows. */
export function useAuraTotal(): number {
  const res = useJson<SubjectsResponse>(LIST);
  const { total } = useAura();
  return total ?? (res.state === "ready" ? res.data.aura : 0);
}

export type SubjectView = { subject: SubjectFile; radar: Radar };

export function useSubject(code: string | undefined): Loadable<SubjectView> {
  const valid = !!code && /^[a-z0-9]{2,8}$/.test(code);
  const res = useJson<SubjectFile>(valid ? `/api/subjects/${code}` : null);
  const radar = useMemo(() => (res.state === "ready" ? computeRadar(res.data) : null), [res]);
  if (!valid) return { state: "error", status: 404 };
  if (res.state !== "ready" || !radar) return res as Loadable<SubjectView>;
  return { state: "ready", data: { subject: res.data, radar } };
}
