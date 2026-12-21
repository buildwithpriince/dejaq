import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript, shared with the browser tests
import { CLIENT, loginEnv, startFakeSupabase } from "../e2e/fake-supabase.mjs";
import { MERGED_TABLES, mergeDevice, SESSIONS_PER_ACCOUNT } from "../server/lib/db/accounts.js";
import { addEvent, auraTotal } from "../server/lib/db/events.js";
import { readLists } from "../scripts/load-colleges.js";
import { searchText } from "../server/lib/db/profiles.js";
import { appUrl } from "../server/lib/login.js";
import { LOGINS_PER_IP } from "../server/routes/account.js";
import { COLLEGES_PER_ACCOUNT, keyOf, semesterIsOld, studyKey, type College } from "../shared/account.js";
import { FOCUS_MAX_PER_DAY, MOCK_MIN_MS } from "../shared/aura.js";
import { istDayStart } from "../shared/time.js";
import { makeTestApp } from "./helpers.js";

const ADMIN = "admin-token-for-tests-0000";
let fake: Awaited<ReturnType<typeof startFakeSupabase>>;
beforeAll(async () => {
  fake = await startFakeSupabase();
}, 60_000);
afterAll(() => fake?.close());

let t: ReturnType<typeof makeTestApp>;
beforeEach(() => {
  fake.down = false;
  t = makeTestApp({ env: { ...loginEnv(fake.url), ADMIN_TOKEN: ADMIN } });
});
afterEach(() => t.cleanup());

type Method = "get" | "post" | "put" | "delete";
const call = (method: Method, path: string, cookie = "", body?: object) => {
  const r = request(t.app)[method](`/api${path}`).set("Cookie", cookie);
  return body ? r.send(body) : r;
};
const setCookies = (res: request.Response) => (res.headers["set-cookie"] ?? []) as unknown as string[];
const cookie = (res: request.Response, name: string) => setCookies(res).find((c) => c.startsWith(`${name}=`) && !c.startsWith(`${name}=;`))?.split(";")[0] ?? "";
const anonymous = async () => cookie(await call("post", "/session"), "dq_sid");

let n = 0;
const someone = () => `student${++n}@example.test`;

/** Up to Google and back: what the browser holds when it returns. */
async function atGoogle(email: string, next = "/passport") {
  const start = await call("post", "/auth/google", "", { next }).expect(200);
  const url = new URL(start.body.url);
  const state = url.searchParams.get("state")!;
  return { url, state, flow: cookie(start, "dq_login"), code: await fake.codeFor(email, url.searchParams) };
}
/** Logs in and gives back the new session cookie. */
async function login(email: string, sid = "", next = "/passport") {
  const { state, flow, code } = await atGoogle(email, next);
  const res = await call("get", `/auth/callback?state=${state}&code=${code}`, [flow, sid].filter(Boolean).join("; ")).expect(303);
  return { sid: cookie(res, "dq_sid"), to: res.headers.location, res };
}
const search = async (sid: string, q: string) => (await call("get", `/colleges?q=${encodeURIComponent(q)}`, sid).expect(200)).body.colleges as College[];
const details = async (sid: string, over: object = {}) => {
  const [msu] = await search(sid, "msu baroda");
  return { collegeId: msu!.id, examBodyId: msu!.id, course: "B.Tech", branch: "CSE", semester: 5, phone: null, ...over };
};
const deviceId = (email: string) =>
  fake.pg.query("select id from auth.users where email = $1", [email]).then((r: { rows: { id: string }[] }) =>
    t.db.prepare("SELECT id FROM devices WHERE account_id = ?").pluck().get(r.rows[0]!.id) as string);

describe("logging in", () => {
  it("sends the student to Google with a hashed secret, and keeps the secret in an httpOnly cookie", async () => {
    const res = await call("post", "/auth/google", "", { next: "/upload" }).expect(200);
    const url = new URL(res.body.url);
    expect(url.origin + url.pathname).toBe(`${fake.url}/o/oauth2/v2/auth`);
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/auth/callback");
    expect(url.searchParams.get("state")).toMatch(/^[\w-]{43}$/);
    const set = setCookies(res)[0]!;
    expect(set).toMatch(/^dq_login=.*HttpOnly.*SameSite=Lax/);
    expect(res.body.url).not.toContain(set.split(".")[1]); // the secret itself stays in the cookie
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it.each(["https://evil.test", "//evil.test", "/\\evil.test", "/a?b", "", "upload"])("refuses to come back to %j", async (next) => {
    await call("post", "/auth/google", "", { next }).expect(400);
  });

  it("refuses unknown fields and other sites", async () => {
    await call("post", "/auth/google", "", { next: "/", extra: 1 }).expect(400);
    await request(t.app).post("/api/auth/google").set("Sec-Fetch-Site", "same-site").send({ next: "/" }).expect(403);
  });

  it("gives a new student an account and the sign-up page, and goes where they wanted once that is filled in", async () => {
    const email = someone();
    const first = await login(email, "", "/upload");
    expect(first.to).toBe("/account?next=/upload");
    expect((await call("get", "/me", first.sid).expect(200)).body.signedIn).toBe(true);
    await call("put", "/account", first.sid, await details(first.sid)).expect(200);
    expect((await login(email, "", "/upload")).to).toBe("/upload");
  });

  it("keeps the anonymous device's data and retires its old cookie", async () => {
    const before = await anonymous();
    await call("put", "/me/alias", before, { alias: "quiet_owl_11", usesRealName: false }).expect(200);
    const { sid } = await login(someone(), before);
    expect(sid).not.toBe(before);
    expect((await call("get", "/me", sid)).body.alias).toBe("quiet_owl_11");
    await call("get", "/me", before).expect(401);
  });

  it("opens the same account on a second browser", async () => {
    const email = someone();
    const [a, b] = [await login(email), await login(email)];
    await call("put", "/me/alias", a.sid, { alias: "two_screens_1", usesRealName: false }).expect(200);
    expect((await call("get", "/me", b.sid)).body.alias).toBe("two_screens_1");
  });

  it("keeps at most ten browsers per account", async () => {
    const email = someone();
    const all = [];
    for (let i = 0; i <= SESSIONS_PER_ACCOUNT; i++) all.push(await login(email));
    expect(t.db.prepare("SELECT COUNT(*) FROM account_sessions").pluck().get()).toBe(SESSIONS_PER_ACCOUNT);
    await call("get", "/me", all.at(-1)!.sid).expect(200);
  });

  it("switching accounts in one browser mixes nothing and ends the first login", async () => {
    const one = await login(someone());
    await call("put", "/me/alias", one.sid, { alias: "first_one_1", usesRealName: false }).expect(200);
    const two = await login(someone(), one.sid);
    expect((await call("get", "/me", two.sid)).body.alias).toBeNull();
    await call("get", "/me", one.sid).expect(401);
  });

  it("refuses a login that began in another browser, a wrong state, a used code and a made-up one", async () => {
    const mine = await atGoogle(someone());
    const theirs = await atGoogle(someone());
    const back = async (state: string, code: string, jar: string) => {
      const res = await call("get", `/auth/callback?state=${state}&code=${code}`, jar).expect(303);
      return [res.headers.location, cookie(res, "dq_sid")];
    };
    expect(await back(mine.state, mine.code, "")).toEqual(["/account?login=expired", ""]);
    expect(await back(theirs.state, theirs.code, mine.flow)).toEqual(["/account?login=expired", ""]);
    // Their code with my own state: the secret in my cookie doesn't fit it.
    expect(await back(mine.state, theirs.code, mine.flow)).toEqual(["/account?login=failed", ""]);
    expect(await back(mine.state, mine.code, "dq_login=a.b./x")).toEqual(["/account?login=expired", ""]);
    const ok = await back(mine.state, mine.code, mine.flow);
    expect(ok[1]).not.toBe("");
    expect(await back(mine.state, mine.code, mine.flow)).toEqual(["/account?login=failed", ""]);
  });

  it("a state with letters outside ASCII is just a wrong one", async () => {
    const { flow, code } = await atGoogle(someone());
    const res = await call("get", `/auth/callback?state=${encodeURIComponent("é".repeat(43))}&code=${code}`, flow).expect(303);
    expect(res.headers.location).toBe("/account?login=expired");
  });

  it("stops asking Google about made-up codes after a while", async () => {
    const { state, flow } = await atGoogle(someone());
    const asked = () => fake.calls.filter((c: string) => c === "POST /token").length;
    const before = asked();
    for (let i = 0; i < LOGINS_PER_IP + 5; i++) {
      const res = await call("get", `/auth/callback?state=${state}&code=made-up-code`, flow).expect(303);
      expect(res.headers.location).toBe("/account?login=failed");
    }
    expect(asked() - before).toBe(LOGINS_PER_IP);
  });

  it("says so when the student cancels at Google, or Supabase is down", async () => {
    const { state, flow, code } = await atGoogle(someone());
    const no = await call("get", `/auth/callback?state=${state}&error=access_denied`, flow).expect(303);
    expect(no.headers.location).toBe("/account?login=cancelled");
    fake.down = true;
    const down = await call("get", `/auth/callback?state=${state}&code=${code}`, flow).expect(303);
    expect(down.headers.location).toBe("/account?login=failed");
  });

  it("goes to the real Google, and stays off without its keys", async () => {
    const { GOOGLE_URL: _url, ...real } = loginEnv(fake.url);
    const live = makeTestApp({ env: real });
    const { body } = await request(live.app).post("/api/auth/google").send({ next: "/" }).expect(200);
    expect(body.url).toMatch(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?client_id=/);
    expect(body.url).not.toContain(CLIENT.secret);
    expect(body.url).not.toContain("supabase");
    live.cleanup();

    const off = makeTestApp({ env: { ...real, GOOGLE_CLIENT_SECRET: "" } });
    await request(off.app).post("/api/auth/google").send({ next: "/" }).expect(503);
    expect((await request(off.app).get("/api/subjects").expect(200)).body.accounts).toBe(false);
    off.cleanup();
  });

  it("Supabase refuses a note from Google that belongs to another login", async () => {
    // The code is good for Google, but the note was made for a login with another nonce.
    const { url, state, flow } = await atGoogle(someone());
    url.searchParams.set("nonce", "0".repeat(64));
    const code = await fake.codeFor(someone(), url.searchParams);
    const res = await call("get", `/auth/callback?state=${state}&code=${code}`, flow).expect(303);
    expect(res.headers.location).toBe("/account?login=failed");
    expect(cookie(res, "dq_sid")).toBe("");
  });

  it("uses __Host- cookies and our own address when live, whatever the Host header says", async () => {
    const env = { NODE_ENV: "production" as const, PORT: 3000, APP_URL: undefined };
    expect(appUrl(env)).toBe("https://dejaq.embarko.app");
    const prod = makeTestApp({ env: { NODE_ENV: "production", ...loginEnv(fake.url) } });
    const res = await request(prod.app).post("/api/auth/google").set("Host", "evil.test").send({ next: "/" });
    expect(setCookies(res)[0]).toMatch(/^__Host-dq_login=.*Path=\/;.*HttpOnly; Secure; SameSite=Lax$/);
    expect(res.body.url).toContain(encodeURIComponent("https://dejaq.embarko.app/api/auth/callback"));
    prod.cleanup();
  });

  it("never takes an account's session from the old cookie name", async () => {
    const { sid } = await login(someone());
    const prod = makeTestApp({ env: { NODE_ENV: "production", DATA_DIR: t.env.DATA_DIR }, dataDir: t.env.DATA_DIR });
    const res = await request(prod.app).post("/api/session").set("Cookie", sid);
    expect(res.body).toEqual({ created: true });
    prod.db.close();
  });
});

describe("logging out", () => {
  it("ends this browser's login only", async () => {
    const email = someone();
    const [a, b] = [await login(email), await login(email)];
    const res = await call("post", "/auth/logout", a.sid).expect(204);
    expect(setCookies(res)[0]).toMatch(/^dq_sid=;/);
    await call("get", "/me", a.sid).expect(401);
    await call("get", "/me", b.sid).expect(200);
  });
  it("needs a login", async () => {
    await call("post", "/auth/logout").expect(401);
    await call("post", "/auth/logout", await anonymous()).expect(409);
    await call("post", "/auth/logout", (await login(someone())).sid, { all: true }).expect(400);
  });
});

describe("the sign-up page", () => {
  it("is empty without a login, and empty again for a new account", async () => {
    expect((await call("get", "/account").expect(200)).body).toEqual({ signedIn: false });
    expect((await call("get", "/account", await anonymous())).body).toEqual({ signedIn: false });
    expect((await call("get", "/account", (await login(someone())).sid)).body).toEqual({ signedIn: true, profile: null, askSemester: false });
  });

  it("saves the course and gives it back, only to its owner", async () => {
    const { sid } = await login(someone());
    const res = await call("put", "/account", sid, await details(sid, { phone: "+91 98765-43210" })).expect(200);
    expect(res.body).toMatchObject({
      signedIn: true,
      askSemester: false,
      profile: { course: "B.Tech", branch: "CSE", semester: 5, phone: "+919876543210", college: { city: "Vadodara" }, examBody: { name: expect.stringContaining("Baroda") } },
    });
    expect((await call("get", "/account", sid)).body).toEqual(res.body);
    expect((await call("get", "/account", (await login(someone())).sid)).body.profile).toBeNull();
  });

  it("gives two students who write their course differently the same match key", async () => {
    const [a, b] = [(await login(someone())).sid, (await login(someone())).sid];
    await call("put", "/account", a, await details(a)).expect(200);
    await call("put", "/account", b, await details(b, { course: "B.E. / B.Tech", branch: "Computer Science & Engineering" })).expect(200);
    const { rows } = await fake.pg.query("select distinct course_key, branch_key from public.profiles where course_key = 'b e b tech'");
    expect(rows).toEqual([{ course_key: "b e b tech", branch_key: "computer science and engineering" }]);
  });

  it("asks for the semester again in a new term", async () => {
    const { sid } = await login(someone());
    await call("put", "/account", sid, await details(sid)).expect(200);
    await fake.pg.query("update public.profiles set semester_set_at = now() - interval '7 months'");
    expect((await call("get", "/account", sid)).body.askSemester).toBe(true);
  });

  it("refuses bad input", async () => {
    const { sid } = await login(someone());
    const good = await details(sid);
    const [college] = await search(sid, "sardar");
    for (const bad of [
      { semester: 0 }, { semester: 13 }, { semester: 2.5 }, { phone: "12345" }, { phone: "call me maybe" }, { course: "" }, { course: "!!" }, { course: "x".repeat(61) },
      { branch: "<b>" }, { collegeId: "1" }, { collegeId: good.collegeId.replace(/.$/, (c) => (c === "0" ? "1" : "0")) }, { email: "a@b.c" },
      { examBodyId: college!.id }, // another college can't set my paper
    ]) {
      expect((await call("put", "/account", sid, { ...good, ...bad })).status, JSON.stringify(bad)).toBe(400);
    }
  });

  it("needs a login", async () => {
    const body = await details((await login(someone())).sid);
    await call("put", "/account", "", body).expect(401);
    await call("put", "/account", await anonymous(), body).expect(403);
  });
});

describe("colleges", () => {
  it("finds them by word starts, initials and city, universities first", async () => {
    const { sid } = await login(someone());
    expect((await search(sid, "MSU")).map((c) => c.name)).toEqual(["Maharaja Sayajirao University of Baroda"]);
    expect((await search(sid, "gujarat"))[0]!.kind).toBe("university");
    expect((await search(sid, "engg anand"))).toEqual([]);
    expect((await search(sid, "eng anand"))[0]).toMatchObject({ name: "Sardar Patel College of Engineering", university: { name: "Gujarat Technological University" } });
    expect(await search(sid, "100%_")).toEqual([]);
  });
  it("puts the best match first, whatever short or old name was typed", async () => {
    const { rows } = readLists(
      [
        "Aishe Code,Name,State,District,Website",
        "U-901,University of Delhi,Delhi,North,www.du.ac.in",
        "U-902,Durgapur Technical University,Bihar,Dumka,-",
        'U-903,"Indian Institute of Technology, Mumbai",Maharashtra,Mumbai,www.iitb.ac.in',
        "U-904,Sardar Vallabhbhai National Institute of Technology,Gujarat,Surat,www.svnit.ac.in",
        ...Array.from({ length: 25 }, (_, i) => `U-95${i},Quartz University ${i},Kerala,Kollam,-`),
      ].join("\n"),
      "Aishe Code,Name,State,District,University Name\nC-901,DU Arts College,Delhi,North,",
    );
    await fake.rpc("college_import", { p_rows: rows });
    const { sid } = await login(someone());
    const names = async (q: string) => (await search(sid, q)).map((c) => c.name);
    expect(await names("du")).toEqual(["University of Delhi", "Durgapur Technical University", "DU Arts College"]);
    expect(await names("delhi university")).toEqual(["University of Delhi"]);
    expect(await names("iit bombay")).toEqual(["Indian Institute of Technology, Mumbai"]);
    expect(await names("nit surat")).toEqual(["Sardar Vallabhbhai National Institute of Technology"]);
    expect(await names("quartz")).toHaveLength(20);
    expect(await names("it's a 'quote' & | ! :*")).toEqual([]);
  });

  it("needs a login and something to look for", async () => {
    await call("get", "/colleges?q=msu").expect(401);
    await call("get", "/colleges?q=msu", await anonymous()).expect(403);
    const { sid } = await login(someone());
    for (const q of ["", "a", "%%%", "x".repeat(101)]) await call("get", `/colleges?q=${encodeURIComponent(q)}`, sid).expect(400);
    await call("get", "/colleges?q=msu&all=1", sid).expect(400);
  });

  it("one that isn't listed can be used at once, is seen by its student only, and is never added twice", async () => {
    const [a, b] = [(await login(someone())).sid, (await login(someone())).sid];
    const body = { name: "Narmada  Valley College", city: "Bharuch", universityId: null };
    const { college } = (await call("post", "/colleges", a, body).expect(201)).body as { college: College };
    expect(college).toMatchObject({ name: "Narmada Valley College", city: "Bharuch", kind: "college", university: null });
    await call("put", "/account", a, await details(a, { collegeId: college.id, examBodyId: college.id })).expect(200);
    expect(await search(a, "narmada")).toHaveLength(1);
    expect(await search(b, "narmada")).toEqual([]);
    const again = (await call("post", "/colleges", b, { ...body, name: "NARMADA VALLEY COLLEGE" }).expect(201)).body as { college: College };
    expect(again.college.id).toBe(college.id);
  });

  it("refuses too many, an unknown university and bad input", async () => {
    const { sid } = await login(someone());
    const add = (over: object = {}) => call("post", "/colleges", sid, { name: `Hill College ${++n}`, city: "Nashik", universityId: null, ...over });
    const [college] = await search(sid, "sardar patel");
    await add({ universityId: college!.id }).expect(409); // not a university
    for (const bad of [{ name: "ab" }, { name: "<script>" }, { city: "" }, { state: "x" }]) await add(bad).expect(400);
    for (let i = 0; i < COLLEGES_PER_ACCOUNT; i++) await add().expect(201);
    await add().expect(409);
    await call("post", "/colleges", "", {}).expect(401);
    await call("post", "/colleges", await anonymous(), {}).expect(403);
  });

  it("an admin lists it, or moves its students to the right one", async () => {
    const { sid } = await login(someone());
    const admin = (method: "get" | "post", path: string, body?: object) => request(t.app)[method](`/api/admin${path}`).set("x-admin-token", ADMIN).send(body);
    const add = async (name: string) => (await call("post", "/colleges", sid, { name, city: "Surat", universityId: null })).body.college as College;
    const [good, typo] = [await add("Tapi Science College"), await add("Goverment Enginering College")];
    await call("put", "/account", sid, await details(sid, { collegeId: typo.id, examBodyId: typo.id })).expect(200);
    const waiting = (await admin("get", "/colleges").expect(200)).body.colleges as (College & { students: number })[];
    expect(waiting.find((c) => c.id === typo.id)?.students).toBe(1);

    await admin("post", `/colleges/${good.id}`, { sameAs: null }).expect(204);
    const other = (await login(someone())).sid;
    expect(await search(other, "tapi")).toHaveLength(1);
    const right = (await search(sid, "government"))[0]!;
    await admin("post", `/colleges/${typo.id}`, { sameAs: typo.id }).expect(404);
    await admin("post", `/colleges/${typo.id}`, { sameAs: right.id }).expect(204);
    expect((await call("get", "/account", sid)).body.profile).toMatchObject({ college: { id: right.id }, examBody: { id: right.id } });
    await admin("post", `/colleges/${typo.id}`, { sameAs: null }).expect(404);
    await admin("post", "/colleges/x", { sameAs: null }).expect(400);
    await request(t.app).get("/api/admin/colleges").set("Cookie", sid).expect(401);
    await request(t.app).post(`/api/admin/colleges/${good.id}`).set("Cookie", sid).send({ sameAs: null }).expect(401);
  });
});

describe("deleting an account", () => {
  it("removes the login, the profile and the device, on every browser", async () => {
    const email = someone();
    const [a, b] = [await login(email), await login(email)];
    await call("put", "/account", a.sid, await details(a.sid, { phone: "9876543210" })).expect(200);
    await call("delete", "/me", a.sid).expect(204);
    await call("get", "/me", b.sid).expect(401);
    const left = await fake.pg.query("select (select count(*) from auth.users where email = $1)::int as users, (select count(*) from public.profiles where phone = '9876543210')::int as profiles", [email]);
    expect(left.rows).toEqual([{ users: 0, profiles: 0 }]);
    expect(t.db.prepare("SELECT COUNT(*) FROM devices").pluck().get()).toBe(0);
  });
  it("deletes nothing while Supabase is down, and works afterwards", async () => {
    const { sid } = await login(someone());
    fake.down = true;
    await call("delete", "/me", sid).expect(503);
    await call("get", "/me", sid).expect(200);
    fake.down = false;
    await call("delete", "/me", sid).expect(204);
  });
});

describe("without Supabase", () => {
  it("when it is down, the subjects, focus and squads still work, logged in or not", async () => {
    const { sid } = await login(someone());
    fake.down = true;
    await call("put", "/me/alias", sid, { alias: "still_here_1", usesRealName: false }).expect(200);
    await call("get", "/subjects/ds", sid).expect(200);
    await call("post", "/focus/start", sid, { kind: "focus", subject: "ds", phoneDown: false }).expect(200);
    await call("post", "/squads", sid, { name: "night shift" }).expect(201);
    for (const path of ["/account", "/colleges?q=msu"]) await call("get", path, sid).expect(503);
  });
  it("when it was never set up, the app says so and the rest works", async () => {
    const off = makeTestApp();
    expect((await request(off.app).get("/api/subjects")).body.accounts).toBe(false);
    for (const path of ["/account", "/colleges?q=msu"]) await request(off.app).get(`/api${path}`).expect(503);
    await request(off.app).post("/api/auth/google").send({ next: "/" }).expect(503);
    await request(off.app).post("/api/session").expect(201);
    off.cleanup();
  });
});

describe("the tables", () => {
  it("are closed to the public key", async () => {
    for (const role of ["anon", "authenticated"]) {
      for (const sql of ["select * from public.profiles", "select * from public.colleges", "select public.college_queue()", "select public.profile_get(gen_random_uuid())"]) {
        await expect(
          fake.pg.transaction(async (tx: { exec(s: string): Promise<unknown> }) => {
            await tx.exec(`set local role ${role}`);
            await tx.exec(sql);
          }),
          `${role}: ${sql}`,
        ).rejects.toThrow(/permission denied/);
      }
    }
    const { rows } = await fake.pg.query(
      `select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
         and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`,
    );
    expect(rows).toEqual([]);
    const open = await fake.pg.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity");
    expect(open.rows).toEqual([]);
  });
});

describe("adding an anonymous device to an account", () => {
  const now = istDayStart(Date.UTC(2026, 11, 16)) + 12 * 3_600_000;
  const device = (id: string, alias: string | null = null, invitedBy: string | null = null) =>
    t.db
      .prepare("INSERT INTO devices (id, session_hash, alias, alias_key, invite_code, invited_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, `h-${id}`, alias, alias?.toLowerCase() ?? null, `code-${id}`, invitedBy, id === "anon" ? 100 : 200);
  const sql = (text: string, ...args: unknown[]) => t.db.prepare(text).run(...args);
  const count = (text: string, ...args: unknown[]) => t.db.prepare(text).pluck().get(...args);
  beforeEach(() => {
    device("anon", "anon_owl_1");
    device("acct");
  });

  it("knows every table that points at a device", () => {
    const tables = t.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all() as string[];
    const pointing = tables.filter((name) => (t.db.pragma(`foreign_key_list(${name})`) as { table: string }[]).some((k) => k.table === "devices"));
    expect(pointing.sort()).toEqual([...MERGED_TABLES].sort());
  });

  it("takes the alias when the account has none, keeps the older date, and leaves nothing behind", () => {
    mergeDevice(t.db, "anon", "acct", now);
    expect(t.db.prepare("SELECT id, alias, alias_key, created_at FROM devices").all()).toEqual([
      { id: "acct", alias: "anon_owl_1", alias_key: "anon_owl_1", created_at: 100 },
    ]);
  });

  it("counts a focus minute once, and never more than a day allows", () => {
    const minute = (deviceId: string, at: number) => addEvent(t.db, { deviceId, type: "focus_minute", value: 1, at });
    for (let i = 0; i < 200; i++) minute("acct", now + i * 60_000);
    for (let i = 0; i < 20; i++) minute("anon", now + i * 60_000 + 5_000); // the same 20 minutes, on two screens
    for (let i = 0; i < 150; i++) minute("anon", now - (i + 2) * 60_000);
    minute("anon", now - 86_400_000); // the day before has room
    mergeDevice(t.db, "anon", "acct", now);
    expect(auraTotal(t.db, "acct")).toBe(FOCUS_MAX_PER_DAY + 1);
  });

  it("counts stamps, streak days and cards once", () => {
    for (const id of ["anon", "acct"]) {
      sql("INSERT INTO stamps VALUES (?, 'LEGEND', 1)", id);
      addEvent(t.db, { deviceId: id, type: "stamp", value: 100, meta: "LEGEND", at: 1 });
      addEvent(t.db, { deviceId: id, type: "streak", value: 10, meta: "1", at: now });
      addEvent(t.db, { deviceId: id, type: "practice", value: 5, at: now });
    }
    sql("INSERT INTO practice_state VALUES ('anon', 'q1', 'nailed', 1, 3, 1), ('acct', 'q1', 'kinda', 1, 1, 0)");
    sql("INSERT INTO practice_state VALUES ('anon', 'q2', 'kinda', 1, 1, 0)");
    addEvent(t.db, { deviceId: "anon", type: "practice", value: 5, at: now + 1 });
    mergeDevice(t.db, "anon", "acct", now);
    expect(auraTotal(t.db, "acct")).toBe(100 + 10 + 5 + 5);
    expect(t.db.prepare("SELECT device_id, question_id, tries FROM practice_state ORDER BY question_id").all()).toEqual([
      { device_id: "acct", question_id: "q1", tries: 3 },
      { device_id: "acct", question_id: "q2", tries: 1 },
    ]);
  });

  it("mock papers written at the same time in two browsers earn aura once", () => {
    const run = (id: string, deviceId: string, from: number, to: number | null) => {
      sql("INSERT INTO mock_runs (id, device_id, subject, started_at, finished_at) VALUES (?, ?, 'ds', ?, ?)", id, deviceId, from, to);
      if (to !== null && to - from >= MOCK_MIN_MS) addEvent(t.db, { deviceId, type: "mock", subject: "ds", value: 80, at: to });
    };
    const [ten, hour] = [MOCK_MIN_MS, 6 * MOCK_MIN_MS];
    run("a1", "acct", now, now + ten);
    run("b1", "anon", now + 1, now + ten + 1); // side by side with a1
    run("b2", "anon", now + hour, now + hour + ten); // on its own
    run("a2", "acct", now + hour + 5, now + hour + 10); // handed in after a moment: earned nothing, blocks nothing
    run("b3", "anon", now + 2 * hour, null);
    run("a3", "acct", now + 2 * hour + 1, null); // the newest one that is still running
    mergeDevice(t.db, "anon", "acct", now);
    expect(auraTotal(t.db, "acct")).toBe(80 + 80);
    expect(t.db.prepare("SELECT id FROM mock_runs WHERE device_id = 'acct' ORDER BY id").pluck().all()).toEqual(["a1", "a2", "a3", "b1", "b2"]);
  });

  it("a mock paper left running can't be handed in after another one from the same time", () => {
    sql("INSERT INTO mock_runs (id, device_id, subject, started_at, finished_at) VALUES ('done', 'acct', 'ds', 10, 20), ('open', 'anon', 'ds', 15, NULL)");
    mergeDevice(t.db, "anon", "acct", now);
    expect(t.db.prepare("SELECT id FROM mock_runs").pluck().all()).toEqual(["done"]);
  });

  it("joins two subject lists, and the last tap counts", () => {
    sql("INSERT INTO my_subjects VALUES ('anon', 'ds', 0, 20), ('acct', 'ds', 1, 10), ('anon', 'cm', 1, 10), ('acct', 'cm', 0, 20), ('anon', 'os', 1, 5)");
    mergeDevice(t.db, "anon", "acct", now);
    expect(t.db.prepare("SELECT device_id, subject, mine FROM my_subjects ORDER BY subject").all()).toEqual([
      { device_id: "acct", subject: "cm", mine: 0 },
      { device_id: "acct", subject: "ds", mine: 0 },
      { device_id: "acct", subject: "os", mine: 1 },
    ]);
  });

  it("keeps friends, and drops an invite between the two", () => {
    device("friend", null, "anon");
    sql("INSERT INTO invite_credits (inviter_id, invitee_id, counted_at) VALUES ('anon', 'friend', 50), ('acct', 'anon', 60)");
    addEvent(t.db, { deviceId: "anon", type: "invite", value: 25, at: 50 });
    addEvent(t.db, { deviceId: "acct", type: "invite", value: 25, at: 60 });
    mergeDevice(t.db, "anon", "acct", now);
    expect(t.db.prepare("SELECT inviter_id, invitee_id FROM invite_credits").all()).toEqual([{ inviter_id: "acct", invitee_id: "friend" }]);
    expect(count("SELECT invited_by FROM devices WHERE id = 'friend'")).toBe("acct");
    expect(auraTotal(t.db, "acct")).toBe(25);
  });

  it("moves papers, unlocks, mock papers, reports and the open timer", () => {
    sql("INSERT INTO uploads (id, device_id, subject, file_path, mime, purpose, status, created_at) VALUES ('u', 'anon', 'ds', '', 'x', 'personal', 'ready', 1)");
    sql("INSERT INTO unlocks VALUES ('anon', 'cm', 'invite', 1), ('acct', 'cm', 'invite', 1), ('anon', 'os', 'invite', 1)");
    sql("INSERT INTO mock_runs (id, device_id, subject, started_at) VALUES ('m', 'anon', 'ds', 1)");
    sql("INSERT INTO reports (id, device_id, target_type, target_id, reason, created_at) VALUES ('r', 'anon', 'question', 'q', 'x', 1), ('s', 'friendless', 'alias', 'anon', 'x', 1)".replace("'friendless'", "NULL"));
    for (const id of ["anon", "acct"]) sql("INSERT INTO sessions_focus (id, device_id, kind, started_at, last_beat_at) VALUES (?, ?, 'focus', 1, 2)", `f-${id}`, id);
    mergeDevice(t.db, "anon", "acct", now);
    for (const table of ["uploads", "mock_runs"]) expect(count(`SELECT device_id FROM ${table}`), table).toBe("acct");
    expect(t.db.prepare("SELECT subject FROM unlocks WHERE device_id = 'acct' ORDER BY subject").pluck().all()).toEqual(["cm", "os"]);
    expect(t.db.prepare("SELECT device_id, target_id FROM reports ORDER BY id").all()).toEqual([
      { device_id: "acct", target_id: "q" },
      { device_id: null, target_id: "acct" },
    ]);
    expect(count("SELECT COUNT(*) FROM sessions_focus WHERE device_id = 'acct' AND ended_at IS NULL")).toBe(1);
    expect(count("SELECT COUNT(*) FROM sessions_focus WHERE device_id = 'acct'")).toBe(2);
  });

  it("stays in one squad: the account's own, or else the one this browser was in", () => {
    const squad = (id: string, by: string, ...members: string[]) => {
      sql("INSERT INTO squads (id, name, join_code, created_by, created_at) VALUES (?, ?, ?, ?, 1)", id, id, id, by);
      for (const m of members) sql("INSERT INTO squad_members VALUES (?, ?, ?)", id, m, m === by ? 1 : 2);
    };
    device("mate");
    squad("s1", "anon", "anon", "mate");
    squad("s2", "acct", "acct");
    mergeDevice(t.db, "anon", "acct", now);
    expect(t.db.prepare("SELECT squad_id, device_id FROM squad_members ORDER BY squad_id").all()).toEqual([
      { squad_id: "s1", device_id: "mate" },
      { squad_id: "s2", device_id: "acct" },
    ]);
    expect(count("SELECT created_by FROM squads WHERE id = 's1'")).toBe("mate");

    device("anon");
    device("late");
    squad("s3", "anon", "anon");
    mergeDevice(t.db, "anon", "late", now);
    expect(count("SELECT device_id FROM squad_members WHERE squad_id = 's3'")).toBe("late");
    expect(count("SELECT created_by FROM squads WHERE id = 's3'")).toBe("late");
  });

  it("happens when an existing account logs in on an anonymous browser", async () => {
    const email = someone();
    const first = await login(email);
    await call("put", "/me/alias", first.sid, { alias: "main_owl_1", usesRealName: false }).expect(200);
    const browser = await anonymous();
    await call("post", "/practice/rate", browser, { questionId: "ds-2026-endsem-q1a", rating: "kinda" }).expect(200);
    const { sid } = await login(email, browser);
    const me = (await call("get", "/me", sid)).body;
    expect(me.alias).toBe("main_owl_1");
    expect(me.aura.total).toBe(5);
    expect(await deviceId(email)).toBeTruthy();
  });
});

describe("shared rules", () => {
  it("keys ignore case, dots and spelling habits", () => {
    expect(keyOf("  B.Sc.  (Maths & Stats) ")).toBe("b sc maths and stats");
    expect(studyKey("B.Tech")).toBe(studyKey("B.E. / B.Tech"));
    expect(studyKey("cse")).toBe(studyKey("Computer Science & Engineering"));
    expect(studyKey("Civil")).not.toBe(studyKey("Computer Engineering"));
    expect(keyOf("कला")).toBe("कला");
    expect(studyKey("Constructor")).toBe("constructor"); // a word every JavaScript object knows
  });
  it("a term changes in January and July, Indian time", () => {
    const at = (iso: string) => Date.parse(iso);
    expect(semesterIsOld(at("2026-12-21T00:00Z"), at("2026-12-31T18:00Z"))).toBe(false);
    expect(semesterIsOld(at("2026-12-21T00:00Z"), at("2026-12-31T19:00Z"))).toBe(true);
    expect(semesterIsOld(at("2026-02-01T00:00Z"), at("2026-07-01T00:00Z"))).toBe(true);
    expect(semesterIsOld(at("2025-08-01T00:00Z"), at("2026-08-01T00:00Z"))).toBe(true);
  });
  it("a college is found by its initials", () => {
    expect(searchText("The Maharaja Sayajirao University of Baroda", "Vadodara", "Gujarat").split(" ")).toEqual(expect.arrayContaining(["msub", "vadodara", "gujarat"]));
  });
});
