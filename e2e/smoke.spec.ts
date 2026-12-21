import { expect } from "@playwright/test";
import { test } from "./test";

// The one walk a judge takes, at 390px: home → the example's radar → Wrapped → share card → mock paper.
// It reads only, so it is safe to run against the live site:
//   $env:E2E_BASE_URL="https://dejaq.embarko.app"; npm run smoke
// The app sleeps when idle, so the first page gets a long wait.

const DISCLAIMER = "patterns from past papers, not a prediction. study the full syllabus.";

test("home → DS radar → Wrapped → share card → mock paper", async ({ page }, info) => {
  test.skip(info.project.name !== "390", "one walk, at 390px");
  test.setTimeout(150_000);
  const violations: string[] = [];
  page.on("console", (m) => /Content Security Policy|Refused to/i.test(m.text()) && violations.push(`${m.text()} on ${page.url()}`));
  page.on("pageerror", (e) => violations.push(e.message));

  await page.goto("/", { timeout: 90_000 });
  await expect(page.getByRole("heading", { level: 1, name: "déjà q" })).toBeVisible();
  // A sleeping app can answer with a waiting page of Embarko's: judge ours, once it is awake.
  violations.length = 0;
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "déjà q" })).toBeVisible();

  await page.getByRole("link", { name: "try an example" }).click();
  await expect(page).toHaveURL(/\/s\/ds$/);
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByText(DISCLAIMER).first()).toBeVisible();

  await page.getByRole("link", { name: "PLAY WRAPPED" }).click();
  await expect(page.getByText("Slide 1 of 5")).toBeAttached();
  await page.getByRole("button", { name: /share this slide/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(DISCLAIMER)).toBeVisible();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "save image" }).click();
  const png = Buffer.concat(await (await (await download).createReadStream()).toArray());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
  await dialog.getByRole("button", { name: "Close" }).click();

  await page.goto("/s/ds/mock");
  await expect(page.locator('[data-print="paper"]')).toContainText("60 MARKS");
  await expect(page.getByText(DISCLAIMER).first()).toBeVisible();
  expect(violations).toEqual([]);
});
