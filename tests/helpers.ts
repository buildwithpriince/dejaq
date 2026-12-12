import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/app.js";
import { openDb, type DB } from "../server/lib/db/index.js";
import { migrate } from "../server/lib/db/migrate.js";
import { loadEnv } from "../server/lib/env.js";

/** A fresh app on a throwaway DATA_DIR. Call cleanup() in afterEach/afterAll. */
export function makeTestApp() {
  const dataDir = mkdtempSync(join(tmpdir(), "dejaq-test-"));
  const env = loadEnv({ NODE_ENV: "test", DATA_DIR: dataDir });
  const db: DB = openDb(env.DATA_DIR);
  migrate(db);
  const app = createApp({ db, env, spaDir: join(dataDir, "no-spa") });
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
