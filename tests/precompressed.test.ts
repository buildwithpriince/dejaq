import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../server/app.js";
import { makeTestApp } from "./helpers.js";

describe("built assets", () => {
  const spaDir = mkdtempSync(join(tmpdir(), "dejaq-zip-"));
  mkdirSync(join(spaDir, "assets"));
  const script = "console.log('lock in');\n".repeat(200);
  writeFileSync(join(spaDir, "assets", "a.js"), script);
  writeFileSync(join(spaDir, "assets", "font.woff2"), "x");
  const t = makeTestApp();
  const app = createApp({ db: t.db, env: t.env, spaDir });
  afterAll(() => {
    t.cleanup();
    rmSync(spaDir, { recursive: true, force: true });
  });

  it("sends brotli or gzip to whoever takes it, the same bytes once opened", async () => {
    for (const encoding of ["br", "gzip"]) {
      const res = await request(app).get("/assets/a.js").set("Accept-Encoding", encoding).expect(200);
      expect(res.headers["content-encoding"]).toBe(encoding);
      expect(res.headers["content-type"]).toContain("javascript");
      expect(res.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
      expect(res.headers["vary"]).toContain("Accept-Encoding");
      expect(Number(res.headers["content-length"])).toBeLessThan(script.length / 5);
      expect(res.text).toBe(script);
    }
  });

  it("sends the plain file to whoever doesn't, and leaves fonts alone", async () => {
    const plain = await request(app).get("/assets/a.js").set("Accept-Encoding", "identity").expect(200);
    expect(plain.headers["content-encoding"]).toBeUndefined();
    expect(plain.text).toBe(script);
    const font = await request(app).get("/assets/font.woff2").set("Accept-Encoding", "br").expect(200);
    expect(font.headers["content-encoding"]).toBeUndefined();
  });

  it("serves nothing it didn't read at start", async () => {
    await request(app).get("/assets/nope.js").expect(404);
    await request(app).get("/assets/..%2F..%2Fpackage.json").set("Accept-Encoding", "br").expect((r) => expect(r.text).not.toContain("dependencies"));
  });
});
