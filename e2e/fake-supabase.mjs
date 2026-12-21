// Stands in for Supabase and Google in the tests. The tables and functions are the real ones:
// it runs supabase/migrations in a Postgres in memory (PGlite), as the same role our key gets.
// vitest starts it from tests/accounts.test.ts, Playwright as a program (e2e/server.env).

import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

export const KEY = "sb_secret_only-for-tests-000000";
/** Our key at Google. */
export const CLIENT = { id: "only-for-tests.apps.googleusercontent.com", secret: "secret-only-for-tests" };
/** The variables a server needs to talk to this stand-in. */
export const loginEnv = (url) => ({ SUPABASE_URL: url, SUPABASE_SECRET_KEY: KEY, GOOGLE_CLIENT_ID: CLIENT.id, GOOGLE_CLIENT_SECRET: CLIENT.secret, GOOGLE_URL: url });
const SQL = new URL("../supabase/migrations/", import.meta.url);

// What every Supabase project has before our own SQL runs.
const PROJECT = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create table auth.users (id uuid primary key, email text unique);
  grant usage on schema public to anon, authenticated, service_role;
`;

const row = (code, kind, name, city, state, university_code = null) => ({
  kind, name, city, state, code, university_code,
  name_key: name.toLowerCase(), city_key: city.toLowerCase(),
  search: `${name} ${name.split(" ").filter((w) => w !== "of").map((w) => w[0]).join("")} ${city} ${state}`.toLowerCase(),
});
export const COLLEGES = [
  row("U-1", "university", "Maharaja Sayajirao University of Baroda", "Vadodara", "Gujarat"),
  row("U-2", "university", "Gujarat Technological University", "Ahmedabad", "Gujarat"),
  row("C-1", "college", "Sardar Patel College of Engineering", "Anand", "Gujarat", "U-2"),
  row("C-2", "college", "Government Engineering College", "Surat", "Gujarat", "U-2"),
];

export async function startFakeSupabase(port = 0) {
  const pg = await PGlite.create();
  await pg.exec(PROJECT);
  for (const file of readdirSync(SQL).sort()) await pg.exec(readFileSync(new URL(file, SQL), "utf8"));

  const rpc = (name, args, role = "service_role") =>
    pg.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      const keys = Object.keys(args);
      if (![name, ...keys].every((k) => /^[a-z_]+$/.test(k))) throw new Error("bad name");
      const { rows } = await tx.query(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`, keys.map((k) => args[k]));
      return rows[0].r;
    });
  await rpc("college_import", { p_rows: COLLEGES.filter((c) => c.kind === "university") });
  await rpc("college_import", { p_rows: COLLEGES.filter((c) => c.kind === "college") });

  const codes = new Map(); // one-time login codes
  const userOf = async (email) => {
    const { rows } = await pg.query("insert into auth.users values ($1, $2) on conflict (email) do update set email = excluded.email returning id", [randomUUID(), email]);
    return rows[0].id;
  };
  /** What Google gives back for one person, after our server sent them there with these parameters. */
  const codeFor = async (email, params) => {
    const code = `4/0A${randomUUID()}`; // with a slash, like the real ones
    codes.set(code, { user: await userOf(email), challenge: params.get("code_challenge"), nonce: params.get("nonce"), back: params.get("redirect_uri") });
    return code;
  };
  const notes = new Map(); // Google's signed notes of who somebody is

  const fake = { pg, rpc, codeFor, down: false, calls: [], url: "", close: () => new Promise((done) => server.close(() => done(pg.close()))) };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://fake");
    const at = `${req.method} ${url.pathname}`;
    const send = (status, body) => res.writeHead(status, { "Content-Type": "application/json" }).end(body === undefined ? "" : JSON.stringify(body));
    try {
      if (at === "GET /") return send(200, { ok: true }); // "are you up?"
      fake.calls.push(at);
      if (fake.down && /^\/(auth|rest)\//.test(url.pathname)) return send(503, { message: "paused" });
      let raw = "";
      for await (const part of req) raw += part;

      // Google: the page the browser goes to, the button on it, and the code our server trades in.
      if (at === "GET /o/oauth2/v2/auth") {
        const q = url.searchParams;
        const right = { client_id: CLIENT.id, response_type: "code", scope: "openid email profile", code_challenge_method: "S256" };
        if (Object.entries(right).some(([k, v]) => q.get(k) !== v)) return send(400, {});
        const hidden = ["redirect_uri", "state", "nonce", "code_challenge"].map((n) => `<input type="hidden" name="${n}" value="${encodeURI(q.get(n))}">`).join("");
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end(`<form action="/google">${hidden}<label>Email <input name="who"></label><button name="ok" value="1">continue</button><button name="ok" value="0">cancel</button></form>`);
      }
      if (at === "GET /google") {
        const back = new URL(url.searchParams.get("redirect_uri"));
        back.searchParams.set("state", url.searchParams.get("state"));
        if (url.searchParams.get("ok") === "1") back.searchParams.set("code", await codeFor(url.searchParams.get("who"), url.searchParams));
        else back.searchParams.set("error", "access_denied");
        return res.writeHead(302, { Location: back.toString() }).end();
      }
      if (at === "POST /token") {
        const q = new URLSearchParams(raw);
        const flow = codes.get(q.get("code"));
        codes.delete(q.get("code"));
        const good =
          flow && q.get("grant_type") === "authorization_code" && q.get("client_id") === CLIENT.id && q.get("client_secret") === CLIENT.secret &&
          q.get("redirect_uri") === flow.back && createHash("sha256").update(q.get("code_verifier")).digest("base64url") === flow.challenge;
        if (!good) return send(400, { error: "invalid_grant" });
        const note = randomUUID();
        notes.set(note, flow);
        return send(200, { id_token: note, access_token: `google-${note}`, scope: "openid", token_type: "Bearer", expires_in: 3599 });
      }

      if (req.headers.apikey !== KEY) return send(401, {});
      if (at === "POST /auth/v1/token") {
        // The same checks as github.com/supabase/auth, internal/api/token_oidc.go.
        const { provider, id_token, access_token, nonce } = JSON.parse(raw);
        const flow = notes.get(id_token);
        const good =
          url.searchParams.get("grant_type") === "id_token" && provider === "google" && flow && access_token === `google-${id_token}` &&
          createHash("sha256").update(nonce).digest("hex") === flow.nonce;
        if (!good) return send(400, { error: "invalid nonce" });
        return send(200, { access_token: "user-token", refresh_token: "r", user: { id: flow.user, email: "kept@there" } });
      }
      if (at === "POST /auth/v1/logout") return send(req.headers.authorization === "Bearer user-token" ? 204 : 401);
      const user = /^DELETE \/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/.exec(at)?.[1];
      if (user) return send((await pg.query("delete from auth.users where id = $1", [user])).affectedRows ? 200 : 404, {});
      const fn = /^POST \/rest\/v1\/rpc\/([a-z_]+)$/.exec(at)?.[1];
      return fn ? send(200, await rpc(fn, JSON.parse(raw))) : send(404, {});
    } catch (err) {
      fake.lastError = err;
      return send(500, { message: String(err) });
    }
  });
  await new Promise((done) => server.listen(port, "127.0.0.1", done));
  fake.url = `http://127.0.0.1:${server.address().port}`;
  return fake;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await startFakeSupabase(3102);
