// This device's own profile on the client: alias, invites, unlocks, delete.

import { useCallback, useEffect, useState } from "react";
import type { AliasRequest, AliasResponse, ClaimResponse, MeResponse, UnlockResponse } from "@shared/types";
import { countAction } from "./count";
import { forgetAura, noteTotal } from "./aura";
import { forgetFocus } from "./focus";
import { forgetSession, getMine, postMine, putMine, send, startWith } from "./session";
import { forgetLoaded, HttpError, type Loadable } from "./subjects";

/** Fired on window after a practice rating is saved. */
export const RATED = "dq-rated";

/** /me, with a way to ask again. Starts a device session if there is none. */
export function useMe(): [Loadable<MeResponse>, () => void] {
  const [me, setMe] = useState<Loadable<MeResponse>>({ state: "loading" });
  const load = useCallback(() => {
    getMe().then(
      (data) => setMe({ state: "ready", data }),
      (err: unknown) => setMe({ state: "error", status: err instanceof HttpError ? err.status : 0 }),
    );
  }, []);
  useEffect(load, [load]);
  return [me, load];
}

export async function getMe(): Promise<MeResponse> {
  const me = await getMine<MeResponse>("/api/me");
  noteTotal(me.aura.total, true);
  return me;
}

export async function saveAlias(body: AliasRequest): Promise<AliasResponse> {
  const saved = await putMine<AliasResponse>("/api/me/alias", body);
  forgetLoaded();
  return saved;
}

export async function declassify(subject: string): Promise<UnlockResponse> {
  const res = await postMine<UnlockResponse>("/api/unlocks", { subject });
  countAction("unlock");
  forgetLoaded();
  return res;
}

const claims = new Map<string, Promise<ClaimResponse>>();

/**
 * Tells the server an invite link was opened. Its answer carries the session cookie of
 * a new device, so it must go out before anything else asks for a session, and only once.
 */
export function claimInvite(code: string): Promise<ClaimResponse> {
  let claim = claims.get(code);
  if (!claim) {
    claim = send<ClaimResponse>("POST", "/api/invites/claim", { code }).then((res) => {
      if (res.status === "welcome") rememberInvited(true);
      return res;
    });
    claim.catch(() => claims.delete(code));
    claims.set(code, claim);
    startWith(claim).catch(() => undefined);
  }
  return claim;
}

// "Came through an invite link and isn't done yet", so the other screens know to show
// the next step without asking the server on every visit.
const INVITED = "dq-invited";

export function isInvited(): boolean {
  try {
    return localStorage.getItem(INVITED) === "1";
  } catch {
    return false;
  }
}

export function rememberInvited(on: boolean): void {
  try {
    if (on) localStorage.setItem(INVITED, "1");
    else localStorage.removeItem(INVITED);
  } catch {
    // storage blocked: the invite still counts, there is just no reminder
  }
}

/** Deletes everything on the server and on this device. False when there was nothing on the server. */
export async function deleteMyData(): Promise<boolean> {
  let had = true;
  try {
    await send("DELETE", "/api/me");
  } catch (err) {
    if (!(err instanceof HttpError && err.status === 401)) throw err;
    had = false; // never had a session
  }
  await forgetThisBrowser();
  return had;
}

/** Clears everything this browser kept about a student: after a delete, or a log out. */
export async function forgetThisBrowser(): Promise<void> {
  forgetSession();
  forgetLoaded();
  forgetFocus();
  forgetAura();
  claims.clear();
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith("dq-")) localStorage.removeItem(key);
  } catch {
    // storage blocked: nothing was saved
  }
  // The offline copy of the subject list has the alias in it.
  if ("caches" in window) {
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const req of await cache.keys()) if (new URL(req.url).pathname.startsWith("/api/")) await cache.delete(req);
    }
  }
}
