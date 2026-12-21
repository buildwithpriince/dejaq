import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { test } from "./test";
import { expectLayout } from "./layout";

// Paper Toss. A real break takes 45 focus minutes to earn, so the focus answers are
// made up here (the rules are tested in tests/focus.test.ts).

const gain = { gained: 0, total: 0, stamps: [] };

async function earnedBreak(page: Page) {
  await page.route("**/api/me", async (r) => {
    const json = await (await r.fetch()).json();
    await r.fulfill({ json: { ...json, focus: { today: 45, sinceBreak: 45 } } });
  });
  await page.route("**/api/focus/*", (r) =>
    r.fulfill({ json: { id: "a".repeat(32), kind: "break", startedAt: Date.now(), elapsedMs: 0, countedMs: 0, sinceBreak: 0, capped: false, aura: gain } }),
  );
}

async function expectClean(page: Page, where: string) {
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  const size = await page.evaluate(() => ({ x: document.documentElement.scrollWidth - window.innerWidth, y: document.documentElement.scrollHeight - window.innerHeight }));
  expect(size.x, `${where} sideways`).toBeLessThanOrEqual(0);
  expect(size.y, `${where} fits one screen`).toBeLessThanOrEqual(0);
  await expectLayout(page, where);
}

/** The end button is tall enough and clear of Embarko's badge (98×36, bottom-left). */
async function expectTappable(page: Page) {
  const box = (await page.getByRole("button", { name: "end break, lock back in" }).boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height - 48);
}

async function flick(page: Page) {
  const box = (await page.getByRole("application").boundingBox())!;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + box.height * 0.86);
  await page.mouse.down();
  await page.mouse.move(x, box.y + box.height * 0.4, { steps: 4 });
  await page.mouse.up();
}

test("break: locked until earned", async ({ page }) => {
  await page.goto("/break");
  await expect(page.getByText("45 more focus min and the bin opens")).toBeVisible();
  await expect(page.getByRole("link", { name: "go lock in" })).toBeVisible();
  await expect(page.getByRole("application")).toHaveCount(0);
  await expectClean(page, "locked");
});

test("break: flick and keyboard both throw, and 15 minutes is a hard stop", async ({ page }) => {
  await page.clock.install();
  await earnedBreak(page);
  await page.goto("/break");
  await page.getByRole("button", { name: "start 15 min break" }).click();
  await expect(page.getByText(/break · (15:00|14:5\d) left/)).toBeVisible();
  await expectClean(page, "game");
  await expectTappable(page);

  const said = page.getByRole("status");
  await expect(said).toHaveText("drag up to throw");
  await flick(page);
  await page.clock.runFor(2500);
  await expect(said).toHaveText(/it's in|short|fan|wide/);
  await page.getByRole("application").press("ArrowRight");
  await page.getByRole("application").press("Space");
  await page.clock.runFor(2500);
  await expect(said).toHaveText(/it's in|short|fan|wide/);

  // a trackpad: a slow drag that stops before letting go
  await page.clock.runFor(1000);
  const board = (await page.getByRole("application").boundingBox())!;
  const x = board.x + board.width / 2;
  await page.mouse.move(x, board.y + board.height * 0.86);
  await page.mouse.down();
  await page.mouse.move(x, board.y + board.height * 0.4, { steps: 10 });
  await page.clock.runFor(600);
  await page.mouse.up();
  await page.clock.runFor(300);
  await expect(said).not.toHaveText("drag up to throw");
  await page.clock.runFor(2500);

  await page.clock.fastForward(15 * 60_000);
  await page.clock.runFor(2000);
  await expect(page.getByRole("alert")).toHaveText("break's over, lock back in");
  await expect(said).toHaveText("the bin is closed");
  await flick(page);
  await page.clock.runFor(2500);
  await expect(said).toHaveText("the bin is closed");
  await expectClean(page, "over");
  await expectTappable(page);
  await page.getByRole("button", { name: "end break, lock back in" }).click();
  await expect(page).toHaveURL(/\/focus$/);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("break: reduced motion lands at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await earnedBreak(page);
  await page.goto("/break");
  await page.getByRole("button", { name: "start 15 min break" }).click();
  await page.getByRole("application").press("Space");
  await expect(page.getByRole("status")).toHaveText(/it's in|short|fan|wide/, { timeout: 500 });
});
