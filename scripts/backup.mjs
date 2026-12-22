#!/usr/bin/env node
// Backs up the live déjà q to this computer: the database and the uploaded files (page pictures).
// Embarko keeps no backups, so this is the only copy if its disk is lost.
//
//   npm run backup                       one backup, keeps the last 14
//   npm run backup -- --keep 30          keep more
//   npm run backup -- --restore-to DIR   build a data folder from the newest backup, to run the app on
//
// The admin token comes only from the ADMIN_TOKEN environment variable (set it in the shell, never in
// a file). Backups go to BACKUP_DIR, by default a "dejaq-backups" folder next to the project, so they
// are never committed or deployed. Each backup is a folder with dejaq.db and files.json (the uploaded
// files it had); the files themselves are kept once in files/, and one no backup lists anymore is
// deleted: what a student deleted is gone from here once the backups from before are replaced.
// Node built-ins plus better-sqlite3 (already a dependency), to check that each copy opens.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const NAME = /^[a-f0-9]{32}$/;
const STAMP = /^\d{4}-\d{2}-\d{2}-\d{6}$/;

const args = process.argv.slice(2);
const option = (flag) => {
  const i = args.indexOf(flag);
  return i === -1 ? undefined : args[i + 1];
};
const BASE = (option("--url") ?? process.env.BACKUP_URL ?? "https://dejaq.embarko.app").replace(/\/+$/, "");
const DIR = resolve(process.env.BACKUP_DIR ?? join(ROOT, "..", "dejaq-backups"));
const KEEP = Number(option("--keep") ?? 14);
const POOL = join(DIR, "files");

function fail(message) {
  console.error(`backup: ${message}`);
  process.exit(1);
}

/** "2026-12-22-153005" in India time: the backup's folder name. */
function stamp(now = Date.now()) {
  const ist = new Date(now + 5.5 * 60 * 60 * 1000).toISOString(); // a name, not a calendar date for the app
  return `${ist.slice(0, 10)}-${ist.slice(11, 13)}${ist.slice(14, 16)}${ist.slice(17, 19)}`;
}

const backups = () => (existsSync(DIR) ? readdirSync(DIR).filter((d) => STAMP.test(d)).sort() : []);

/** The database at `file` opens and SQLite finds nothing wrong in it. Returns its table count. */
function check(file) {
  const head = readFileSync(file, { encoding: null }).subarray(0, 16).toString("latin1");
  if (head !== "SQLite format 3\0") throw new Error("not a SQLite database");
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const ok = db.pragma("integrity_check", { simple: true });
    if (ok !== "ok") throw new Error(`integrity check: ${ok}`);
    return db.prepare("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table'").pluck().get();
  } finally {
    db.close();
  }
}

async function get(path, { timeoutMs = 120_000 } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "x-admin-token": process.env.ADMIN_TOKEN ?? "" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status === 401) throw new Error("the server refused ADMIN_TOKEN");
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res;
}

/** Writes the response to `file` through a .part file, so a broken download never looks finished. */
async function save(res, file) {
  const part = `${file}.part`;
  writeFileSync(part, Buffer.from(await res.arrayBuffer()));
  renameSync(part, file);
}

async function backup() {
  if (!process.env.ADMIN_TOKEN) fail("set ADMIN_TOKEN in this shell first (the same one as on Embarko)");
  if (!Number.isInteger(KEEP) || KEEP < 1) fail("--keep needs a whole number of 1 or more");
  mkdirSync(POOL, { recursive: true });

  // The app sleeps when idle: the first request can take a minute.
  process.stdout.write(`waking ${BASE} … `);
  const health = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(120_000) }).catch(() => null);
  console.log(health?.ok ? "up" : "no answer, trying anyway");

  const name = stamp();
  const at = join(DIR, name);
  if (existsSync(at)) fail(`${name} exists already: try again in a second`);
  const work = join(DIR, `.${name}.part`);
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });

  try {
    await save(await get("/api/admin/backup"), join(work, "dejaq.db"));
    const tables = check(join(work, "dejaq.db"));
    const size = statSync(join(work, "dejaq.db")).size;
    console.log(`database: ${(size / 1024).toFixed(0)} KB, ${tables} tables, integrity ok`);

    const { files } = await (await get("/api/admin/backup/files")).json();
    if (!Array.isArray(files) || files.some((f) => !NAME.test(f?.name) || !Number.isInteger(f?.size))) throw new Error("odd file list");
    let fetched = 0;
    for (const f of files) {
      const file = join(POOL, f.name);
      if (existsSync(file) && statSync(file).size === f.size) continue; // a stored file never changes
      await save(await get(`/api/admin/backup/files/${f.name}`), file);
      if (statSync(file).size !== f.size) throw new Error(`${f.name}: size differs`);
      fetched += 1;
    }
    writeFileSync(join(work, "files.json"), `${JSON.stringify(files.map((f) => f.name))}\n`);
    console.log(`files: ${files.length} on the server, ${fetched} new`);
    renameSync(work, at);
  } catch (err) {
    rmSync(work, { recursive: true, force: true });
    fail(`${err instanceof Error ? err.message : err} (nothing was kept from this run)`);
  }

  // Keep the newest KEEP, then drop files no kept backup lists.
  const all = backups();
  for (const old of all.slice(0, Math.max(0, all.length - KEEP))) rmSync(join(DIR, old), { recursive: true, force: true });
  const listed = new Set(backups().flatMap((b) => JSON.parse(readFileSync(join(DIR, b, "files.json"), "utf8"))));
  let dropped = 0;
  for (const f of readdirSync(POOL)) {
    if (!listed.has(f)) {
      rmSync(join(POOL, f), { force: true });
      dropped += 1;
    }
  }
  console.log(`kept: ${backups().length} backups in ${DIR}${dropped ? `, ${dropped} files no backup needs deleted` : ""}`);
  console.log(`done: ${name}`);
}

/** A data folder (dejaq.db + uploads/) from the newest backup: DATA_DIR=<it> npm start runs on it. */
function restoreTo(target) {
  const newest = backups().at(-1);
  if (!newest) fail(`no backups in ${DIR}`);
  const to = resolve(target);
  if (existsSync(to) && readdirSync(to).length > 0) fail(`${to} is not empty: pick a new folder`);
  if (to.startsWith(ROOT)) console.warn("backup: note, this folder is inside the project: keep it git-ignored (.data/ is)");
  mkdirSync(join(to, "uploads"), { recursive: true });
  copyFileSync(join(DIR, newest, "dejaq.db"), join(to, "dejaq.db"));
  const names = JSON.parse(readFileSync(join(DIR, newest, "files.json"), "utf8"));
  for (const n of names) if (NAME.test(n)) copyFileSync(join(POOL, n), join(to, "uploads", n));
  console.log(`restored ${newest} to ${to}: dejaq.db and ${names.length} files`);
  console.log("the network salt is not in backups (on purpose): a new one is made, so today's per-network limits start fresh");
}

const target = option("--restore-to");
if (target) restoreTo(target);
else await backup();
