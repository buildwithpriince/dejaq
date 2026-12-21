// Students, courses and papers for the tests of subjects students add. Runs on the stand-in for
// Supabase, which has the real tables and functions.

import request from "supertest";
import { expect } from "vitest";
// @ts-expect-error plain JavaScript, shared with the browser tests
import { KEY, startFakeSupabase } from "../../e2e/fake-supabase.mjs";
import type { Ai } from "../../server/lib/ai.js";
import type { College } from "../../shared/account.js";
import type { OwnPaper, OwnSubjectsResponse } from "../../shared/own.js";
import type { OwnSubjectResponse, UploadView } from "../../shared/types.js";
import { makeTestApp } from "../helpers.js";
import { jpeg } from "./uploads.js";

export const ADMIN = "admin-token-for-tests-0000";
/** The topics tests/fixtures/uploads.ts sorts its questions into. */
export const TOPICS = ["AVL trees", "Quick sort", "Merge sort", "Graph terminology and representation", "Applications of linked lists"].map((topic) => ({
  unit: "Topics",
  topic,
}));

export type Method = "get" | "post" | "put" | "delete";
export type Course = { examBody?: "msu" | "gtu" | "spc"; college?: "msu" | "gtu" | "spc"; course?: string; branch?: string; semester?: number };

export function campus() {
  let n = 0;
  let test = 0;
  const c = {
    fake: null as unknown as Awaited<ReturnType<typeof startFakeSupabase>>,
    colleges: {} as Record<"msu" | "gtu" | "spc", College>,
    t: null as unknown as ReturnType<typeof makeTestApp>,

    async start() {
      c.fake = await startFakeSupabase();
      const nobody = "00000000-0000-4000-8000-000000000000";
      const find = async (word: string) => (await c.fake.rpc("college_search", { p_words: [word], p_account: nobody }))[0] as College;
      c.colleges = { msu: await find("msub"), gtu: await find("gtu"), spc: await find("sardar") };
    },
    stop: () => c.fake?.close(),
    cleanup: () => c.t.cleanup(),
    /** A new app and database of our own. Supabase stays: every test has a course for itself instead. */
    fresh(opts: { ai?: Ai; env?: Record<string, string> } = {}) {
      test++;
      if (c.t?.db.open) c.t.cleanup();
      c.fake.down = false;
      c.t = makeTestApp({ ...(opts.ai ? { ai: opts.ai } : {}), env: { SUPABASE_URL: c.fake.url, SUPABASE_SECRET_KEY: KEY, ADMIN_TOKEN: ADMIN, ...opts.env } });
    },
    sql: async (query: string, ...args: unknown[]) => (await c.fake.pg.query(query, args)).rows as Record<string, unknown>[],

    call(method: Method, path: string, sid = "", body?: object) {
      const r = request(c.t.app)[method](`/api${path}`).set("Cookie", sid);
      return body ? r.send(body) : r;
    },
    anonymous: async () => cookie(await c.call("post", "/session"), "dq_sid"),
    async login() {
      const email = `own${++n}@example.test`;
      const start = await c.call("post", "/auth/google", "", { next: "/" });
      const url = new URL(start.body.url);
      const state = new URL(url.searchParams.get("redirect_to")!).searchParams.get("s")!;
      const code = await c.fake.codeFor(email, url.searchParams.get("code_challenge"));
      return { email, sid: cookie(await c.call("get", `/auth/callback?s=${state}&code=${code}`, cookie(start, "dq_login")), "dq_sid") };
    },
    enrol: (sid: string, { examBody = "msu", college = examBody, course = `course ${test}`, branch = "CSE", semester = 3 }: Course = {}) =>
      c
        .call("put", "/account", sid, { collegeId: c.colleges[college].id, examBodyId: c.colleges[examBody].id, course, branch, semester, phone: null })
        .expect(200),
    /** Logged in, with a filled-in profile. */
    async student(over: Course = {}) {
      const { sid } = await c.login();
      await c.enrol(sid, over);
      return sid;
    },

    add: async (sid: string, name = "Data Structures", topics: object[] = TOPICS) =>
      (await c.call("post", "/my/subjects", sid, { name, topics }).expect(201)).body.code as string,
    open: async (sid: string, code: string) => (await c.call("get", `/my/subjects/${code}`, sid).expect(200)).body as OwnSubjectResponse,
    list: async (sid: string) => (await c.call("get", "/my/subjects", sid).expect(200)).body as OwnSubjectsResponse,
    join: (sid: string, code: string) => c.call("post", `/my/subjects/${code}/join`, sid),

    sendPaper(sid: string, code: string, fields: Record<string, string> = {}, pages = [jpeg({ seed: `${++n}` })]) {
      let r = c.call("post", `/my/subjects/${code}/papers`, sid);
      for (const [k, v] of Object.entries({ year: "2024", session: "endsem", shared: "yes", ...fields })) r = r.field(k, v);
      for (const p of pages) r = r.attach("pages", p, { filename: "p.jpg", contentType: "image/jpeg" });
      return r;
    },
    async read(sid: string, id: string): Promise<UploadView> {
      for (;;) {
        const { body } = await c.call("get", `/uploads/${id}`, sid).expect(200);
        if (body.status !== "processing") return body;
        await new Promise((r) => setTimeout(r, 10));
      }
    },
    /** Sends a paper, waits until it is read and gives it back as this student sees it. */
    async addPaper(sid: string, code: string, fields: Record<string, string> = {}, pages?: Buffer[]): Promise<OwnPaper> {
      const { body } = await c.sendPaper(sid, code, fields, pages).expect(202);
      expect(await c.read(sid, body.id)).toMatchObject({ status: "ready", problem: null });
      return (await c.open(sid, code)).subject.papers.find((p) => p.id === body.id)!;
    },
    page: (sid: string, id: string, nr = 1) => c.call("get", `/my/papers/${id}/pages/${nr}`, sid),
  };
  return c;
}

const cookie = (res: request.Response, name: string) =>
  ((res.headers["set-cookie"] ?? []) as unknown as string[]).find((v) => v.startsWith(`${name}=`) && !v.startsWith(`${name}=;`))?.split(";")[0] ?? "";
