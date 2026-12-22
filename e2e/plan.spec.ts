import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { DISCLAIMER } from "../shared/brand";
import { test } from "./test";
import { expectLayout } from "./layout";

// The exam countdown (/s/ds/plan). The clock is set, so "today" is the same on every run: 22 Dec 2026, 11:30 IST.
const at = (day: string) => new Date(`${day}T06:00:00Z`);

async function expectClean(page: Page, where: string) {
  await expectLayout(page, where);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${where}: sideways scroll`).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`), where).toEqual([]);
}

test("from the radar to a plan: pick a date, tick topics, it's still there tomorrow", async ({ page }) => {
  await page.clock.setFixedTime(at("2026-12-22"));
  await page.goto("/s/ds");
  await page.getByRole("link", { name: /exam countdown/ }).first().click();
  await expect(page).toHaveURL(/\/s\/ds\/plan$/);
  await expect(page.getByRole("heading", { level: 1, name: "the countdown." })).toBeVisible();
  await expect(page.getByText(DISCLAIMER)).toBeVisible();
  await expectClean(page, "pick a date");

  await page.getByRole("button", { name: "make my plan" }).click();
  await expect(page.getByRole("alert")).toHaveText("pick the day of your exam.");
  await page.getByLabel("exam date").fill("2026-12-20");
  await page.getByRole("button", { name: "make my plan" }).click();
  await expect(page.getByRole("alert")).toContainText("already gone");

  await page.getByLabel("exam date").fill("2027-01-01");
  await page.getByRole("button", { name: "make my plan" }).click();
  await expect(page.getByText(/^10\s*days to go$/)).toBeVisible();
  await expect(page.getByText("exam on Fri 1 Jan")).toBeVisible();

  const today = page.locator("section").filter({ has: page.getByRole("heading", { name: /^today/ }) });
  const boxes = today.getByRole("checkbox");
  expect(await boxes.count(), "today has topics").toBeGreaterThan(0);
  await expect(today.getByRole("link", { name: "practise these" })).toHaveAttribute("href", "/s/ds/practice");
  await expect(page.getByRole("heading", { name: /Thu 31 Dec\s*mock paper day/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "sit the mock paper" })).toHaveAttribute("href", "/s/ds/mock");
  await expect(page.getByRole("heading", { name: /Fri 1 Jan\s*exam day/ })).toBeVisible();

  // The first topic is the one asked in the most years.
  await expect(today.locator("li").first()).toContainText(/asked \d+ of \d+ years/);
  await boxes.first().check();
  await expect(page.getByText(/^1 of \d+ topics done$/)).toBeVisible();
  await expectClean(page, "a plan");

  // Three days later, nothing more ticked: what's left from the past days is first, and can be spread again.
  await page.clock.setFixedTime(at("2026-12-25"));
  await page.reload();
  await expect(page.getByText(/^1 of \d+ topics done$/), "kept in this browser").toBeVisible();
  const behind = page.locator("section").filter({ has: page.getByRole("heading", { name: /^catch up/ }) });
  await expect(behind).toBeVisible();
  await expect(behind.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expectClean(page, "catch up");
  await page.getByRole("button", { name: "spread what's left from today" }).click();
  await expect(behind).toHaveCount(0);
  await expect(page.getByText(/^1 of \d+ topics done$/), "what was done still counts").toBeVisible();

  // The day before: the mock card is today.
  await page.clock.setFixedTime(at("2026-12-31"));
  await page.reload();
  await expect(page.getByText("tomorrow.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^today\s*mock paper day/ })).toBeVisible();

  // After the exam.
  await page.clock.setFixedTime(at("2027-01-02"));
  await page.reload();
  await expect(page.getByText("it's done.")).toBeVisible();
  await page.getByRole("button", { name: "plan the next one" }).click();
  await expect(page.getByLabel("exam date")).toHaveValue("");
  await expectClean(page, "after the exam");
});

test("an exam a day away, and changing the date", async ({ page }) => {
  await page.clock.setFixedTime(at("2026-12-22"));
  await page.goto("/s/ds/plan");
  await page.getByLabel("exam date").fill("2026-12-23");
  await page.getByRole("button", { name: "make my plan" }).click();
  await expect(page.getByText("tomorrow.")).toBeVisible();
  const today = page.locator("section").filter({ has: page.getByRole("heading", { name: /^today/ }) });
  await expect(today.getByRole("checkbox")).toHaveCount(5);
  await page.getByRole("button", { name: "change the date" }).click();
  await expect(page.getByLabel("exam date")).toHaveValue("2026-12-23");
  await page.getByRole("button", { name: "keep the old date" }).click();
  await expect(page.getByText("tomorrow.")).toBeVisible();
});

test("a subject that doesn't exist", async ({ page }) => {
  await page.goto("/s/nope/plan");
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("the countdown.");
});

test("the countdown is the same in another browser of the same student, and so is taking it away", async ({ page, browser, contextOptions }) => {
  await page.clock.setFixedTime(at("2026-12-22"));
  await page.goto("/s/ds/plan");
  await page.getByLabel("exam date").fill("2027-01-01");
  await page.getByRole("button", { name: "make my plan" }).click();
  await page.locator("section").filter({ has: page.getByRole("heading", { name: /^today/ }) }).getByRole("checkbox").first().check();
  await expect(page.getByText(/^1 of \d+ topics done$/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("dq-plan-ds") ?? "{}").synced)).toBe(true);

  // A second browser with the same session (what logging in gives every browser) and nothing kept in it.
  const other = await browser.newContext(contextOptions);
  await other.addCookies(await page.context().cookies());
  const there = await other.newPage();
  await there.clock.setFixedTime(at("2026-12-22"));
  await there.goto("/s/ds/plan");
  await expect(there.getByText(/^1 of \d+ topics done$/)).toBeVisible();
  await expect(there.getByText("exam on Fri 1 Jan")).toBeVisible();

  // After the exam, "plan the next one" takes it away: in every browser.
  await there.clock.setFixedTime(at("2027-01-02"));
  await there.reload();
  await there.getByRole("button", { name: "plan the next one" }).click();
  await expect(there.getByRole("button", { name: "make my plan" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "make my plan" }), "gone here too").toBeVisible();
  await other.close();
});

test("a countdown kept only in this browser from before goes up to the server", async ({ page }) => {
  await page.clock.setFixedTime(at("2026-12-22"));
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("dq-plan-ds", JSON.stringify({ exam: "2027-01-01", made: "2026-12-22", skip: [], done: [] })));
  await page.goto("/s/ds/plan");
  await expect(page.getByText("exam on Fri 1 Jan")).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("dq-plan-ds") ?? "{}").synced)).toBe(true);
  const res = await page.request.get("/api/plans/ds");
  expect(await res.json()).toEqual({ exam: "2027-01-01", made: "2026-12-22", skip: [], done: [] });
});
