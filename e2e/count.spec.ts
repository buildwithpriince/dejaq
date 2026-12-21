import { expect, type Page } from "@playwright/test";
import { test } from "./test";
import type { CountRequest } from "../shared/numbers";

// Counting visits as totals (src/lib/count.ts). The app doesn't count scripted browsers, so these say
// they aren't one, and nothing is let through to the server: this is safe on the live site too.

async function listen(page: Page, more: () => void = () => undefined) {
  const sent: { body: CountRequest; headers: Record<string, string> }[] = [];
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { value: false }));
  await page.addInitScript(more);
  await page.route("**/api/count", async (route) => {
    sent.push({ body: route.request().postDataJSON() as CountRequest, headers: await route.request().allHeaders() });
    await route.fulfill({ status: 204 });
  });
  return sent;
}
const leave = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
const lines = (r: CountRequest) => r.counts.map((c) => `${c.what} ${c.times}${c.first ? " first" : ""}`).sort();
/** Without how long it took and how long it stayed: those depend on the machine. */
const core = (r: CountRequest) => lines(r).filter((l) => !/^(speed|stay):/.test(l));

test("a visit is counted once a day, with nothing about who it was", async ({ page }, info) => {
  const sent = await listen(page);
  await page.goto("/s/ds");
  await expect(page.getByRole("table")).toBeVisible();
  await leave(page);
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]!.body.screen).toBe(info.project.name === "1440" ? "pc" : "phone");
  expect(core(sent[0]!.body)).toEqual(["from:typed 1 first", "page:radar 1 first", "subject:ds 1 first", "visit:new 1 first"]);
  expect(lines(sent[0]!.body).filter((l) => l.startsWith("speed:")), "one speed for the load").toHaveLength(1);
  expect(sent[0]!.headers.cookie).toBeUndefined();

  await page.reload();
  await expect(page.getByRole("table")).toBeVisible();
  await leave(page);
  await expect.poll(() => sent.length).toBe(2);
  expect(core(sent[1]!.body)).toEqual(["from:typed 1", "page:radar 1", "subject:ds 1"]);

  // The next day the same browser is back, and only the date told it so.
  await page.evaluate(() => localStorage.setItem("dq-today", JSON.stringify({ day: "2026-01-01", done: ["page:privacy"] })));
  await page.goto("/privacy");
  await expect(page.getByText("totals, not you")).toBeVisible();
  await leave(page);
  await expect.poll(() => sent.length).toBe(3);
  expect(core(sent[2]!.body)).toEqual(["from:typed 1 first", "page:privacy 1 first", "visit:back 1 first"]);
});

test("where it came from, how long a page stayed open, and a page that got itself back", async ({ page }) => {
  const sent = await listen(page, () => sessionStorage.setItem("dq-reloading", "1"));
  await page.goto("/s/ds?from=share");
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page, "the tag leaves the address bar").toHaveURL(/\/s\/ds$/);
  await page.waitForTimeout(600);
  await leave(page);
  await expect.poll(() => sent.length).toBe(1);
  const all = lines(sent[0]!.body);
  expect(all).toEqual(expect.arrayContaining(["from:shared-link 1 first", "error:recovered 1 first", "stay:radar:short 1 first"]));
  expect(all.some((l) => /^speed:(fast|ok|slow|very-slow) 1 first$/.test(l))).toBe(true);
  expect(await page.evaluate(() => sessionStorage.getItem("dq-reloading")), "counted once").toBeNull();
  expect(JSON.stringify(sent[0]!.body), "nothing about the address or the link").not.toMatch(/ds\?|share\b|http/);
});

test("an action is counted when it is done, and it goes by itself after a few seconds", async ({ page }) => {
  const sent = await listen(page);
  await page.goto("/s/ds/mock");
  await page.getByRole("button", { name: /^lock in ·/ }).click();
  await expect.poll(() => sent.flatMap((s) => lines(s.body)), { timeout: 15_000 }).toContain("did:start-mock 1 first");
});

for (const [name, ask] of [
  ["Do Not Track", () => Object.defineProperty(navigator, "doNotTrack", { value: "1" })],
  ["Global Privacy Control", () => Object.defineProperty(navigator, "globalPrivacyControl", { value: true })],
  ["a scripted browser", () => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => true })],
] as const) {
  test(`${name}: not counted, and nothing is remembered`, async ({ page }) => {
    const sent: string[] = [];
    if (name !== "a scripted browser") await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { value: false }));
    await page.addInitScript(ask);
    page.on("request", (r) => r.url().endsWith("/api/count") && sent.push(r.url()));
    await page.goto("/s/ds");
    await expect(page.getByRole("table")).toBeVisible();
    await leave(page);
    await page.waitForTimeout(500);
    expect(sent).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem("dq-today"))).toBeNull();
  });
}
