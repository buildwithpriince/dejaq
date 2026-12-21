import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { test } from "./test";

// The proof behind "works offline": load the app once, shut the server down, go offline,
// reload. It starts its own server from the built app (npm run build first), because it
// has to kill it.

test.use({ serviceWorkers: "allow", extraHTTPHeaders: {} });

let server: ChildProcess;
let dataDir: string;
let base: string;

/** A port nobody uses. With a fixed one, two test runs side by side answered for each other. */
const freePort = () =>
  new Promise<number>((done) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => done(port));
    });
  });

test.beforeEach(async () => {
  const port = await freePort();
  base = `http://localhost:${port}`;
  dataDir = mkdtempSync(join(tmpdir(), "dejaq-offline-"));
  server = spawn(process.execPath, ["server-dist/server/index.js"], {
    env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, NODE_ENV: "development" },
    stdio: "ignore",
  });
  await expect.poll(() => fetch(`${base}/api/health`).then((r) => r.ok, () => false), { timeout: 10_000 }).toBe(true);
});

const stop = () =>
  new Promise<void>((done) => {
    if (server.exitCode !== null || server.signalCode !== null) return done();
    server.once("exit", () => done());
    server.kill();
  });

test.afterEach(async () => {
  await stop();
  rmSync(dataDir, { recursive: true, force: true });
});

/** First visit: home only. Waits until the worker has kept everything. */
async function firstVisit(page: Page) {
  await page.goto(`${base}/`);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener("controllerchange", r, { once: true }));
  });
}

test("after one visit to home, the open subject works with the server gone and no network", async ({ page, context }) => {
  await firstVisit(page);
  await stop();
  await expect(fetch(`${base}/api/health`)).rejects.toThrow();
  await context.setOffline(true);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "déjà q" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Data Structures/ })).toBeAttached();

  await page.goto(`${base}/s/ds`);
  await expect(page.getByRole("table")).toBeVisible();
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family);
  });
  expect(fonts.join()).toContain("Bricolage");

  await page.goto(`${base}/s/ds/repeats`);
  await expect(page.getByRole("article").first()).toBeVisible();
  await page.goto(`${base}/s/ds/mock`);
  await expect(page.locator('[data-print="paper"]')).toContainText("60 MARKS");
  await page.goto(`${base}/s/ds/wrapped`);
  await expect(page.getByText("Slide 1 of 5")).toBeAttached();
  await page.goto(`${base}/s/ds/receipt`);
  await expect(page.getByRole("button", { name: "post my receipt" })).toBeVisible();

  // What needs the server says so instead of breaking.
  await page.goto(`${base}/s/ds/practice`);
  await expect(page.getByRole("status")).toContainText("didn't load");
});

test("the worker keeps no profile, and doesn't open a radar for you", async ({ page }) => {
  // A friend opens an invite: the worker's own download must not tick "open a radar".
  const me = await page.request.post(`${base}/api/session`, { data: {} }).then(() => page.request.get(`${base}/api/me`));
  const { inviteCode } = await me.json();
  await page.context().clearCookies();
  await page.goto(`${base}/i/${inviteCode}`);
  await expect(page.getByRole("heading", { name: "your friend saved you a seat." })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(500);
  expect((await (await page.request.get(`${base}/api/me`)).json()).invited.radar).toBe(false);
  const kept = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) urls.push(new URL(r.url).pathname);
    return urls.filter((u) => u.startsWith("/api/")).sort();
  });
  expect(kept).toEqual(["/api/subjects", "/api/subjects/ds"]);

  // Deleting your data clears the kept list too (it has the alias in it).
  await page.goto(`${base}/privacy`);
  await page.getByRole("button", { name: "delete my data" }).click();
  await page.getByRole("button", { name: "yes, delete it all" }).click();
  await expect(page.getByRole("heading", { name: "gone." })).toBeVisible();
  const left = await page.evaluate(async () => {
    let n = 0;
    for (const name of await caches.keys()) n += (await (await caches.open(name)).keys()).filter((r) => r.url.includes("/api/")).length;
    return { n, storage: Object.keys(localStorage).filter((k) => k.startsWith("dq-")) };
  });
  expect(left).toEqual({ n: 0, storage: [] });
});
