import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import type { RequestHandler } from "express";

// Embarko's proxy sends files as it gets them, so the app's script and styles went to
// phones at full size. They never change once built: compress them once, at start.
const TEXT = new Set([".js", ".mjs", ".css", ".svg"]);

export function precompressed(dir: string): RequestHandler {
  const files = new Map<string, { br: Buffer; gzip: Buffer }>();
  for (const name of existsSync(dir) ? readdirSync(dir) : []) {
    if (!TEXT.has(extname(name))) continue;
    const raw = readFileSync(join(dir, name));
    files.set(`/${name}`, {
      br: brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }),
      gzip: gzipSync(raw, { level: 9 }),
    });
  }

  return (req, res, next) => {
    // Only names read at start can match, so a request can never pick a file of its own.
    const file = files.get(req.path);
    if (!file || (req.method !== "GET" && req.method !== "HEAD")) return next();
    res.vary("Accept-Encoding");
    const encoding = req.acceptsEncodings("br", "gzip");
    if (encoding !== "br" && encoding !== "gzip") return next();
    res.set({ "Content-Encoding": encoding, "Cache-Control": "public, max-age=31536000, immutable" });
    res.type(extname(req.path)).send(file[encoding]);
  };
}
