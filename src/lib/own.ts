// Subjects students add, on the client: the list, one subject with its papers, and every change to
// them. Kept in memory only, never in this browser's storage: papers of classmates can be taken
// back or hidden at any time.

import { useEffect, useState, useSyncExternalStore } from "react";
import type { OwnPaper, OwnSubjectsResponse, PaperReason, Session, Topic } from "@shared/own";
import type { AddSubjectResponse, OwnSubjectResponse, SuggestTopicsResponse, UploadView } from "@shared/types";
import type { UploadProblem } from "@shared/upload";
import { redrawPhoto } from "./photo";
import { getMine, postMine, putMine, send } from "./session";
import { HttpError, type Loadable } from "./subjects";
import { PROBLEM, sendForm, UploadError } from "./uploads";

const statusOf = (err: unknown) => (err instanceof HttpError ? err.status : 0);

// ---------------------------------------------------------------- the list

export function useOwnList(on = true): [Loadable<OwnSubjectsResponse>, () => void] {
  const [list, setList] = useState<Loadable<OwnSubjectsResponse>>({ state: "loading" });
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    // send(), not getMine(): looking at this page logged out must not create a device session.
    send<OwnSubjectsResponse>("GET", "/api/my/subjects").then(
      (data) => live && setList({ state: "ready", data }),
      (err: unknown) => live && setList({ state: "error", status: statusOf(err) }),
    );
    return () => {
      live = false;
    };
  }, [on, asked]);
  return [list, () => setAsked((n) => n + 1)];
}

export const addSubject = async (name: string, topics: Topic[]) => (await postMine<AddSubjectResponse>("/api/my/subjects", { name, topics })).code;
export const joinSubject = (code: string) => postMine<void>(`/api/my/subjects/${code}/join`, {});

/** Topics the AI finds in a syllabus. Only a suggestion, nothing is saved. */
export async function suggestTopics(from: string | File): Promise<Topic[]> {
  const form = new FormData();
  if (typeof from === "string") form.set("text", from);
  else {
    const photo = from.type.startsWith("image/");
    const file = photo
      ? await redrawPhoto(from).catch(() => {
          throw new UploadError("this browser can't open that photo. a JPG or a PDF works.");
        })
      : from;
    form.set("file", file, "syllabus"); // the real name stays here
  }
  const words = { busy: "the reader is busy right now. type the topics yourself, or try again later." };
  return (await sendForm<SuggestTopicsResponse>("/api/my/syllabus", form, words)).topics;
}

// ---------------------------------------------------------------- one subject

type Kept = { value: Loadable<OwnSubjectResponse>; at: number };
const FRESH_MS = 60_000;
const LOADING: Loadable<OwnSubjectResponse> = { state: "loading" };
const kept = new Map<string, Kept>();
const asking = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const changed = () => {
  for (const l of listeners) l();
};

/** Loads a subject again. What was on screen stays there until the answer is in. */
export function refreshOwn(code: string): Promise<void> {
  const running = asking.get(code);
  if (running) return running;
  const mine: Promise<void> = send<OwnSubjectResponse>("GET", `/api/my/subjects/${code}`).then(
    (data) => put(code, mine, { state: "ready", data }),
    (err: unknown) => {
      const status = statusOf(err);
      // Without a connection, what is on screen is better than nothing. A refusal is a refusal.
      if (kept.get(code)?.value.state === "ready" && (status === 0 || status >= 429)) asking.delete(code);
      else put(code, mine, { state: "error", status });
    },
  );
  asking.set(code, mine);
  return mine;
}

function put(code: string, by: Promise<void>, value: Loadable<OwnSubjectResponse>): void {
  if (asking.get(code) !== by) return; // logged out or left meanwhile
  asking.delete(code);
  kept.set(code, { value, at: Date.now() });
  changed();
}

/** After a change: the answer that is on its way may still be from before it. */
async function again(code: string): Promise<void> {
  asking.delete(code);
  await refreshOwn(code);
}

export function forgetOwn(): void {
  kept.clear();
  asking.clear();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** One subject. All pages that show it see the same copy. */
export function useOwn(code: string | undefined): Loadable<OwnSubjectResponse> {
  const value = useSyncExternalStore(subscribe, () => (code ? (kept.get(code)?.value ?? LOADING) : LOADING));
  useEffect(() => {
    if (!code) return;
    const now = kept.get(code);
    if (!now || now.value.state === "error" || Date.now() - now.at > FRESH_MS) void refreshOwn(code);
  }, [code]);
  return value;
}

export async function saveTopics(code: string, topics: Topic[]): Promise<void> {
  await putMine<void>(`/api/my/subjects/${code}/topics`, { topics });
  await again(code);
}

export async function leaveSubject(code: string): Promise<void> {
  await send<void>("DELETE", `/api/my/subjects/${code}`);
  kept.delete(code);
  try {
    localStorage.removeItem(`dq-mock-${code}`);
  } catch {
    // storage blocked: there is nothing to remove
  }
}

// ---------------------------------------------------------------- papers

export async function sendPaper(p: { code: string; pages: Blob[]; year: number; session: Session; shared: boolean }): Promise<void> {
  const form = new FormData();
  form.set("year", String(p.year));
  form.set("session", p.session);
  form.set("shared", p.shared ? "yes" : "no");
  for (const page of p.pages) form.append("pages", page, "page.jpg");
  await sendForm<UploadView>(`/api/my/subjects/${p.code}/papers`, form, {
    "already-have": "you already added this exam. delete that one first if it was wrong.",
    "too-big": "that's too much for one paper. leave out a page that isn't needed.",
    "too-many-waiting": "you have enough papers here for now. let the others land, or delete one.",
    "wrong-type": "one of the pages didn't come out right. try another photo of it.",
  });
  await again(p.code);
}

/** Asks every few seconds while a paper is being read, then loads the subject again. */
export function useReading(code: string, job: UploadView | undefined): void {
  const id = job?.id;
  useEffect(() => {
    if (!id) return;
    let live = true;
    let timer = 0;
    let asked = 0;
    const ask = async () => {
      const status = await getMine<UploadView>(`/api/uploads/${id}`).then(
        (view) => view.status,
        (err: unknown) => (statusOf(err) === 404 ? "gone" : "processing"), // no connection: keep asking
      );
      if (!live) return;
      if (status !== "processing") return void again(code);
      asked++;
      timer = window.setTimeout(() => void ask(), asked < 10 ? 2000 : 5000);
    };
    timer = window.setTimeout(() => void ask(), 1000);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [code, id]);
}

export async function removeJob(code: string, id: string): Promise<void> {
  await send<void>("DELETE", `/api/uploads/${id}`);
  await again(code);
}
export async function pickPaperTopic(code: string, id: string, questionId: string, topic: string): Promise<void> {
  await putMine<void>(`/api/my/papers/${id}/topic`, { questionId, topic });
  await again(code);
}
export async function deletePaper(code: string, id: string): Promise<void> {
  await send<void>("DELETE", `/api/my/papers/${id}`);
  await again(code);
}
export async function keepPrivate(code: string, id: string): Promise<void> {
  await postMine<void>(`/api/my/papers/${id}/private`, {});
  await again(code);
}
export async function confirmPaper(code: string, id: string): Promise<void> {
  await postMine<void>(`/api/my/papers/${id}/confirm`, {});
  await again(code);
}
export async function reportPaper(code: string, id: string, reason: PaperReason): Promise<void> {
  await postMine<void>(`/api/my/papers/${id}/report`, { reason });
  await again(code);
}
export const pageUrl = (id: string, page: number) => `/api/my/papers/${id}/pages/${page}`;

const OWN_PROBLEM: Partial<Record<UploadProblem, string>> = {
  marks: "the marks we read don't add up to the total on the paper. a sharper scan usually helps, and check that every page is there.",
  "wrong-subject": "this looks like a paper for another subject.",
};
export const problemOf = (p: UploadProblem | null) => OWN_PROBLEM[p ?? "unreadable"] ?? PROBLEM[p ?? "unreadable"];

/** Where a paper stands, in a few words. */
export function standing(p: OwnPaper): string {
  if (p.takenDown) return "yours · can't be shared";
  if (p.hidden) return "yours · reported, so others can't see it now";
  if (p.mine && !p.shared) return "yours · only you see it";
  const checked = p.confirmed > 0 ? `checked by ${p.confirmed}` : "not checked yet";
  return p.mine ? `yours · shared · ${checked}` : `from your course · ${checked}`;
}
