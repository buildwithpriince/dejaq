// Your uploaded papers on the client: sending one, waiting until it is read, picking
// topics. Ready papers are also kept in this browser, so mocks can use them at once
// and offline.

import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import type { UploadRefusal, UploadsResponse, UploadView } from "@shared/types";
import {
  UPLOAD_MAX_BYTES,
  UPLOAD_MAX_PAGES,
  UploadedPaperSchema,
  type UploadedPaper,
  type UploadProblem,
  type UploadPurpose,
} from "@shared/upload";
import { countAction } from "./count";
import { redrawPhoto } from "./photo";
import { ensureSession, getMine, putMine, send } from "./session";
import { HttpError, type Loadable } from "./subjects";

/** What to say when a file isn't taken. */
const REFUSED: Record<UploadRefusal, string> = {
  "too-big": "that file is over 10 MB. scan it smaller or take a photo.",
  "wrong-type": "that's not a PDF or a photo. PDF, JPG, PNG and WebP work.",
  "too-many-pages": `that's more than ${UPLOAD_MAX_PAGES} pages. one paper at a time.`,
  locked: "that PDF is locked with a password. save it without one, or take photos.",
  unreadable: "that file didn't open. try scanning it again.",
  "too-new": "for an unlock it has to be from 2022 or earlier.",
  "already-have": "someone already sent this exact file. got another one?",
  "too-many-waiting": "you have 3 papers waiting for review. let those land first.",
  busy: "too many papers right now. try again later.",
  "not-ready": "this subject has no topic list yet, so there's nothing to match against.",
};
const SLOW_DOWN = "that's a lot of papers. try again in an hour.";
const NO_NETWORK = "that didn't send. check your connection and try again.";

/** What to say when reading a paper didn't work out. */
export const PROBLEM: Record<UploadProblem, string> = {
  "not-a-paper": "this doesn't look like a question paper.",
  "wrong-subject": "this looks like a paper for another subject.",
  marks: "the marks we read don't add up to the total on the paper, so the radar would be wrong. a sharper scan usually helps.",
  unreadable: "we couldn't read this one. a sharper scan or a brighter photo usually helps.",
  busy: "the reader is overloaded right now. nothing wrong with your paper, try again later.",
  interrupted: "reading was cut off halfway. send it once more.",
};

export class UploadError extends Error {}

/** Sends a paper. Throws an UploadError with words for the student. */
export async function uploadPaper(p: { file: File; subject: string; year: number; purpose: UploadPurpose }): Promise<UploadView> {
  let file: Blob = p.file;
  if (p.file.type.startsWith("image/")) {
    file = await redrawPhoto(p.file).catch(() => {
      throw new UploadError("this browser can't open that photo. a JPG or a PDF works.");
    });
  }
  if (file.size > UPLOAD_MAX_BYTES) throw new UploadError(REFUSED["too-big"]);

  const form = new FormData();
  form.set("subject", p.subject);
  form.set("year", String(p.year));
  form.set("purpose", p.purpose);
  form.set("file", file, "paper"); // the real name stays here

  const view = await sendForm<UploadView>("/api/upload", form);
  countAction("send-paper");
  return view;
}

/** Sends files. Throws an UploadError with words for the student; `words` replaces some of them. */
export async function sendForm<T>(url: string, form: FormData, words: Partial<Record<UploadRefusal, string>> = {}): Promise<T> {
  let res: Response;
  try {
    await ensureSession();
    res = await fetch(url, { method: "POST", body: form, credentials: "same-origin", headers: { Accept: "application/json" } });
  } catch {
    throw new UploadError(NO_NETWORK);
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (res.ok && body) return body;
  const why = body?.error ?? "";
  throw new UploadError(why in REFUSED ? (words[why as UploadRefusal] ?? REFUSED[why as UploadRefusal]) : res.status === 429 ? SLOW_DOWN : NO_NETWORK);
}

export async function pickTopic(id: string, questionId: string, topic: string): Promise<UploadView> {
  const view = await putMine<UploadView>(`/api/uploads/${id}/topic`, { questionId, topic });
  rememberPaper(view);
  return view;
}

export async function removeUpload(view: UploadView): Promise<void> {
  await send("DELETE", `/api/uploads/${view.id}`);
  savePapers(view.subject, papersOf(view.subject).filter((p) => p.paper.paperId !== view.result?.paper.paperId));
}

/** All uploads of this device, and whether personal papers can be read right now. */
export function useUploads(): [Loadable<UploadsResponse>, () => void] {
  const [list, setList] = useState<Loadable<UploadsResponse>>({ state: "loading" });
  const load = useCallback(() => {
    getMine<UploadsResponse>("/api/uploads").then(
      (data) => {
        for (const view of [...data.uploads].reverse()) rememberPaper(view);
        setList({ state: "ready", data });
      },
      (err: unknown) => setList({ state: "error", status: err instanceof HttpError ? err.status : 0 }),
    );
  }, []);
  useEffect(load, [load]);
  return [list, load];
}

/** One upload. Asks again every few seconds until the paper has been read. */
export function useUpload(id: string | undefined): [Loadable<UploadView>, (view: UploadView) => void] {
  const [upload, setUpload] = useState<Loadable<UploadView>>({ state: "loading" });
  useEffect(() => {
    let timer = 0;
    let live = true;
    let asked = 0;
    const again = () => {
      asked++;
      timer = window.setTimeout(ask, asked < 10 ? 2000 : 5000);
    };
    const ask = () => {
      getMine<UploadView>(`/api/uploads/${id}`).then(
        (data) => {
          if (!live) return;
          rememberPaper(data);
          setUpload({ state: "ready", data });
          if (data.status === "processing") again();
        },
        (err: unknown) => {
          if (!live) return;
          const status = err instanceof HttpError ? err.status : 0;
          // Once it is on screen, a lost connection isn't the end: keep asking.
          if (asked > 0 && status === 0) again();
          else setUpload({ state: "error", status });
        },
      );
    };
    ask();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [id]);
  const show = useCallback((data: UploadView) => setUpload({ state: "ready", data }), []);
  return [upload, show];
}

// ---------------------------------------------------------------- the copy in this browser

const key = (subject: string) => `dq-papers-${subject}`;

/** Your own read papers for a subject, oldest first. */
export function papersOf(subject: string): UploadedPaper[] {
  try {
    const parsed = z.array(UploadedPaperSchema).safeParse(JSON.parse(localStorage.getItem(key(subject)) ?? "[]"));
    return parsed.success ? parsed.data : [];
  } catch {
    return []; // storage blocked
  }
}

function savePapers(subject: string, papers: UploadedPaper[]): void {
  try {
    if (papers.length > 0) localStorage.setItem(key(subject), JSON.stringify(papers));
    else localStorage.removeItem(key(subject));
  } catch {
    // storage blocked: mocks just won't have your papers in them
  }
}

function rememberPaper(view: UploadView): void {
  const { result } = view;
  if (!result) return;
  savePapers(view.subject, [...papersOf(view.subject).filter((p) => p.paper.paperId !== result.paper.paperId), result]);
}
