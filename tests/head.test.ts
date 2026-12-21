import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../server/app.js";
import { headFor, headTags, robotsTxt, sitemapXml, withHead } from "../server/lib/head.js";
import { loadSubjects } from "../server/lib/subjects.js";
import { makeTestApp } from "./helpers.js";

const SHELL = `<!doctype html><html><head>
    <meta name="description" content="old" />
    <link rel="icon" href="/favicon.svg" />
    <title>déjà q</title>
  </head><body><div id="root"></div></body></html>`;
const NOT_A_PREDICTION = "Patterns from past papers, not a prediction.";

let t: ReturnType<typeof makeTestApp>;
let app: ReturnType<typeof createApp>;
beforeEach(() => {
  t = makeTestApp({ env: { APP_URL: "https://dejaq.example" } });
  const spaDir = join(t.env.DATA_DIR, "spa");
  mkdirSync(spaDir);
  writeFileSync(join(spaDir, "index.html"), SHELL);
  app = createApp({ db: t.db, env: t.env, spaDir, ai: null });
});
afterEach(() => t.cleanup());

const meta = (html: string, key: string) => new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`).exec(html)?.[1];
const store = loadSubjects();

describe("each page's own title and preview", () => {
  it("home: indexed, with the preview picture and the disclaimer", async () => {
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-cache");
    expect(res.text).toContain("<title>déjà q: past exam papers, sorted by what repeats</title>");
    expect(res.text).not.toContain('content="old"');
    expect(res.text.match(/<title>/g)).toHaveLength(1);
    expect(meta(res.text, "description")).toContain(NOT_A_PREDICTION);
    expect(meta(res.text, "og:image")).toBe("https://dejaq.example/og.png");
    expect(meta(res.text, "og:url")).toBe("https://dejaq.example/");
    expect(res.text).toContain('<link rel="canonical" href="https://dejaq.example/" />');
    expect(meta(res.text, "robots")).toBeUndefined();
    expect(res.text).toContain('<link rel="icon" href="/favicon.svg" />');
  });

  it("a subject names itself, its papers and its years", async () => {
    const res = await request(app).get("/s/DS/mock/");
    expect(res.text).toContain("<title>Data Structures mock paper · déjà q</title>");
    expect(meta(res.text, "og:description")).toMatch(/^A timed Data Structures mock paper made from 4 past Data Structures papers \(\d{4}–\d{4}\), marked by you\. /);
    expect(meta(res.text, "og:url")).toBe("https://dejaq.example/s/DS/mock");
  });

  it.each([
    ["/admin", 200],
    ["/i/ABCDEFGHJK", 200],
    ["/squad/join/ABCDEFGH", 200],
    ["/s/k3x9q2ab", 200],
    ["/s/cm", 200],
    ["/s/ds/papers/x", 200],
    ["/nope", 404],
    ["/s/ds/nope", 404],
  ])("%s: kept out of search results (%i)", async (path, status) => {
    const res = await request(app).get(path);
    expect(res.status).toBe(status);
    expect(meta(res.text, "robots")).toBe("noindex");
    expect(res.text).not.toContain("canonical");
    expect(res.text).toContain('<div id="root">');
  });

  it("an invite still gets a preview worth tapping", async () => {
    const res = await request(app).get("/i/ABCDEFGHJK");
    expect(meta(res.text, "og:title")).toBe("your friend saved you a seat · déjà q");
    expect(meta(res.text, "og:image")).toBe("https://dejaq.example/og.png");
  });

  it("nothing from the address or the Host header gets in", async () => {
    const res = await request(app).get('/s/"><script>x</script>').set("Host", "evil.example");
    expect(res.text).not.toContain("<script>x");
    expect(res.text).not.toContain("evil.example");
    expect(meta(res.text, "og:url")).toBe("https://dejaq.example/s/%22%3E%3Cscript%3Ex%3C/script%3E");
  });

  it("every page's words carry the disclaimer, and never say they predict", () => {
    for (const path of ["/", "/s/ds", "/s/ds/repeats", "/s/ds/mock", "/s/ds/practice", "/s/ds/wrapped", "/s/ds/receipt"]) {
      const { description, title } = headFor(path, store);
      expect(description, path).toContain(NOT_A_PREDICTION);
      expect(`${title} ${description}`.replace(NOT_A_PREDICTION, ""), path).not.toMatch(/predict|leak|guarantee/i);
    }
  });

  it("leaves a page without its usual title alone", () => {
    expect(withHead("<html><head></head></html>", headTags(headFor("/", store), "/", "https://x"))).toBe("<html><head></head></html>");
  });
});

describe("robots.txt and sitemap.xml", () => {
  it("robots.txt keeps out the private pages and names the sitemap", async () => {
    const res = await request(app).get("/robots.txt");
    expect(res.status).toBe(200);
    expect(res.type).toBe("text/plain");
    expect(res.text).toBe(robotsTxt("https://dejaq.example"));
    expect(res.text).toContain("Disallow: /admin");
    expect(res.text).toContain("Sitemap: https://dejaq.example/sitemap.xml");
  });

  it("sitemap.xml lists home, privacy and the open subjects with papers", async () => {
    const res = await request(app).get("/sitemap.xml");
    expect(res.status).toBe(200);
    expect(res.type).toBe("application/xml");
    expect(res.text).toBe(sitemapXml("https://dejaq.example", store));
    const urls = [...res.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(urls).toEqual(["/", "/s/ds", "/s/ds/repeats", "/s/ds/mock", "/s/ds/practice", "/privacy"].map((p) => `https://dejaq.example${p}`));
  });

  it("files that aren't there are still a plain 404", async () => {
    const res = await request(app).get("/nope.png");
    expect(res.status).toBe(404);
    expect(res.text).toBe("not found");
  });
});
