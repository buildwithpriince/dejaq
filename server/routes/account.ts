// Google login, log out, the sign-up page and the college search (docs/PLAN-ACCOUNTS.md).
// Without the Supabase variables every route here answers 503 and the rest of the app carries on.

import { Router, type CookieOptions, type ErrorRequestHandler, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import {
  cleanPhone, COLLEGE_ID, COLLEGE_NAME_MAX, COLLEGE_SEARCH_MIN, COURSE_MAX, keyOf, NEXT_PATH, PHONE, PLACE_MAX, SEMESTER_MAX, semesterIsOld,
  type AccountResponse, type AddCollegeResponse, type CollegesResponse, type LoginProblem, type LoginResponse,
} from "../../shared/account.js";
import { endSession, signIn } from "../lib/db/accounts.js";
import type { DB } from "../lib/db/index.js";
import { addCollege, getStudyProfile, saveStudyProfile, searchColleges } from "../lib/db/profiles.js";
import { SupabaseError, type Supabase } from "../lib/db/supabase.js";
import type { Env } from "../lib/env.js";
import { HOUR, MINUTE, perDevice } from "../lib/limits.js";
import { CALLBACK_PATH, finishLogin, LOGIN_MAX_MS, packFlow, readFlow, sameState, startLogin } from "../lib/login.js";
import { keepOldSession, newSession, requireSession, sessionCookieName, sessionCookieOptions, sessionOf } from "../lib/session.js";

const id = z.string().regex(COLLEGE_ID);
/** Plain text in one line. It must have at least one letter or digit. */
const text = (min: number, max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((s) => s.normalize("NFKC").replace(/\s+/g, " ").trim())
    .pipe(z.string().min(min).max(max).regex(/^[^\p{Cc}\p{Cf}<>]*$/u))
    .refine((s) => min === 0 || keyOf(s) !== "");

const NoBody = z.strictObject({}).optional();
const LoginBody = z.strictObject({ next: z.string().regex(NEXT_PATH) });
const Callback = z.object({ s: z.string().max(64), code: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/) });
const ProfileBody = z.strictObject({
  collegeId: id,
  examBodyId: id,
  course: text(2, COURSE_MAX),
  branch: text(0, COURSE_MAX),
  semester: z.number().int().min(1).max(SEMESTER_MAX),
  phone: z.string().max(30).transform(cleanPhone).pipe(z.string().regex(PHONE)).nullable(),
});
const Search = z.strictObject({ q: z.string().max(100).refine((q) => keyOf(q).length >= COLLEGE_SEARCH_MIN) });
const CollegeBody = z.strictObject({ name: text(3, COLLEGE_NAME_MAX), city: text(2, PLACE_MAX), universityId: id.nullable() });

/** Logins started, and logins finished, per address in 15 minutes. A whole hostel can share one. */
export const LOGINS_PER_IP = 60;

export function accountRouter(db: DB, env: Env, sb: Supabase | null): Router {
  const router = Router();
  const session = sessionCookieName(env);
  const live = env.NODE_ENV === "production";
  const flowName = live ? "__Host-dq_login" : "dq_login";
  // Lax, not Strict: the student comes back through a link from another site.
  const flowCookie: CookieOptions = { httpOnly: true, secure: live, sameSite: "lax", path: "/" };

  const needsSupabase: RequestHandler = (_req, res, next) => {
    if (sb) return next();
    res.status(503).json({ error: "accounts are off" });
  };
  const needsAccount: RequestHandler = (req, res, next) => {
    if (req.device?.accountId) return next();
    res.status(req.device ? 403 : 401).json({ error: req.device ? "log in first" : "no session" });
  };
  const loginLimit = (refuse: RequestHandler) =>
    rateLimit({ windowMs: 15 * MINUTE, limit: LOGINS_PER_IP, standardHeaders: false, legacyHeaders: false, handler: refuse });
  const startLimit = loginLimit((_req, res) => {
    res.status(429).json({ error: "too many requests, slow down" });
  });
  // Supabase counts every code we ask about against our server's one address. Without a limit
  // here, somebody sending made-up codes could stop the login for everyone.
  const finishLimit = loginLimit((_req, res) => res.redirect(303, "/account?login=failed"));

  router.use(["/auth", "/account", "/colleges"], (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  // No session needed: logging in is how a new browser gets one.
  router.post("/auth/google", needsSupabase, startLimit, keepOldSession(db, env), (req, res) => {
    const parsed = LoginBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const { url, flow } = startLogin(sb!, env, parsed.data.next);
    res.cookie(flowName, packFlow(flow), { ...flowCookie, maxAge: LOGIN_MAX_MS });
    const body: LoginResponse = { url };
    res.json(body);
  });

  // The one GET that changes something, because a browser can only come back from Google with
  // a GET. The state and the secret in the cookie make it work only in the browser that began.
  router.get(CALLBACK_PATH.replace("/api", ""), finishLimit, async (req, res) => {
    const flow = readFlow(req.cookies?.[flowName]);
    res.clearCookie(flowName, flowCookie);
    const sorry = (why: LoginProblem) => res.redirect(303, `/account?login=${why}`);
    const back = Callback.safeParse(req.query);
    if (!sb || !flow) return sorry("expired");
    if (typeof req.query.error === "string") return sorry(req.query.error === "access_denied" ? "cancelled" : "failed");
    if (!back.success || !sameState(back.data.s, flow.state)) return sorry("expired");

    let accountId: string;
    try {
      accountId = await finishLogin(sb, back.data.code, flow.verifier);
    } catch (err) {
      console.error("[login]", err instanceof SupabaseError ? err.message : err);
      return sorry("failed");
    }
    // Looked up again: the device can have been deleted while we waited.
    const old = sessionOf(db, env, req);
    const fresh = newSession();
    signIn(db, { accountId, from: old.device, oldSessionHash: old.hash, fresh: fresh.device, now: Date.now() });
    res.cookie(session, fresh.token, sessionCookieOptions(env));

    const done = await getStudyProfile(sb, accountId).then(
      (profile) => profile !== null,
      () => true, // logged in all the same; the account page asks again
    );
    return res.redirect(303, done ? flow.next : `/account?next=${flow.next}`);
  });

  router.post("/auth/logout", requireSession, (req, res) => {
    if (!NoBody.safeParse(req.body).success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!req.device!.accountId) {
      // An anonymous browser has no way back to its data, so there is nothing to log out of.
      res.status(409).json({ error: "not logged in" });
      return;
    }
    endSession(db, sessionOf(db, env, req).hash!);
    const { maxAge: _maxAge, ...options } = sessionCookieOptions(env);
    res.clearCookie(session, options).status(204).end();
  });

  const account = async (accountId: string): Promise<AccountResponse> => {
    const profile = await getStudyProfile(sb!, accountId);
    return { signedIn: true, profile, askSemester: profile !== null && semesterIsOld(profile.semesterSetAt, Date.now()) };
  };

  // Asked before anyone has a session, so "not logged in" is an answer and not an error.
  router.get("/account", needsSupabase, async (req, res) => {
    const body: AccountResponse = req.device?.accountId ? await account(req.device.accountId) : { signedIn: false };
    res.json(body);
  });

  router.put("/account", needsSupabase, needsAccount, perDevice(30, HOUR), async (req, res) => {
    const parsed = ProfileBody.safeParse(req.body);
    const { accountId } = req.device!;
    if (!parsed.success || !(await saveStudyProfile(sb!, accountId!, parsed.data))) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    res.json(await account(accountId!));
  });

  router.get("/colleges", needsSupabase, needsAccount, perDevice(120, 10 * MINUTE), async (req, res) => {
    const parsed = Search.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const body: CollegesResponse = { colleges: await searchColleges(sb!, req.device!.accountId!, parsed.data.q) };
    res.json(body);
  });

  router.post("/colleges", needsSupabase, needsAccount, perDevice(10, HOUR), async (req, res) => {
    const parsed = CollegeBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const college = await addCollege(sb!, req.device!.accountId!, parsed.data);
    if (!college) {
      res.status(409).json({ error: "can't add that" });
      return;
    }
    const body: AddCollegeResponse = { college };
    res.status(201).json(body);
  });

  return router;
}

/** Supabase being down is not our crash: the page says so, and everything else keeps working. */
export const supabaseDown: ErrorRequestHandler = (err, req, res, next) => {
  if (!(err instanceof SupabaseError) || res.headersSent) return next(err);
  console.error(`[supabase] ${req.method} ${req.path}: ${err.message}`);
  res.status(503).json({ error: "accounts can't be reached" });
};
