// The way to our tables at Supabase (supabase/migrations). Every query there is a Postgres
// function with named parameters, so no SQL or filter is ever put together here. Plain fetch:
// the Supabase package would add a lot for the few calls we make.

import type { Env } from "../env.js";

export type Supabase = {
  /** Runs one of our Postgres functions and gives back its JSON. Validate it before use. */
  rpc(name: string, args: Record<string, unknown>): Promise<unknown>;
  /** A call to the login service, /auth/v1/... */
  auth(method: "POST" | "DELETE", path: string, body?: unknown, userToken?: string): Promise<Response>;
  url: string;
};

/** Supabase can't be reached, is paused or said no. The message never holds a key or a person's data. */
export class SupabaseError extends Error {
  override name = "SupabaseError";
}

const TIMEOUT_MS = 10_000;

/** Null without both variables: the app then runs without accounts. */
export function makeSupabase(env: Pick<Env, "SUPABASE_URL" | "SUPABASE_SECRET_KEY">): Supabase | null {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY: key } = env;
  if (!SUPABASE_URL || !key) return null;
  const url = new URL(SUPABASE_URL).origin;

  // The new keys (sb_secret_…) go in "apikey" only. The older service_role key is a JWT and
  // has to be the bearer token as well.
  const headers = (bearer?: string): Record<string, string> => {
    const token = bearer ?? (key.startsWith("sb_") ? undefined : key);
    return { apikey: key, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  };

  const request = async (what: string, path: string, init: RequestInit) => {
    try {
      return await fetch(url + path, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      throw new SupabaseError(`${what}: ${err instanceof Error ? err.name : "no answer"}`);
    }
  };

  return {
    url,
    async rpc(name, args) {
      const res = await request(name, `/rest/v1/rpc/${name}`, { method: "POST", headers: headers(), body: JSON.stringify(args) });
      // Postgres puts the values of a failed row in its message, so only the status is kept.
      if (!res.ok) throw new SupabaseError(`${name}: HTTP ${res.status}`);
      try {
        return await res.json();
      } catch {
        throw new SupabaseError(`${name}: not JSON`);
      }
    },
    auth: (method, path, body, userToken) =>
      request(path.split("?")[0]!.split("/").slice(0, 2).join("/"), `/auth/v1/${path}`, {
        method,
        headers: headers(userToken),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
  };
}
