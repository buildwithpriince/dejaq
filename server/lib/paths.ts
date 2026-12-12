import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The project root is the nearest folder above this file with a package.json.
// Works from source (server/lib) and from the build (server-dist/server/lib),
// so SQL migrations and dist/ don't have to be copied next to compiled code.
function findRoot(start: string): string {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, "package.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) throw new Error("package.json not found above " + start);
    dir = parent;
  }
}

export const ROOT_DIR = findRoot(dirname(fileURLToPath(import.meta.url)));
export const MIGRATIONS_DIR = join(ROOT_DIR, "server", "migrations");
export const SPA_DIR = join(ROOT_DIR, "dist");
