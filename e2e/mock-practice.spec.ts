import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { test } from "./test";
import { expectLayout } from "./layout";

const DISCLAIMER = "patterns from past papers, not a prediction. study the full syllabus.";

async function expectClean(page: Page, where: string) {
  await page.waitForTimeout(700); // let flap and stamp animations settle for the contrast check
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, where).toBeLessThanOrEqual(0);
  await expectLayout(page, where);
}

const paper = (page: Page) => page.locator('[data-print="paper"]');
const go = (page: Page, name: RegExp | string) => page.getByRole("button", { name }).click();

test("mock: pick marks, shuffle, lock in, survive a reload, mark and score", async ({ page }) => {
  await page.goto("/s/ds/mock");
  await expect(paper(page)).toContainText("60 MARKS");
  await expect(paper(page)).toContainText(DISCLAIMER);
  await expect(paper(page)).toContainText("side quest · never asked");
  await expect(paper(page)).toContainText("Not a prediction");

  await page.getByRole("radio", { name: "40 marks" }).check({ force: true });
  await expect(paper(page)).toContainText("40 MARKS");
  const before = await paper(page).innerText();
  await go(page, "shuffle");
  expect(await paper(page).innerText()).not.toBe(before);

  const chosen = await paper(page).innerText();
  await go(page, /lock in/);
  await expect(page.getByRole("img", { name: /1 hours (20|19) minutes left/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("img", { name: /1 hours (20|19) minutes left/ })).toBeVisible();
  expect(await paper(page).innerText()).toBe(chosen);
  await expectClean(page, "running");

  // A mis-tap on "done" costs nothing: the clock kept running.
  await go(page, "done, mark it");
  await go(page, "not done yet? back to the paper");
  await expect(page.getByRole("img", { name: /1 hours (20|19) minutes left/ })).toBeVisible();
  await go(page, "done, mark it");
  const boxes = page.getByRole("spinbutton");
  const n = await boxes.count();
  expect(n).toBeGreaterThan(5);
  await page.getByText("key points", { exact: true }).first().click();
  await expectClean(page, "marking");
  await boxes.first().fill("999"); // clamped to the question's marks
  await boxes.first().blur();
  expect(await boxes.first().inputValue()).toBe(await boxes.first().getAttribute("max"));
  for (let i = 0; i < n; i++) await boxes.nth(i).fill((await boxes.nth(i).getAttribute("max"))!);
  await go(page, "see my score · 40/40");
  await expect(page.getByText("NOT COOKED")).toBeVisible();
  await expect(page.getByText("100% · marked by you")).toBeVisible();
  await expectClean(page, "result");

  await go(page, "new paper");
  await expect(page.getByRole("button", { name: /lock in/ })).toBeVisible();
});

test("mock: the clock running out stops the paper", async ({ page }) => {
  await page.clock.install();
  await page.goto("/s/ds/mock");
  await go(page, /lock in/);
  await page.clock.fastForward("02:00:01");
  await expect(page.getByRole("heading", { name: "pens down. mark it." })).toBeVisible();
});

test("mock: prints the paper alone", async ({ page }, info) => {
  await page.goto("/s/ds/mock");
  await expect(paper(page)).toBeVisible();
  await page.emulateMedia({ media: "print" });
  for (const name of [/lock in/, "print", "shuffle"]) await expect(page.getByRole("button", { name })).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toBeHidden();
  await expect(page.getByRole("navigation")).toBeHidden();
  await expect(paper(page)).toContainText(DISCLAIMER);
  const pdf = await page.pdf({ path: info.outputPath("mock.pdf"), preferCSSPageSize: true });
  const pages = pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length ?? 0;
  expect(pages).toBeGreaterThan(0);
  expect(pages).toBeLessThanOrEqual(3);
});

test("practice: reveal, rate, coverage goes up and survives a reload", async ({ page }) => {
  await page.goto("/s/ds/practice");
  const meter = page.getByRole("progressbar");
  await expect(page.getByRole("link", { name: "practice", exact: true })).toBeInViewport({ ratio: 1 });
  const question = page.getByRole("heading", { level: 2 });
  await expect(meter).toHaveAttribute("value", "0");
  const first = await question.innerText();

  await go(page, "show key points");
  await expect(page.getByRole("heading", { name: "key points" })).toBeFocused();
  await expectClean(page, "revealed");
  await go(page, "nailed it");
  await expect(meter).toHaveAttribute("value", "1");
  await expect(page.getByRole("status")).toContainText("back in 3 days");
  const second = await question.innerText();
  expect(second).not.toBe(first);

  await go(page, "show key points");
  await go(page, "cooked");
  await expect(page.getByRole("status")).toContainText("back in 10 min");
  await expect(meter).toHaveAttribute("value", "2");

  await page.reload();
  await expect(meter).toHaveAttribute("value", "2");
  await expect(question).not.toHaveText(first);
  await expect(question).not.toHaveText(second);
});

test("practice: a rating that fails to save says so and keeps the card", async ({ page }) => {
  await page.goto("/s/ds/practice");
  const question = page.getByRole("heading", { level: 2 });
  const first = await question.innerText();
  await page.route("**/api/practice/rate", (r) => r.abort());
  await go(page, "show key points");
  await go(page, "kinda");
  await expect(page.getByRole("status")).toContainText("didn't save");
  await expect(question).toHaveText(first);
  await page.unroute("**/api/practice/rate");
  await go(page, "kinda");
  // It comes back at 00:00 Indian time, so in the last hour of the day the page counts the minutes.
  await expect(page.getByRole("status")).toContainText(/back (tomorrow|in \d+ min)/);
});
