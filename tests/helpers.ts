import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/app.js";
import type { Ai } from "../server/lib/ai.js";
import { openDb, type DB } from "../server/lib/db/index.js";
import { migrate } from "../server/lib/db/migrate.js";
import { loadEnv } from "../server/lib/env.js";
import { loadSubjects, type SubjectStore } from "../server/lib/subjects.js";
import type { SubjectFile } from "../shared/subject.js";
import { fixture } from "./fixtures/subject.js";

/** A fresh app on a throwaway DATA_DIR. Call cleanup() in afterEach/afterAll. */
export function makeTestApp(opts: { subjects?: SubjectStore; ai?: Ai | null; env?: Record<string, string>; dataDir?: string } = {}) {
  const dataDir = opts.dataDir ?? mkdtempSync(join(tmpdir(), "dejaq-test-"));
  const env = loadEnv({ NODE_ENV: "test", DATA_DIR: dataDir, ...opts.env });
  const db: DB = openDb(env.DATA_DIR);
  migrate(db);
  const app = createApp({ db, env, spaDir: join(dataDir, "no-spa"), ai: opts.ai ?? null, ...(opts.subjects ? { subjects: opts.subjects } : {}) });
  return {
    app,
    db,
    env,
    cleanup() {
      db.close();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

/** The real DS data plus a small "Combinatorial Methods", so a locked subject has papers. */
export function subjectsWithCm(): SubjectStore {
  const dir = mkdtempSync(join(tmpdir(), "dejaq-subjects-"));
  try {
    cpSync(new URL("../data/subjects/ds.json", import.meta.url), join(dir, "ds.json"));
    const cm = JSON.parse(JSON.stringify(fixture()).replaceAll('"xx-', '"cm-')) as SubjectFile;
    writeFileSync(join(dir, "cm.json"), JSON.stringify({ ...cm, code: "cm", name: "Combinatorial Methods" }));
    return loadSubjects(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
