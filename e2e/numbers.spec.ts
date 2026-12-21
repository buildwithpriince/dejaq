import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { ACTIONS, APP_TOTALS, COUNTED_SUBJECTS, ERRORS, PAGES, SOURCES, type NumbersResponse, type TrendResponse } from "../shared/numbers";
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
    sources: tally(SOURCES, 30),
    stays: PAGES.slice(0, 10).map((page, i) => ({ page, short: 10 - i, mid: 5, long: i * 2 })),
    speed: { phone: { fast: 30, ok: 10, slow: 6, "very-slow": 4 }, pc: { fast: 12, ok: 0, slow: 0, "very-slow": 0 } },
    errors: tally(ERRORS, 5),
    // The period before: half as many visitors, all on a phone; the top page the same, the second doubled.
    before: { new: 12, back: 12, phone: 24, people: { "page:home": 40, "page:radar": 78 } },
    app: APP_TOTALS.map((name, i) => ({ name, total: 100 + i, recent: i % 3 === 0 ? null : i })),
  };
}

/** `days` days of one thing: a slope from 0 up to `days - 1` people. */
const line = (what: string, days: number): TrendResponse => ({
  what,
  days: sample(days).days.map((d, i) => ({ day: d.day, people: i, times: i * 2 })),
});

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

test("the deeper numbers: compared, day by day, sources, time, speed, errors and the app", async ({ page }) => {
  await page.route("**/api/admin/numbers?*", (route) => route.fulfill({ json: sample(Number(new URL(route.request().url()).searchParams.get("days"))) }));
  const asked: string[] = [];
  await page.route("**/api/admin/numbers/trend?*", (route) => {
    const q = new URL(route.request().url()).searchParams;
    asked.push(q.get("what")!);
    return route.fulfill({ json: line(q.get("what")!, Number(q.get("days"))) });
  });
  await open(page);
  const panel = (name: string) => page.locator("section").filter({ has: page.getByRole("heading", { name, exact: true }) });

  // 48 against 24 before; 33% came back against 50%; 75% on a phone against 100%.
  const tile = (name: string) => page.locator("dl > div").filter({ hasText: name }).first();
  await expect(tile("visitors")).toContainText("+100% vs before");
  await expect(tile("came back")).toContainText("−17 pts vs before");
  await expect(tile("on a phone")).toContainText("−25 pts vs before");
  await expect(tile("today")).toContainText("3 yesterday");
  const pages = panel("pages");
  await expect(pages.getByRole("listitem").filter({ hasText: /^home/ })).toContainText("same");
  await expect(pages.getByRole("listitem").filter({ hasText: /^subject/ })).toContainText("−50%");
  await expect(pages.getByRole("listitem").filter({ hasText: /^repeats/ })).toContainText("new");

  // Day by day starts on the page most people opened, and follows whatever is picked.
  const trend = panel("day by day");
  await expect(trend.getByRole("img")).toBeVisible();
  expect(asked[0]).toBe("page:home");
  await trend.getByLabel("follow").selectOption("did:finish-mock");
  await expect.poll(() => asked.at(-1)).toBe("did:finish-mock");
  await expect(trend.locator("p").first()).toHaveText(/most: 22 Dec\s*6 people\s*12 times/);
  await trend.getByRole("img").click({ position: { x: 2, y: 50 } });
  await expect(trend.locator("p").first()).toHaveText(/16 Dec\s*0 people/);
  const box = (await trend.getByRole("img").boundingBox())!;
  const dot = (await trend.getByRole("img").locator("i").boundingBox())!;
  expect(Math.abs(dot.x + dot.width / 2 - box.x), "the dot is on the first day").toBeLessThan(2);
  expect(Math.abs(dot.y + dot.height / 2 - (box.y + box.height)), "at zero").toBeLessThan(2);
  expect(Math.round(dot.width), "round, not stretched").toBe(Math.round(dot.height));

  await expect(panel("where they came from").getByRole("listitem").first()).toContainText("typed in");
  await expect(panel("what broke").getByRole("listitem").first()).toContainText("page didn't load");
  await expect(panel("time on a page").getByRole("listitem").first()).toContainText("0% stayed over a minute, of 15");
  await expect(panel("how fast it opens")).toContainText("phone: 80% under 3 s");
  await expect(panel("how fast it opens")).toContainText("PC: 100% under 3 s");
  const app = panel("the app so far");
  await expect(app.locator("dl > div")).toHaveCount(APP_TOTALS.length);
  await expect(app.locator("dl > div").filter({ hasText: "squad seats" })).toContainText("104+4 in 7 days");
  await expectClean(page, "deeper");
  for (const more of await page.locator("summary").all()) await more.click();
  await expectClean(page, "deeper, everything open");
});

test("real numbers from the server, nothing yet, and a failed load", async ({ page }) => {
  await open(page);
  await expect(page.getByText("Totals only, nobody can be looked up.", { exact: false })).toBeVisible();
  await expect(page.getByText("counting…")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);

  const quiet: NumbersResponse = {
    ...sample(30),
    days: sample(30).days.map((d) => ({ ...d, new: 0, back: 0 })),
    screens: { phone: 0, pc: 0 },
    hours: Array<number>(24).fill(0),
    pages: [],
    subjects: [],
    actions: [],
    sources: [],
    stays: [],
    errors: [],
    speed: { phone: { fast: 0, ok: 0, slow: 0, "very-slow": 0 }, pc: { fast: 0, ok: 0, slow: 0, "very-slow": 0 } },
  };
  await page.route("**/api/admin/numbers?*", (route) => route.fulfill({ json: quiet }));
  await page.getByRole("button", { name: "30 days" }).click();
  await expect(page.getByText("no visits counted in this time yet.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "the app so far" }), "the app's own totals show without visits too").toBeVisible();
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
