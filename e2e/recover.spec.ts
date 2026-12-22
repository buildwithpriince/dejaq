import { expect, type Page } from "@playwright/test";
import { test } from "./test";
import { expectLayout } from "./layout";

// What a visitor meets during a deploy: a page from one version, a server with the other's files
// (public/recover.js). Workers stay off here, because they would hand out the kept files.
test.use({ serviceWorkers: "block" });

const ENTRY = /\/assets\/index-[^/]+\.js$/;
const FOCUS = /\/assets\/Focus-[^/]+\.js$/;

/** The first `times` requests for the file find nothing. */
async function missing(page: Page, file: RegExp, times: number) {
  const seen = { count: 0 };
  await page.route(file, (route) => (++seen.count <= times ? route.fulfill({ status: 404, body: "not found" }) : route.continue()));
  return seen;
}

test("the app's own file is missing twice: the page gets itself back", async ({ page }) => {
  const seen = await missing(page, ENTRY, 2);
  await page.goto("/");
  await expect(page.getByRole("status")).toContainText("getting the newest version");
  await expect(page.getByRole("heading", { level: 1, name: "déjà q" })).toBeVisible();
  expect(seen.count).toBe(3);
});

test("it stops trying, and says so with a way out", async ({ page }) => {
  await page.addInitScript(() => {
    // The six tries take 30 s, so here they already happened.
    if (!sessionStorage.getItem("dq-recover")) sessionStorage.setItem("dq-recover", JSON.stringify(Array(6).fill(Date.now())));
  });
  const seen = await missing(page, ENTRY, 99);
  await page.goto("/");
  await expect(page.getByText("this page didn't load")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(seen.count).toBe(1);
  await expectLayout(page, "nothing loaded");
  await page.unroute(ENTRY);
  await page.getByRole("button", { name: "try again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "déjà q" })).toBeVisible();
});

test("on night paper the message is light: our stylesheet still arrived, so the page behind it is dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("dq-recover")) sessionStorage.setItem("dq-recover", JSON.stringify(Array(6).fill(Date.now())));
  });
  await missing(page, ENTRY, 99);
  await page.goto("/");
  await expect(page.getByText("this page didn't load")).toBeVisible();
  const [text, behind, button, label] = await page.evaluate(() => [
    getComputedStyle(document.getElementById("recover")!).color,
    getComputedStyle(document.body).backgroundColor,
    getComputedStyle(document.querySelector("#recover button")!).backgroundColor,
    getComputedStyle(document.querySelector("#recover button")!).color,
  ]);
  expect(behind).toBe("rgb(28, 26, 23)");
  expect(text).toBe("rgb(237, 232, 220)");
  expect([button, label]).toEqual(["rgb(237, 232, 220)", "rgb(28, 26, 23)"]);
});

test("a tab from before the deploy opens the page that was tapped", async ({ page }) => {
  // Saving data turns off fetching pages ahead, so the tap is what asks for the file.
  await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
  await page.goto("/privacy");
  const seen = await missing(page, FOCUS, 1);
  await page.getByRole("link", { name: "focus", exact: true }).first().click();
  await expect(page).toHaveURL(/\/focus$/);
  await expect(page.locator("h1").first()).toBeVisible();
  expect(seen.count).toBe(2);
});

test("a page that never arrives shows our screen, not the router's", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("dq-recover", JSON.stringify(Array(6).fill(Date.now()))));
  await missing(page, FOCUS, 99);
  await page.goto("/focus");
  await expect(page.getByRole("heading", { name: "this page didn't load." })).toBeVisible();
  await expectLayout(page, "a page failed");
});

test("a page fetched ahead that fails never reloads what you are reading", async ({ page }) => {
  let loads = 0;
  page.on("load", () => loads++);
  const seen = await missing(page, FOCUS, 99);
  await page.goto("/");
  await expect.poll(() => seen.count, { timeout: 20_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  expect(loads).toBe(1);
});
