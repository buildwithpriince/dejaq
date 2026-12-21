// Squad calls, and the board that asks again every 15 s while it is on screen.

import { useCallback, useEffect, useState } from "react";
import { POLL_MS } from "@shared/squad";
import type { SquadLiveResponse, SquadRefusal, SquadResponse } from "@shared/types";
import { countAction } from "./count";
import { ensureSession, getMine } from "./session";
import { HttpError, type Loadable } from "./subjects";

export type Board = SquadLiveResponse & { at: number };

export function useBoard(id: string): [Loadable<Board>, () => void] {
  const [board, setBoard] = useState<Loadable<Board>>({ state: "loading" });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true;
    const load = () => {
      if (document.hidden) return;
      getMine<SquadLiveResponse>(`/api/squads/${id}/live`).then(
        (data) => live && setBoard({ state: "ready", data: { ...data, at: Date.now() } }),
        (err: unknown) => {
          const status = err instanceof HttpError ? err.status : 0;
          // A lost connection keeps the last board. Being removed doesn't.
          if (live) setBoard((b) => (b.state === "ready" && status !== 403 ? b : { state: "error", status }));
        },
      );
    };
    load();
    const timer = window.setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [id, again]);
  return [board, useCallback(() => setAgain((n) => n + 1), [])];
}

const REFUSALS: Record<SquadRefusal, string> = {
  "no-alias": "pick an alias first.",
  "in-squad": "you're already in a squad. leave it first.",
  full: "that squad is full. 12 is the max.",
  "not-allowed": "that name won't fly. pick another.",
};

/** Creates or joins. Resolves to what went wrong, or null. */
export async function enterSquad(path: "/api/squads" | "/api/squads/join", body: object): Promise<{ id: string } | { refusal: string; noAlias: boolean }> {
  try {
    await ensureSession();
    const res = await fetch(path, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    if (res.ok) {
      countAction(path === "/api/squads" ? "make-squad" : "join-squad");
      return (await res.json()) as SquadResponse;
    }
    const { error } = (await res.json().catch(() => ({}))) as { error?: string };
    const refusal =
      REFUSALS[error as SquadRefusal] ??
      (res.status === 404
        ? "no squad has that code. it may have been changed, ask for a new link."
        : res.status === 429
          ? "that's a lot of tries. try again in an hour."
          : res.status === 400
            ? "that doesn't look right. check it and try again."
            : "that didn't work. try again.");
    return { refusal, noAlias: error === "no-alias" };
  } catch {
    return { refusal: "no connection. try again.", noAlias: false };
  }
}
