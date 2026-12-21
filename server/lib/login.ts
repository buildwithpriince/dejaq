// Google login, run by our server (the PKCE flow). The browser only follows two links; it
// never sees a key or a token. What comes back is a Supabase user id and nothing else.
//
//   1. start():  we make a secret, keep it in an httpOnly cookie, and send the student to
//      Google with its hash.
//   2. Google sends them back to /api/auth/callback with a one-time code.
//   3. finish(): we trade the code and the secret for Google's signed note of who this is, and
//      Supabase checks that note and gives us the user. A code that was started in another
//      browser is worth nothing here, because that browser has the secret.
//
// Straight to Google and not through Supabase's own login page, because Google shows students
// the address it sends them back to: ours, instead of <random letters>.supabase.co.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { COLLEGE_ID, NEXT_PATH } from "../../shared/account.js";
import { APP_HOST } from "../../shared/brand.js";
import type { Env } from "./env.js";
import { SupabaseError, type Supabase } from "./db/supabase.js";

export const CALLBACK_PATH = "/api/auth/callback";
export const LOGIN_MAX_MS = 10 * 60 * 1000;

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const TIMEOUT_MS = 10_000;
const GoogleAnswer = z.object({ id_token: z.string().min(1), access_token: z.string().min(1) });
const Answer = z.object({ access_token: z.string().min(1), user: z.object({ id: z.string().regex(COLLEGE_ID) }) });

/** What the cookie remembers while the student is at Google. */
export type LoginFlow = { state: string; verifier: string; next: string };

/** Google said no, or can't be reached. The message never holds a code, a key or a person's data. */
export class GoogleError extends Error {
  override name = "GoogleError";
}

type GoogleKeys = { id: string; secret: string };
/** Null without both variables: nobody can log in then. */
export const googleKeys = (env: Pick<Env, "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET">): GoogleKeys | null =>
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET } : null;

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

/** Has to be the same, letter for letter, in both steps and in the list at Google. */
const callbackUrl = (env: Env) => `${appUrl(env)}${CALLBACK_PATH}`;

/** Ties Google's note to this one login. Made from the secret, so the cookie needn't hold a third one. */
const nonceOf = (verifier: string) => createHash("sha256").update(`nonce.${verifier}`).digest("base64url");

export function startLogin(google: GoogleKeys, env: Env, next: string): { url: string; flow: LoginFlow } {
  const flow = { state: random(), verifier: random(), next };
  const url = new URL("/o/oauth2/v2/auth", env.GOOGLE_URL ?? "https://accounts.google.com");
  url.search = new URLSearchParams({
    client_id: google.id,
    redirect_uri: callbackUrl(env),
    response_type: "code",
    scope: "openid email profile",
    state: flow.state,
    // Supabase wants the hash of it in the note, as hex, and the thing itself from us.
    nonce: createHash("sha256").update(nonceOf(flow.verifier)).digest("hex"),
    code_challenge: createHash("sha256").update(flow.verifier).digest("base64url"),
    code_challenge_method: "S256",
    // Shared computers: always show which Google account it will be.
    prompt: "select_account",
  }).toString();
  return { url: url.toString(), flow };
}

/** Google's signed note for a login code. Only Supabase reads what is in it. */
async function askGoogle(google: GoogleKeys, env: Env, code: string, verifier: string) {
  let res: Response;
  try {
    res = await fetch(new URL("/token", env.GOOGLE_URL ?? "https://oauth2.googleapis.com"), {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: google.id,
        client_secret: google.secret,
        redirect_uri: callbackUrl(env),
        code,
        code_verifier: verifier,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new GoogleError(`login code: ${err instanceof Error ? err.name : "no answer"}`);
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    // One word like invalid_client: the difference between a wrong key and an old code.
    const why = z.object({ error: z.string().regex(/^[a-z_]{1,40}$/) }).safeParse(body);
    throw new GoogleError(`login code: HTTP ${res.status}${why.success ? ` ${why.data.error}` : ""}`);
  }
  const answer = GoogleAnswer.safeParse(body);
  if (!answer.success) throw new GoogleError("login code: unexpected answer");
  return answer.data;
}

/** The account behind a login code. Throws GoogleError or SupabaseError when it isn't good. */
export async function finishLogin(sb: Supabase, google: GoogleKeys, env: Env, code: string, verifier: string): Promise<string> {
  const note = await askGoogle(google, env, code, verifier);
  const res = await sb.auth("POST", "token?grant_type=id_token", { provider: "google", ...note, nonce: nonceOf(verifier) });
  if (!res.ok) throw new SupabaseError(`login: HTTP ${res.status}`);
  const answer = Answer.safeParse(await res.json().catch(() => null));
  if (!answer.success) throw new SupabaseError("login: unexpected answer");
  // Our own cookie is the session, so the one Supabase opened is closed again.
  sb.auth("POST", "logout?scope=local", undefined, answer.data.access_token).catch(() => undefined);
  return answer.data.user.id;
}

/** Deletes the login and, through it, the profile. Already gone is fine. */
export async function deleteLogin(sb: Supabase, accountId: string): Promise<void> {
  const res = await sb.auth("DELETE", `admin/users/${accountId}`);
  if (!res.ok && res.status !== 404) throw new SupabaseError(`delete login: HTTP ${res.status}`);
}
