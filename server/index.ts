import { existsSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "./app.js";
import { openDb } from "./lib/db/index.js";
import { migrate } from "./lib/db/migrate.js";
import { loadEnv } from "./lib/env.js";
import { ROOT_DIR } from "./lib/paths.js";

// Local convenience: read .env if present. On Embarko, env vars come from the
// App setup tab and no .env file exists.
const dotenv = join(ROOT_DIR, ".env");
if (process.env.NODE_ENV !== "production" && existsSync(dotenv)) {
  process.loadEnvFile(dotenv);
}

const env = loadEnv();
const db = openDb(env.DATA_DIR);
const applied = migrate(db);
console.log(
  applied.length ? `[db] applied migrations: ${applied.join(", ")}` : "[db] schema up to date",
);

const app = createApp({ db, env });
const server = app.listen(env.PORT, "0.0.0.0", () => {
  console.log(`[server] déjà q listening on 0.0.0.0:${env.PORT} (${env.NODE_ENV})`);
});

function shutdown(signal: string) {
  console.log(`[server] ${signal} received, closing`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  // Don't hang forever on keep-alive connections.
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
