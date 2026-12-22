import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeTestApp } from "./helpers.js";

// scripts/backup.mjs against a real server on a random port.
const TOKEN = "backup-test-admin-token-long-enough";
const A = "a".repeat(32);
const B = "b".repeat(32);

let t: ReturnType<typeof makeTestApp>;
let server: Server;
let url = "";
let dir = "";

function run(args: string[] = [], token = TOKEN): Promise<{ code: number; out: string }> {
  return new Promise((done) => {
    execFile(
      process.execPath,
      ["scripts/backup.mjs", ...args],
      { env: { ...process.env, ADMIN_TOKEN: token, BACKUP_URL: url, BACKUP_DIR: dir } },
      (err, stdout, stderr) => done({ code: err ? ((err as { code?: number }).code ?? 1) : 0, out: stdout + stderr }),
    );
  });
}
const runs = () => readdirSync(dir).filter((d) => /^\d{4}-\d{2}-\d{2}-\d{6}$/.test(d)).sort();
const second = () => new Promise((r) => setTimeout(r, 1100)); // one backup folder per second

beforeAll(async () => {
  t = makeTestApp({ env: { ADMIN_TOKEN: TOKEN } });
  writeFileSync(join(t.env.DATA_DIR, "uploads", A), "page pictures of paper a");
  writeFileSync(join(t.env.DATA_DIR, "uploads", B), "paper b");
  writeFileSync(join(t.env.DATA_DIR, "uploads", "not-ours.txt"), "never listed");
  await new Promise<void>((ready) => {
    server = t.app.listen(0, "127.0.0.1", () => ready());
  });
  const address = server.address();
  url = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  dir = mkdtempSync(join(tmpdir(), "dejaq-backups-"));
});
afterAll(() => {
  server.close();
  t.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

describe("npm run backup", () => {
  it("keeps a checked copy of the database and every uploaded file", async () => {
    const { code, out } = await run();
    expect(code, out).toBe(0);
    expect(out).toMatch(/integrity ok/);
    expect(out).toMatch(/files: 2 on the server, 2 new/);
    const [first] = runs();
    expect(readFileSync(join(dir, first!, "dejaq.db")).subarray(0, 15).toString()).toBe("SQLite format 3");
    expect(JSON.parse(readFileSync(join(dir, first!, "files.json"), "utf8"))).toEqual([A, B]);
    expect(readFileSync(join(dir, "files", A), "utf8")).toBe("page pictures of paper a");
    expect(readdirSync(join(dir, "files")).sort()).toEqual([A, B]);
  });

  it("fetches only new files, and a deleted file leaves once no kept backup has it", async () => {
    await second();
    rmSync(join(t.env.DATA_DIR, "uploads", B));
    const { code, out } = await run(["--keep", "1"]);
    expect(code, out).toBe(0);
    expect(out).toMatch(/files: 1 on the server, 0 new/);
    expect(runs()).toHaveLength(1);
    expect(readdirSync(join(dir, "files"))).toEqual([A]);
  });

  it("keeps nothing from a run the server refuses", async () => {
    await second();
    const before = runs();
    const { code, out } = await run([], "wrong-token-wrong-token");
    expect(code).toBe(1);
    expect(out).toMatch(/refused ADMIN_TOKEN/);
    expect(runs()).toEqual(before);
    expect(readdirSync(dir).filter((d) => d.endsWith(".part"))).toEqual([]);
    expect((await run([], "")).out).toMatch(/set ADMIN_TOKEN/);
  });

  it("builds a data folder the app can run on", async () => {
    const to = join(dir, "restored");
    const { code, out } = await run(["--restore-to", to], "");
    expect(code, out).toBe(0);
    expect(readdirSync(join(to, "uploads"))).toEqual([A]);
    expect(existsSync(join(to, "dejaq.db"))).toBe(true);
    const back = makeTestApp({ dataDir: to });
    expect(back.db.prepare("SELECT COUNT(*) FROM devices").pluck().get()).toBe(0);
    back.db.close();
    expect((await run(["--restore-to", to], "")).out).toMatch(/not empty/);
  });
});
