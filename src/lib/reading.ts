// Papers that are being read right now. Whoever sent one hears when it is done, on whatever page
// they are by then, also after closing the app. This browser keeps two random codes per paper for
// that and nothing of the paper itself.

import { useEffect, useSyncExternalStore } from "react";
import { z } from "zod";
import { OWN_CODE } from "@shared/own";
import type { UploadView } from "@shared/types";
import { UPLOAD_ID, type UploadProblem } from "@shared/upload";
import { reloadOwn } from "./own";
import { send } from "./session";
import { HttpError } from "./subjects";

type Waiting = { id: string; code: string };
/** problem = null: it was read, and the paper is in the subject. */
export type Landed = Waiting & { problem: UploadProblem | null };

const KEY = "dq-reading";
const Stored = z.array(z.strictObject({ id: z.string().regex(UPLOAD_ID), code: z.string().regex(OWN_CODE) })).max(20);

function load(): Waiting[] {
  try {
    const parsed = Stored.safeParse(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
    return parsed.success ? parsed.data : [];
  } catch {
    return []; // storage blocked: it still works until the page is closed
  }
}

type State = { waiting: Waiting[]; landed: Landed[] };
let state: State = { waiting: load(), landed: [] };
const listeners = new Set<() => void>();
const over = new Set<string>(); // seen since this page was opened: an old copy of the list can't bring them back

function set(next: State): void {
  state = next;
  try {
    // One that landed stays in here until it has been seen.
    const all = [...next.landed.map(({ id, code }) => ({ id, code })), ...next.waiting];
    if (all.length > 0) localStorage.setItem(KEY, JSON.stringify(all));
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked
  }
  for (const l of listeners) l();
}

const drop = (list: Waiting[], id: string) => list.filter((w) => w.id !== id);

export function waitFor(code: string, id: string): void {
  if (over.has(id) || state.waiting.some((w) => w.id === id) || state.landed.some((w) => w.id === id)) return;
  set({ ...state, waiting: [...state.waiting, { id, code }] });
}

/** The student has seen it, or doesn't want to hear about it. */
export function seen(id: string): void {
  over.add(id);
  set({ waiting: drop(state.waiting, id), landed: state.landed.filter((l) => l.id !== id) });
}

async function ask(w: Waiting): Promise<void> {
  let view: UploadView;
  try {
    view = await send<UploadView>("GET", `/api/uploads/${w.id}`);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 0;
    if (status !== 401 && status !== 403 && status !== 404) return; // no connection: keep asking
    seen(w.id); // removed meanwhile, or logged out
    return void reloadOwn(w.code);
  }
  if (view.status === "processing") return;
  await reloadOwn(w.code);
  if (!state.waiting.some((x) => x.id === w.id)) return;
  set({ waiting: drop(state.waiting, w.id), landed: [...state.landed, { ...w, problem: view.status === "ready" ? null : (view.problem ?? "unreadable") }] });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Papers that landed and weren't looked at yet. Asks every few seconds while one is being read. Mounted once. */
export function useLanded(): Landed[] {
  const { waiting, landed } = useSyncExternalStore(subscribe, () => state);
  const ids = waiting.map((w) => w.id).join();
  useEffect(() => {
    if (!ids) return;
    let live = true;
    let timer = 0;
    let asked = 0;
    const round = async () => {
      await Promise.all(state.waiting.map(ask));
      if (!live) return;
      asked++;
      timer = window.setTimeout(() => void round(), asked < 10 ? 2000 : 5000);
    };
    timer = window.setTimeout(() => void round(), 1000);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [ids]);
  return landed;
}
