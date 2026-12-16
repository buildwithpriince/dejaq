import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../server/app.js";
import { offlineFiles } from "../vite-plugins/service-worker.js";
import { makeTestApp } from "./helpers.js";

describe("offlineFiles", () => {
  it("keeps bundles, latin fonts, textures and figures, and skips the rest", () => {
    expect(
      offlineFiles([
        "/index.html",
        "/sw.js",
        "/favicon.svg",
        "/assets/index-abc.js",
        "/assets/index-abc.js.map",
        "/assets/space-mono-latin-400-normal-a.woff2",
        "/assets/space-mono-latin-400-normal-a.woff",
        "/assets/bricolage-grotesque-latin-ext-opsz-normal-a.woff2",
        "/assets/bricolage-grotesque-vietnamese-opsz-normal-a.woff2",
        "/figures/ds/q.jpg",
      ]),
    ).toEqual(["/assets/index-abc.js", "/assets/space-mono-latin-400-normal-a.woff2", "/favicon.svg", "/figures/ds/q.jpg"]);
  });
});

describe("static files", () => {
  const spaDir = mkdtempSync(join(tmpdir(), "dejaq-spa-"));
  const t = makeTestApp();
  const app = createApp({ db: t.db, env: t.env, spaDir });
  beforeAll(() => {
    mkdirSync(join(spaDir, "assets"));
    for (const f of ["index.html", "sw.js", "favicon.svg", "assets/a.js"]) writeFileSync(join(spaDir, f), "x");
  });
  afterAll(() => {
    t.cleanup();
    rmSync(spaDir, { recursive: true, force: true });
  });

  it("the worker is always revalidated, other files are cached", async () => {
    const cache = async (path: string) => (await request(app).get(path).expect(200)).headers["cache-control"];
    expect(await cache("/sw.js")).toBe("no-cache");
    expect(await cache("/start")).toBe("no-cache");
    expect(await cache("/favicon.svg")).toBe("public, max-age=3600");
    expect(await cache("/assets/a.js")).toBe("public, max-age=31536000, immutable");
  });
});
