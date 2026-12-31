import { expect } from "@playwright/test";
import { STOPS } from "../src/lib/tour";
import { expectLayout } from "./layout";
import { test } from "./test";

test("a judge walks all seven stops without a login, and leaves nothing behind but the usual anonymous session", async ({ page }) => {
  test.slow(); // seven pages, each measured
  const changes: string[] = [];
  const usual = ["/api/count", "/api/session"]; // what any visit does
  page.on("request", (r) => {
    if (r.method() !== "GET" && !usual.includes(new URL(r.url()).pathname)) changes.push(`${r.method()} ${r.url()}`);
  });
  await page.goto("/");
  await page.getByRole("link", { name: "judging?" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("judging? start here.");
  await page.getByRole("link", { name: "start the tour" }).click();

  const bar = page.getByRole("navigation", { name: "Judge's tour" });
  for (const [i, stop] of STOPS.entries()) {
    await expect(page).toHaveURL(new RegExp(`${stop.to}$`));
    await expect(bar).toContainText(`${i + 1} of ${STOPS.length} · ${stop.name}`);
    await expect(page.locator("main")).toBeVisible();
    await expectLayout(page, `${stop.to} on the tour`);
    await bar.getByRole("link", { name: i + 1 < STOPS.length ? "next" : "finish" }).click();
  }
  await expect(page).toHaveURL(/\/judge#built$/);
  await expect(page.getByRole("heading", { name: "how it's built" })).toBeInViewport();
  expect(changes).toEqual([]);
});

test("the tour waits when a judge looks around, and ends when they say so", async ({ page }) => {
  await page.goto("/judge/squad");
  const bar = page.getByRole("navigation", { name: "Judge's tour" });
  await expect(bar).toContainText("6 of 7");
  await page.goto("/focus");
  await expect(bar).toContainText("judge's tour");
  await bar.getByRole("link", { name: "back to it" }).click();
  await expect(page).toHaveURL(/\/judge\/squad$/);
  await bar.getByRole("link", { name: "end the tour" }).click();
  await expect(page).toHaveURL(/\/judge$/);
  await page.goto("/s/ds");
  await expect(page.locator("main")).toBeVisible();
  await expect(bar).toHaveCount(0);
});

test("made-up people are marked as sample data, with nothing to share, report or leave", async ({ page }) => {
  for (const path of ["/judge/squad", "/judge/passport", "/judge/stamps"]) {
    await page.goto(path);
    await expect(page.locator("main").getByText(/^sample data$/i)).toBeVisible();
    for (const name of ["invite", "leave squad", "flex my passport", "change alias"]) await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  }
});

test("the upload replay says it is one, and sorts every question", async ({ page }) => {
  await page.goto("/judge/upload");
  await expect(page.getByText("nothing is uploaded and no AI is asked")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("sorted.", { timeout: 15_000 });
  await expect(page.getByRole("list", { name: "questions found" }).getByRole("listitem")).toHaveCount(14);
  await expect(page.getByRole("status").filter({ hasText: "14 questions found, 70 marks to earn" })).toBeVisible();
  await expectLayout(page, "the replay, done");
});
