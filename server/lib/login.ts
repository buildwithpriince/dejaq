// Google login through Supabase, run by our server (the PKCE flow). The browser only follows
// two links; it never sees a key or a token. What comes back is a user id and nothing else.
//
//   1. start():  we make a secret, keep it in an httpOnly cookie, and send the student to
//      Supabase with its hash. Supabase sends them on to Google.
//   2. Google and Supabase send them back to /api/auth/callback with a one-time code.
//   3. finish(): we trade the code and the secret for the user. A code that was started in
//      another browser is worth nothing here, because that browser has the secret.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { COLLEGE_ID, NEXT_PATH } from "../../shared/account.js";
import { APP_HOST } from "../../shared/brand.js";
import type { Env } from "./env.js";
import { SupabaseError, type Supabase } from "./db/supabase.js";

export const CALLBACK_PATH = "/api/auth/callback";
export const LOGIN_MAX_MS = 10 * 60 * 1000;

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const Answer = z.object({ access_token: z.string().min(1), user: z.object({ id: z.string().regex(COLLEGE_ID) }) });

/** What the cookie remembers while the student is at Google. */
export type LoginFlow = { state: string; verifier: string; next: string };

const random = () => randomBytes(32).toString("base64url");

export const packFlow = (f: LoginFlow) => [f.state, f.verifier, f.next].join(".");
export function readFlow(cookie: unknown): LoginFlow | null {
  const [state = "", verifier = "", next = "", ...rest] = typeof cookie === "string" ? cookie.split(".") : [];
  return TOKEN.test(state) && TOKEN.test(verifier) && NEXT_PATH.test(next) && rest.length === 0 ? { state, verifier, next } : null;
}
/** The format goes first: letters outside ASCII take more bytes, and timingSafeEqual throws on two lengths. */
export const sameState = (given: string, state: string) => TOKEN.test(given) && timingSafeEqual(Buffer.from(given), Buffer.from(state));

/** Our own address. Never taken from the request: a made-up Host header must not decide where a login ends. */
export const appUrl = (env: Pick<Env, "APP_URL" | "NODE_ENV" | "PORT">) =>
  env.APP_URL ? new URL(env.APP_URL).origin : env.NODE_ENV === "production" ? `https://${APP_HOST}` : `http://localhost:${env.PORT}`;

export function startLogin(sb: Supabase, env: Env, next: string): { url: string; flow: LoginFlow } {
  const flow = { state: random(), verifier: random(), next };
  const url = new URL("/auth/v1/authorize", sb.url);
  url.search = new URLSearchParams({
    provider: "google",
    redirect_to: `${appUrl(env)}${CALLBACK_PATH}?s=${flow.state}`,
    code_challenge: createHash("sha256").update(flow.verifier).digest("base64url"),
    code_challenge_method: "s256",
    // Shared computers: always show which Google account it will be.
    prompt: "select_account",
  }).toString();
  return { url: url.toString(), flow };
}

/** The account behind a login code. Throws SupabaseError when the code isn't good. */
export async function finishLogin(sb: Supabase, code: string, verifier: string): Promise<string> {
  const res = await sb.auth("POST", "token?grant_type=pkce", { auth_code: code, code_verifier: verifier });
  if (!res.ok) throw new SupabaseError(`login code: HTTP ${res.status}`);
  const answer = Answer.safeParse(await res.json().catch(() => null));
  if (!answer.success) throw new SupabaseError("login code: unexpected answer");
  // Our own cookie is the session, so the one Supabase opened is closed again.
  sb.auth("POST", "logout?scope=local", undefined, answer.data.access_token).catch(() => undefined);
  return answer.data.user.id;
}

/** Deletes the login and, through it, the profile. Already gone is fine. */
export async function deleteLogin(sb: Supabase, accountId: string): Promise<void> {
  const res = await sb.auth("DELETE", `admin/users/${accountId}`);
  if (!res.ok && res.status !== 404) throw new SupabaseError(`delete login: HTTP ${res.status}`);
}
