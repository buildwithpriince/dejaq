// Stands in for Supabase and Google in the tests. The tables and functions are the real ones:
// it runs supabase/migrations in a Postgres in memory (PGlite), as the same role our key gets.
// vitest starts it from tests/accounts.test.ts, Playwright as a program (e2e/server.env).

import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

export const KEY = "sb_secret_only-for-tests-000000";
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
  const codeFor = async (email, challenge) => {
    const code = randomUUID();
    codes.set(code, { user: await userOf(email), challenge });
    return code;
  };

  const fake = { pg, rpc, codeFor, down: false, calls: [], url: "", close: () => new Promise((done) => server.close(() => done(pg.close()))) };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://fake");
    const at = `${req.method} ${url.pathname}`;
    const send = (status, body) => res.writeHead(status, { "Content-Type": "application/json" }).end(body === undefined ? "" : JSON.stringify(body));
    try {
      if (at === "GET /") return send(200, { ok: true }); // "are you up?"
      fake.calls.push(at);
      if (fake.down) return send(503, { message: "paused" });
      let raw = "";
      for await (const part of req) raw += part;

      // The browser comes by here without a key, like at the real one.
      if (at === "GET /auth/v1/authorize") {
        const q = url.searchParams;
        if (q.get("provider") !== "google" || q.get("code_challenge_method") !== "s256") return send(400, {});
        const hidden = ["redirect_to", "code_challenge"].map((n) => `<input type="hidden" name="${n}" value="${encodeURI(q.get(n))}">`).join("");
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end(`<form action="/google">${hidden}<label>Email <input name="who"></label><button name="ok" value="1">continue</button><button name="ok" value="0">cancel</button></form>`);
      }
      if (at === "GET /google") {
        const back = new URL(url.searchParams.get("redirect_to"));
        if (url.searchParams.get("ok") === "1") back.searchParams.set("code", await codeFor(url.searchParams.get("who"), url.searchParams.get("code_challenge")));
        else back.searchParams.set("error", "access_denied");
        return res.writeHead(302, { Location: back.toString() }).end();
      }

      if (req.headers.apikey !== KEY) return send(401, {});
      if (at === "POST /auth/v1/token") {
        const { auth_code, code_verifier } = JSON.parse(raw);
        const flow = codes.get(auth_code);
        codes.delete(auth_code);
        if (!flow || createHash("sha256").update(code_verifier).digest("base64url") !== flow.challenge) return send(400, { error_code: "bad_code_verifier" });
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
