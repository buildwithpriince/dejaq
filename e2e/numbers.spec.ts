import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { ACTIONS, COUNTED_SUBJECTS, PAGES, type NumbersResponse } from "../shared/numbers";
import { test } from "./test";
import { expectLayout } from "./layout";

// The numbers tab on /admin. The token is the throwaway server's own, so this is local only.
test.skip(!/localhost|127\.0\.0\.1/.test(process.env.E2E_BASE_URL ?? "localhost"), "needs the local admin token");
const ADMIN_TOKEN = "e2e-only-admin-token-0000";

/** `days` days that end on 22 Dec 2026, with the most visitors (30) three days before the end. */
function sample(days: number): NumbersResponse {
  const tally = (names: readonly string[], top: number) => names.map((name, i) => ({ name, times: (top - i) * 3, people: Math.max(1, top - i) }));
  return {
    days: Array.from({ length: days }, (_, i) => ({
      day: new Date(Date.UTC(2026, 11, 22 - (days - 1 - i))).toISOString().slice(0, 10), // a made-up UTC day, not a clock
      new: i === days - 4 ? 20 : 2,
      back: i === days - 4 ? 10 : 1,
    })),
    screens: { phone: 36, pc: 12 },
    hours: Array.from({ length: 24 }, (_, h) => (h === 21 ? 90 : h)),
    pages: tally(PAGES, 40),
    subjects: tally(COUNTED_SUBJECTS, 1234),
    actions: tally(ACTIONS, 20),
  };
}

async function open(page: Page) {
  await page.goto("/admin");
  await page.getByLabel("admin token").fill(ADMIN_TOKEN);
  await page.getByRole("button", { name: "open" }).click();
  await page.getByRole("button", { name: "numbers" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "numbers." })).toBeVisible();
}

async function expectClean(page: Page, where: string) {
  await expectLayout(page, where);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${where}: sideways scroll`).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`), where).toEqual([]);
}

test("the numbers: tiles, charts, where people stop, and another period", async ({ page }) => {
  await page.route("**/api/admin/numbers?*", (route) => route.fulfill({ json: sample(Number(new URL(route.request().url()).searchParams.get("days"))) }));
  await open(page);

  // 6 quiet days of 3 and one of 30.
  const tile = (name: string) => page.locator("dl > div").filter({ hasText: name });
  await expect(tile("visitors")).toContainText("48");
  await expect(tile("today")).toContainText("2 new, 1 back");
  await expect(tile("came back")).toContainText("33%");
  await expect(tile("on a phone")).toContainText("75%");

  const daily = page.locator("section").filter({ has: page.getByRole("heading", { name: "visitors per day" }) });
  await expect(daily).toContainText("most: 19 Dec");
  const chart = daily.getByRole("img");
  const box = (await chart.boundingBox())!;
  const heights = await chart.locator("> span").evaluateAll((all) => all.map((c) => [...c.children].reduce((h, bar) => h + bar.getBoundingClientRect().height, 0)));
  expect(heights).toHaveLength(7);
  expect(heights[3]! / box.height, "the tallest fills the chart").toBeGreaterThan(0.95);
  expect(heights[0]! / heights[3]!, "3 is a tenth of 30").toBeCloseTo(0.1, 1);
  await chart.scrollIntoViewIfNeeded();
  await chart.click({ position: { x: box.width - 4, y: 100 } });
  await expect(daily).toContainText("22 Dec");
  await expect(daily.locator("p").first()).toHaveText(/22 Dec\s*2 new\s*1 back/);

  const stops = page.locator("section").filter({ has: page.getByRole("heading", { name: "where people stop" }) });
  await expect(stops.getByRole("listitem").filter({ hasText: "opened a mock" })).toContainText("37 77%");
  await expectClean(page, "7 days");

  for (const more of await page.locator("summary").all()) await more.click();
  await expect(daily.getByRole("row")).toHaveCount(8);
  await expectClean(page, "everything open");

  await page.getByRole("button", { name: "90 days" }).click();
  await expect(chart.locator("> span")).toHaveCount(90);
  const slim = await chart.locator("> span > *:first-child").evaluateAll((all) => Math.min(...all.map((b) => b.getBoundingClientRect().width)));
  expect(slim, "90 bars still show").toBeGreaterThan(1.5);
  await expectClean(page, "90 days");
});

test("real numbers from the server, nothing yet, and a failed load", async ({ page }) => {
  await open(page);
  await expect(page.getByText("Totals only, nobody can be looked up.", { exact: false })).toBeVisible();
  await expect(page.getByText("counting…")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);

  const quiet = { days: sample(30).days.map((d) => ({ ...d, new: 0, back: 0 })), screens: { phone: 0, pc: 0 }, hours: Array(24).fill(0), pages: [], subjects: [], actions: [] };
  await page.route("**/api/admin/numbers?*", (route) => route.fulfill({ json: quiet }));
  await page.getByRole("button", { name: "30 days" }).click();
  await expect(page.getByText("no visits counted in this time yet.")).toBeVisible();
  await expectClean(page, "nothing yet");

  await page.route("**/api/admin/numbers?*", (route) => route.fulfill({ status: 500, json: { error: "x" } }));
  await page.getByRole("button", { name: "90 days" }).click();
  await expect(page.getByRole("alert")).toContainText("didn't load");
});

test("the owner's browser is not counted anymore", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { value: false }));
  const sent: string[] = [];
  page.on("request", (r) => r.url().endsWith("/api/count") && sent.push(r.url()));
  await open(page);
  await page.goto("/s/ds");
  await expect(page.getByRole("table")).toBeVisible();
  await page.goto("/privacy");
  await page.waitForTimeout(500);
  expect(sent).toEqual([]);
});
