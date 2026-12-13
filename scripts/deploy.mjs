#!/usr/bin/env node
// Deploys déjà q to Embarko as a .tar.gz, straight from disk.
//
//   npm run deploy -- --dry-run          pack, list the contents, upload nothing
//   npm run deploy -- --note "why"       pack, upload, wait until live or failed
//
// Why a script: deploys through the Embarko connector mean retyping every file
// into a tool call, which drops package-lock.json (too big to retype safely).
// This sends the real files, lockfile included.
//
// The Embarko key is read ONLY from the DEPLOY_TOKEN environment variable. It is
// never printed, logged or written to disk; any server reply that echoes it is
// redacted before printing.
//
// Docs: https://embarko.ai/docs/deploy.md (Over HTTP) and https://embarko.ai/openapi.json
// Node built-ins only (no tar or form-data packages), so it runs before npm install.

import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";

const API = "https://ship.embarko.ai";
const APP_NAME = "dejaq";
// app.id from the first deploy: keeps reaching this app even after a rename.
const APP_ID = "cmxktheuz0aaarmzuwsu9ju01";
const AGENT_NAME = "dejaq-deploy-script";
const APP_TYPE = "Education";
const APP_SUMMARY =
  "déjà q turns MSU Baroda previous-year question papers into pattern radars, mock papers and practice for students.";
const BASE_FILE = ".embarko-base"; // live deploymentId our code is built on (local, git-ignored)

const POLL_MS = 10_000;
const POLL_TIMEOUT_MS = 15 * 60_000;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // Embarko's limit for one upload

// ---------------------------------------------------------------------------
// What goes in the tarball
// ---------------------------------------------------------------------------

/** Folders never packed, at any depth. */
export const EXCLUDED_DIRS = new Set([
  "node_modules",
  ".git",
  ".data",
  "dist",
  "server-dist",
  "raw-papers",
  "test-results", // Playwright output
  "playwright-report",
]);

/** Files never packed, at any depth. */
export function isExcludedFile(name) {
  return (
    name.startsWith(".env") || // .env, .env.local, .env.example ... secrets live in Embarko env vars
    /\.db$/.test(name) ||
    /\.db-(wal|shm|journal)$/.test(name) || // SQLite side files of a *.db
    /\.zip$/.test(name) ||
    name === BASE_FILE
  );
}

/**
 * Walks `root` and returns the files to pack as sorted POSIX paths relative to root.
 * Symlinks are skipped (never follow a link out of the project).
 */
export function collectFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!EXCLUDED_DIRS.has(entry.name)) walk(abs);
      } else if (entry.isFile() && !isExcludedFile(entry.name)) {
        out.push(relative(root, abs).split(sep).join("/"));
      }
    }
  };
  walk(root);
  return out.sort();
}

/** Hard stops before anything leaves the machine. Returns a list of problems. */
export function checkFileList(files) {
  const problems = [];
  if (!files.includes("package.json")) problems.push("package.json is missing from the top level");
  if (!files.includes("package-lock.json")) problems.push("package-lock.json is missing");
  for (const f of files) {
    const base = f.split("/").pop();
    if (isExcludedFile(base)) problems.push(`excluded file slipped in: ${f}`);
    if (f.split("/").some((part) => EXCLUDED_DIRS.has(part))) problems.push(`excluded folder slipped in: ${f}`);
    if (/\.(pem|key|p12|pfx)$/i.test(base) || /^id_(rsa|ed25519|ecdsa)/.test(base)) {
      problems.push(`looks like a private key: ${f}`);
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------
// Minimal ustar writer / reader (regular files only)
// ---------------------------------------------------------------------------

function splitUstarPath(path) {
  const bytes = Buffer.byteLength(path);
  if (bytes <= 100) return { name: path, prefix: "" };
  // Split at a "/" so name <= 100 bytes and prefix <= 155 bytes.
  for (let i = path.indexOf("/"); i !== -1; i = path.indexOf("/", i + 1)) {
    const prefix = path.slice(0, i);
    const name = path.slice(i + 1);
    if (Buffer.byteLength(prefix) <= 155 && Buffer.byteLength(name) <= 100) return { name, prefix };
  }
  throw new Error(`path too long for a tar header: ${path}`);
}

function writeOctal(buf, offset, length, value) {
  buf.write(value.toString(8).padStart(length - 1, "0") + "\0", offset, length, "ascii");
}

function tarHeader(path, size, mtimeSec) {
  const h = Buffer.alloc(512, 0);
  const { name, prefix } = splitUstarPath(path);
  h.write(name, 0, 100, "utf8");
  writeOctal(h, 100, 8, 0o644); // mode
  writeOctal(h, 108, 8, 0); // uid
  writeOctal(h, 116, 8, 0); // gid
  writeOctal(h, 124, 12, size);
  writeOctal(h, 136, 12, mtimeSec);
  h.fill(0x20, 148, 156); // checksum field counts as spaces while summing
  h.write("0", 156, 1, "ascii"); // typeflag: regular file
  h.write("ustar\0", 257, 6, "ascii");
  h.write("00", 263, 2, "ascii");
  h.write(prefix, 345, 155, "utf8");
  let sum = 0;
  for (const byte of h) sum += byte;
  h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8, "ascii");
  return h;
}

/** Packs `files` (relative to root) into a gzipped tarball. */
export function packTarGz(root, files) {
  const parts = [];
  for (const path of files) {
    const abs = join(root, ...path.split("/"));
    const data = readFileSync(abs);
    const mtime = Math.floor(lstatSync(abs).mtimeMs / 1000);
    parts.push(tarHeader(path, data.length, mtime), data);
    const pad = (512 - (data.length % 512)) % 512;
    if (pad) parts.push(Buffer.alloc(pad, 0));
  }
  parts.push(Buffer.alloc(1024, 0)); // end-of-archive marker
  return gzipSync(Buffer.concat(parts), { level: 9 });
}

/** Reads a tarball made by packTarGz back into [{ path, size }] (self-check). */
export function listTarGz(gz) {
  const tar = gunzipSync(gz);
  const entries = [];
  let off = 0;
  while (off + 512 <= tar.length) {
    const h = tar.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    const str = (s, e) => h.subarray(s, e).toString("utf8").replace(/\0.*$/s, "");
    const name = str(0, 100);
    const prefix = str(345, 500);
    const size = parseInt(str(124, 136).trim() || "0", 8);
    entries.push({ path: prefix ? `${prefix}/${name}` : name, size });
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return entries;
}

// ---------------------------------------------------------------------------
// Upload and polling
// ---------------------------------------------------------------------------

function git(root, args) {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

function makeRedactor(secret) {
  return (text) => (secret ? String(text).split(secret).join("[redacted]") : String(text));
}

async function readJson(res) {
  const text = await res.text();
  try {
    return { json: JSON.parse(text), text };
  } catch {
    return { json: null, text };
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function upload({ root, gz, key, note, version }) {
  const redact = makeRedactor(key);
  const headers = {
    Authorization: `Bearer ${key}`,
    "X-App-Name": APP_NAME,
    "X-App-Id": APP_ID,
    "X-Agent-Name": AGENT_NAME,
    "X-App-Version": version,
    "X-App-Type": APP_TYPE,
    "X-App-Summary": APP_SUMMARY,
    "X-Deploy-Note": note,
  };
  const basePath = join(root, BASE_FILE);
  if (existsSync(basePath)) {
    const base = readFileSync(basePath, "utf8").trim();
    if (base) headers["X-Base-Deployment"] = base;
  }

  const form = new FormData();
  form.append("source", new Blob([gz], { type: "application/gzip" }), `${APP_NAME}.tar.gz`);

  console.log(`uploading ${(gz.length / 1024).toFixed(1)} KB to ${APP_NAME} ...`);
  let res;
  try {
    res = await fetch(`${API}/apps`, { method: "POST", headers, body: form });
  } catch (err) {
    throw new Error(`upload failed: ${redact(err?.message ?? err)}`);
  }
  const { json, text } = await readJson(res);
  if (!res.ok) {
    const lines = [`upload refused: HTTP ${res.status}`];
    if (json?.code) lines.push(`code: ${json.code}`);
    if (json?.error) lines.push(`error: ${redact(json.error)}`);
    if (json?.next) lines.push(`next: ${redact(json.next)}`);
    if (!json) lines.push(redact(text.slice(0, 500)));
    if (res.status === 401) lines.push("Check that DEPLOY_TOKEN is a valid Embarko key with access to this app.");
    throw new Error(lines.join("\n  "));
  }
  for (const w of json?.warnings ?? []) console.warn(`warning: ${w.code}: ${redact(w.detail ?? "")}`);
  for (const n of json?.notices ?? []) console.warn(`notice: ${n.code}: ${redact(n.detail ?? "")}`);
  return json;
}

async function authedGet(path, key) {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${key}` } });
  const { json } = await readJson(res);
  return { ok: res.ok, status: res.status, json };
}

async function waitUntilDone({ reply, key }) {
  const redact = makeRedactor(key);
  const deploymentId = reply?.app?.deploymentId;
  const started = Date.now();

  if (reply?.status !== "live" && deploymentId) {
    // Follow this exact deploy, so an older live version can't be mistaken for it.
    for (;;) {
      if (Date.now() - started > POLL_TIMEOUT_MS) {
        throw new Error(
          `still not finished after 15 minutes (deployment ${deploymentId}). ` +
            `Check the logs: ${API}/apps/${APP_NAME}/logs?stream=stderr`,
        );
      }
      await sleep(POLL_MS);
      const { ok, status, json } = await authedGet(
        `/api/apps/${APP_NAME}/deployments/${deploymentId}`,
        key,
      );
      if (!ok) {
        console.log(`  status check HTTP ${status}, retrying`);
        continue;
      }
      const secs = Math.round((Date.now() - started) / 1000);
      console.log(`  ${secs}s: ${json?.status ?? "unknown"}`);
      if (json?.terminal || json?.status === "success" || json?.status === "failed") {
        if (json.status !== "success") {
          throw new Error(
            `deploy failed: ${redact(json.errorDetail ?? "no detail")}\n` +
              `  logs: ${API}/apps/${APP_NAME}/logs?stream=stderr`,
          );
        }
        break;
      }
    }
  }

  // Confirm the app itself reports live and get its link.
  for (let i = 0; i < 30; i++) {
    const { json } = await authedGet(`/apps/${APP_NAME}/status`, key);
    const s = json?.status;
    if (s === "live") return { url: json?.links?.app ?? `https://${APP_NAME}.embarko.app`, deploymentId };
    if (s === "failed" || s === "crashed" || s === "not_deployed") {
      throw new Error(`app status is ${s}: ${redact(json?.error ?? json?.next ?? "")}`);
    }
    await sleep(POLL_MS);
  }
  throw new Error("deploy finished but the app did not report live within 5 minutes");
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = { dryRun: false, allowDirty: false, note: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--allow-dirty") args.allowDirty = true;
    else if (a === "--note") args.note = argv[++i] ?? "";
    else if (a.startsWith("--note=")) args.note = a.slice("--note=".length);
    else if (a === "--help" || a === "-h") args.help = true;
    else throw new Error(`unknown option: ${a} (try --help)`);
  }
  return args;
}

const HELP = `usage: npm run deploy -- [--dry-run] [--note "why"] [--allow-dirty]

  --dry-run      build the tarball and list its contents; upload nothing (no key needed)
  --note TEXT    one sentence on what this deploy changes (shown in Embarko's history)
  --allow-dirty  deploy even with uncommitted changes (default: refuse)

The Embarko key is read from the DEPLOY_TOKEN environment variable only.`;

async function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
    return;
  }

  // Check the key before doing any work, so a real deploy fails fast and clearly.
  const key = (process.env.DEPLOY_TOKEN ?? "").trim();
  if (!args.dryRun && !key) {
    throw new Error(
      "DEPLOY_TOKEN is not set.\n" +
        "  Create an Embarko key at https://embarko.ai/app/settings/developer, then in PowerShell:\n" +
        "    $env:DEPLOY_TOKEN = '<your key>'; npm run deploy\n" +
        "  (Set it in your shell only. Never put it in a file in this repo.)",
    );
  }

  const dirty = git(root, ["status", "--porcelain"]);
  if (!args.dryRun && dirty && !args.allowDirty) {
    throw new Error(
      "uncommitted changes: commit first so the live app matches a commit (or pass --allow-dirty).",
    );
  }
  const sha = git(root, ["rev-parse", "--short", "HEAD"]) || "unknown";
  const version = dirty ? `${sha}-dirty` : sha;

  const files = collectFiles(root);
  const problems = checkFileList(files);
  if (problems.length) throw new Error(`refusing to pack:\n  ${problems.join("\n  ")}`);

  const gz = packTarGz(root, files);
  const entries = listTarGz(gz);
  if (entries.length !== files.length || entries.some((e, i) => e.path !== files[i])) {
    throw new Error("tarball self-check failed: entries do not match the file list");
  }
  if (gz.length > MAX_UPLOAD_BYTES) {
    throw new Error(`tarball is ${(gz.length / 1048576).toFixed(1)} MB; Embarko takes at most 25 MB`);
  }

  const rawBytes = entries.reduce((n, e) => n + e.size, 0);

  if (args.dryRun) {
    const out = join(tmpdir(), `${APP_NAME}-dry-run.tar.gz`);
    writeFileSync(out, gz);
    console.log(`dry run: nothing uploaded. version ${version}\n`);
    for (const e of entries) console.log(`${String(e.size).padStart(9)}  ${e.path}`);
    console.log(
      `\n${entries.length} files, ${(rawBytes / 1024).toFixed(1)} KB raw, ` +
        `${(gz.length / 1024).toFixed(1)} KB gzipped`,
    );
    console.log("checks: package.json and package-lock.json present; no .env*, *.db, *.zip, keys or excluded folders");
    console.log(`tarball written to ${out}`);
    return;
  }

  const note = args.note || `Deploy ${version}`;
  const reply = await upload({ root, gz, key, note, version });
  console.log(`accepted: ${reply?.status ?? "?"} (deployment ${reply?.app?.deploymentId ?? "?"})`);
  const { url, deploymentId } = await waitUntilDone({ reply, key });
  if (deploymentId) writeFileSync(join(root, BASE_FILE), deploymentId + "\n");
  console.log(`\nlive: ${url}`);
}

const isMain =
  process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);
if (isMain) {
  main().catch((err) => {
    // err.message never contains the key: every server text goes through redact().
    console.error(`\ndeploy: ${err?.message ?? err}`);
    process.exit(1);
  });
}
