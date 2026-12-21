import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

// Writes dist/sw.js after the build: sw.template.js plus the list of files to keep
// offline and a version made from their contents. A new build means a new version,
// and the new worker drops the old copies.

const TEMPLATE = fileURLToPath(new URL("./sw.template.js", import.meta.url));

/**
 * What an offline visit needs besides index.html and the subject data: the bundles, the
 * two fonts' latin files, textures and figures. Older .woff copies and other alphabets
 * are left out (the worker keeps them if a page ever asks for one), and so are the link preview picture (only other apps fetch it) and the PDF reader:
 * it is big, and sending a paper needs a connection anyway.
 */
export function offlineFiles(files: string[]): string[] {
  return files
    .filter((f) => f !== "/index.html" && f !== "/sw.js" && f !== "/og.png" && !/^\/assets\/pdf[.-]/.test(f))
    .filter((f) => !/\.(woff2?|map)$/.test(f) || /-latin-(?!ext).*\.woff2$/.test(f))
    .sort();
}

function walk(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path, root) : [`/${relative(root, path).split(sep).join("/")}`];
  });
}

export function serviceWorker(): Plugin {
  let outDir = "dist";
  return {
    name: "dejaq-service-worker",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const files = offlineFiles(walk(outDir));
      const hash = createHash("sha256").update(readFileSync(TEMPLATE));
      for (const f of ["/index.html", ...files]) hash.update(f).update(readFileSync(join(outDir, f)));
      const source = readFileSync(TEMPLATE, "utf8")
        .replace('"__VERSION__"', JSON.stringify(hash.digest("hex").slice(0, 12)))
        .replace('["__FILES__"]', JSON.stringify(files));
      writeFileSync(join(outDir, "sw.js"), source);
    },
  };
}
