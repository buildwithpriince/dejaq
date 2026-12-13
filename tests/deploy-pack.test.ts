// scripts/deploy.mjs: what goes into the Embarko tarball, and that the tarball is well-formed.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script without type declarations
import { checkFileList, collectFiles, listTarGz, packTarGz } from "../scripts/deploy.mjs";

let root: string;

function put(path: string, content = "x") {
  const abs = join(root, path);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content);
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "dejaq-pack-"));
  // kept
  put("package.json", "{}");
  put("package-lock.json", "{}");
  put("server/index.ts");
  put("src/pages/Home.tsx");
  put("public/favicon.svg");
  put(".gitignore");
  put("a/" + "deep/".repeat(25) + "file.ts"); // > 100 chars: needs the ustar prefix field
  // excluded
  put(".env");
  put(".env.local");
  put(".env.example");
  put("node_modules/x/index.js");
  put("server/node_modules/y.js");
  put(".git/HEAD");
  put(".data/dejaq.db");
  put("dist/index.html");
  put("server-dist/server/index.js");
  put("raw-papers/ds-2024.pdf");
  put("test-results/.last-run.json");
  put("playwright-report/index.html");
  put("seed.db");
  put("seed.db-wal");
  put("docs.zip");
  put(".embarko-base");
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("deploy tarball", () => {
  it("packs source and the lockfile, nothing excluded", () => {
    const files: string[] = collectFiles(root);
    expect(files).toContain("package.json");
    expect(files).toContain("package-lock.json");
    expect(files).toContain("server/index.ts");
    expect(files).toContain(".gitignore");
    for (const f of files) {
      expect(f).not.toMatch(/(^|\/)(node_modules|\.git|\.data|dist|server-dist|raw-papers|test-results|playwright-report)\//);
      expect(f).not.toMatch(/(^|\/)\.env/);
      expect(f).not.toMatch(/\.(db|db-wal|zip)$/);
      expect(f).not.toBe(".embarko-base");
    }
    expect(checkFileList(files)).toEqual([]);
  });

  it("refuses a list without the lockfile or with a secret", () => {
    expect(checkFileList(["package.json"])).toContain("package-lock.json is missing");
    expect(checkFileList(["package.json", "package-lock.json", "config/.env.prod"]).length).toBe(1);
    expect(checkFileList(["package.json", "package-lock.json", "certs/server.key"]).length).toBe(1);
  });

  it("writes a tarball that reads back identically, long paths included", () => {
    const files: string[] = collectFiles(root);
    const gz: Buffer = packTarGz(root, files);
    const entries: { path: string; size: number }[] = listTarGz(gz);
    expect(entries.map((e) => e.path)).toEqual(files);
  });

  it("is readable by the system tar", () => {
    const files: string[] = collectFiles(root);
    const name = `dejaq-pack-${Date.now()}.tar.gz`;
    const out = join(root, "..", name);
    writeFileSync(out, packTarGz(root, files));
    let listed: string[];
    try {
      // Relative name + cwd: GNU tar on Windows reads "C:\..." as a remote host.
      listed = execFileSync("tar", ["-tzf", name], { cwd: dirname(out), encoding: "utf8" })
        .trim()
        .split(/\r?\n/);
    } finally {
      rmSync(out, { force: true });
    }
    expect(listed.sort()).toEqual([...files].sort());
  });
});
