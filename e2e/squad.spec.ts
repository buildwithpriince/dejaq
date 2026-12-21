import AxeBuilder from "@axe-core/playwright";
import { expect, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { test } from "./test";
import { expectLayout } from "./layout";

// Focus, squad, aura and passport (Phase 6). Makes squads, so it never runs on the live site.
test.skip(!/localhost|127\.0\.0\.1/.test(process.env.E2E_BASE_URL ?? "localhost"), "writes squads: local only");

const DISCLAIMER = "patterns from past papers, not a prediction. study the full syllabus.";
const unique = () => `t_${Math.random().toString(36).slice(2, 12)}`;

async function expectClean(page: Page, where: string) {
  await page.waitForTimeout(1600); // entrances
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), where).toBeLessThanOrEqual(0);
  await expectLayout(page, where);
}

async function phone(browser: Browser, options: BrowserContextOptions) {
  const part = () => 1 + Math.floor(Math.random() * 250);
  const context = await browser.newContext({ ...options, extraHTTPHeaders: { "X-Forwarded-For": `10.${part()}.${part()}.9, 10.0.0.1` } });
  return { context, page: await context.newPage() };
}

async function pickAlias(page: Page) {
  const alias = unique();
  await page.getByLabel("Alias").fill(alias);
  await page.getByRole("button", { name: "that's me" }).click();
  // Leaving before the save is back would cancel it.
  await expect(page).not.toHaveURL(/\/start/);
  return alias;
}

test("squad: two phones see each other, then the creator removes one", async ({ browser, page, contextOptions }) => {
  test.setTimeout(90_000);
  page.on("dialog", (d) => void d.accept());
  await page.goto("/squad");
  await page.getByRole("link", { name: "pick your alias" }).click();
  const boss = await pickAlias(page);
  await expect(page).toHaveURL(/\/squad$/);
  await expectClean(page, "no squad");

  await page.getByLabel("start a squad").fill("x");
  await page.getByRole("button", { name: "open the terminal" }).click();
  await expect(page.getByText("3 to 24 characters")).toBeVisible();
  await page.getByLabel("start a squad").fill("the backbenchers");
  await page.getByRole("button", { name: "open the terminal" }).click();
  await expect(page.getByRole("heading", { name: "the backbenchers." })).toBeVisible();
  const code = /TERMINAL ([A-Z2-7]{8})/i.exec(await page.getByText(/TERMINAL [A-Z2-7]{8}/i).innerText())![1]!.toUpperCase();

  // the friend opens the link without an alias and comes back to it after picking one
  const friend = await phone(browser, contextOptions);
  const f = friend.page;
  await f.goto(`/squad/join/${code}`);
  await expect(f.getByRole("heading", { name: "your squad is boarding." })).toBeVisible();
  await f.getByRole("link", { name: "pick your alias" }).click();
  const mate = await pickAlias(f);
  await f.getByRole("button", { name: `join as ${mate}` }).click();
  await expect(f.getByRole("row", { name: new RegExp(boss) })).toContainText("LANDED");

  // the friend locks in: the other phone shows it within one poll
  await f.goto("/s/ds");
  await f.getByRole("button", { name: /add to mine/ }).click();
  await expect(f.getByRole("button", { name: /take off list/ })).toBeVisible(); // saved: leaving before that cancels it
  await f.goto("/squad");
  await f.getByRole("link", { name: "board the session" }).click();
  await f.getByRole("radio", { name: "DS" }).check();
  await f.getByRole("button", { name: "lock in" }).click();
  await expect(f.getByRole("heading", { name: "locked in." })).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(mate) })).toContainText(/DS.*BOARDING/, { timeout: 17_000 });
  await expect(page.getByText("1 LIVE")).toBeVisible();

  // the timer keeps running on other screens, and after a reload
  await f.goto("/s/ds");
  await expect(f.getByRole("link", { name: /^0:00:\d\d$/ })).toBeVisible();
  await f.getByRole("link", { name: /^0:00:\d\d$/ }).click();
  await f.getByRole("button", { name: "I'm done" }).click();
  await expect(f.getByRole("heading", { name: "lock in." })).toBeVisible();

  await page.getByRole("button", { name: "this week" }).click();
  await expect(page.getByRole("button", { name: "this week" })).toHaveAttribute("aria-pressed", "true");
  await page.getByText("squad settings").click();
  await expectClean(page, "terminal");

  await page.getByRole("button", { name: `report ${mate}` }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("it's offensive").check();
  await expectClean(page, "report");
  await sheet.getByRole("button", { name: "send it" }).click();
  await expect(sheet.getByText("a human looks at every one")).toBeVisible();
  await sheet.getByRole("button", { name: "back to it" }).click();

  await f.goto("/squad");
  await expect(f.getByRole("row", { name: new RegExp(mate) })).toBeVisible();
  await page.getByRole("button", { name: `remove ${mate}` }).click();
  await expect(page.getByRole("row", { name: new RegExp(mate) })).toHaveCount(0);
  await expect(page.getByText(`TERMINAL ${code}`)).toHaveCount(0); // the old link is dead
  await expect(f.getByText("you're not in this squad anymore.")).toBeVisible({ timeout: 17_000 });
  await f.goto(`/squad/join/${code}`);
  await f.getByRole("button", { name: /join as/ }).click();
  await expect(f.getByText("no squad has that code")).toBeVisible();
  await friend.context.close();

  await page.getByRole("button", { name: "leave squad" }).click();
  await expect(page.getByRole("heading", { name: "nobody studies alone." })).toBeVisible();
});

test("focus: phone-down is black, counts, and two taps leave it", async ({ page }) => {
  await page.goto("/focus");
  await page.getByRole("button", { name: "phone-down" }).click();
  const dark = page.getByRole("dialog", { name: "Phone-down mode" });
  await expect(dark).toBeVisible();
  await expect(dark).toHaveCSS("background-color", "rgb(0, 0, 0)");
  await expect(dark.getByRole("img", { name: "0 minutes locked in" })).toBeVisible();
  await expectClean(page, "phone down");
  await dark.click({ position: { x: 60, y: 60 } });
  await page.waitForTimeout(800);
  await expect(dark).toBeVisible(); // one tap is an accident
  await dark.dblclick({ position: { x: 60, y: 60 } });
  await expect(dark).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "locked in." })).toBeVisible();
  await expectClean(page, "locked in");
  await page.getByRole("button", { name: "I'm done" }).click();
  await expect(page.getByRole("button", { name: "lock in" })).toBeVisible();
});

test("focus: says so when the phone won't stay awake", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "wakeLock", { value: { request: () => Promise.reject(new DOMException("no", "NotAllowedError")) } });
  });
  await page.goto("/focus");
  await page.getByRole("button", { name: "phone-down" }).click();
  await expect(page.getByText("keep this screen open: locking your phone pauses the timer")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape"); // the first one can be taken by fullscreen
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("aura: a rated question pops, and shows on the PC home and in the passport", async ({ page, isMobile }) => {
  await page.goto("/start");
  const alias = await pickAlias(page);
  await page.goto("/s/ds/practice");
  await page.getByRole("button", { name: "flag this" }).click();
  await page.getByRole("dialog").getByLabel("the key points are wrong").check();
  await page.getByRole("button", { name: "send it" }).click();
  await page.getByRole("button", { name: "back to it" }).click();
  await page.getByRole("button", { name: "show key points" }).click();
  await page.getByRole("button", { name: "kinda" }).click();
  await expect(page.getByText("+5 aura")).toBeVisible();

  await page.goto("/");
  await page.getByRole("link", { name: isMobile ? "passport" : `${alias} · 5` }).last().click();
  await expect(page.getByRole("heading", { name: "your study passport" })).toBeAttached();
  const cover = page.getByRole("button", { name: "Open passport" });
  if (await cover.count()) {
    await expect(page.getByText("tap the cover to open")).toBeVisible();
    await expectClean(page, "passport closed");
    await cover.click();
  }
  await expect(page.getByText(`welcome back, ${alias}`)).toBeVisible();
  await expect(page.getByText(/^DJQ-\d{4}$/)).toBeVisible();
  await expectClean(page, "passport open");

  await page.getByRole("link", { name: "see my stamps" }).click();
  await expect(page.getByText("0 of 7", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "flex my passport" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(DISCLAIMER)).toBeVisible();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "save image" }).click();
  const buf = Buffer.concat(await (await (await download).createReadStream()).toArray());
  expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([1080, 1920]);
});

// Earning these takes days, so the answer is made up here. The rules are tested in tests/focus.test.ts.
test("passport: every stamp inked, and a new tier is a moment", async ({ page }) => {
  const stamps = ["LOCKED_IN", "LORE_KEEPER", "NOT_COOKED", "TOUCH_GRASS", "SIDE_QUEST_HERO", "LEGEND", "MAIN_CHARACTER"];
  await page.addInitScript(() => localStorage.setItem("dq-aura", "3900"));
  await page.route("**/api/me", async (r) => {
    const json = await (await r.fetch()).json();
    await r.fulfill({ json: { ...json, alias: "chai_and_code", aura: { total: 4525, week: 625 }, stamps: stamps.map((stamp) => ({ stamp, earnedAt: Date.UTC(2026, 11, 9) })) } });
  });
  await page.goto("/passport/stamps");
  const tier = page.getByRole("dialog", { name: "new tier just dropped." });
  await expect(tier).toContainText("final boss");
  await expectClean(page, "tier up");
  await tier.getByRole("button", { name: "flex it" }).click();
  await expect(page.getByRole("dialog").getByText(DISCLAIMER)).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("09 Dec 2026")).toHaveCount(7);
  await expectClean(page, "all stamps");
  await page.getByRole("button", { name: "flex my passport" }).click();
  await expectClean(page, "passport card");
});

test("mock: the score goes in once and says what it brought", async ({ page }) => {
  await page.goto("/s/ds/mock");
  await page.getByRole("button", { name: /^lock in/ }).click();
  await expect(page.getByRole("button", { name: "done, mark it" })).toBeVisible();
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "done, mark it" }).click();
  await page.getByRole("button", { name: /see my score/ }).click();
  await expect(page.getByText("done in under 10 minutes, so no aura for this one")).toBeVisible();
  await page.reload();
  await expect(page.getByText("done in under 10 minutes, so no aura for this one")).toBeVisible();
});
