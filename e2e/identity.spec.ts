import AxeBuilder from "@axe-core/playwright";
import { expect, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { test } from "./test";
import { expectLayout } from "./layout";

const LOCAL = /localhost|127\.0\.0\.1/.test(process.env.E2E_BASE_URL ?? "localhost");
const ALIAS = /^[A-Za-z0-9_]{3,20}$/;

async function expectClean(page: Page, where: string) {
  await page.waitForTimeout(1600); // entrances
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), where).toBeLessThanOrEqual(0);
  await expectLayout(page, where);
}

const unique = () => `t_${Math.random().toString(36).slice(2, 12)}`;

/** A second phone, on its own network (local only: the live proxies ignore a made-up address). */
async function phone(browser: Browser, options: BrowserContextOptions) {
  const part = () => 1 + Math.floor(Math.random() * 250);
  const context = await browser.newContext({
    ...options,
    ...(LOCAL ? { extraHTTPHeaders: { "X-Forwarded-For": `10.${part()}.${part()}.9, 10.0.0.1` } } : {}),
  });
  return { context, page: await context.newPage() };
}

test("alias: roll, steal, type, save, and see it again", async ({ page, isMobile }) => {
  await page.goto(isMobile ? "/passport" : "/");
  await page.getByRole("link", { name: isMobile ? "pick an alias" : "pick your alias" }).click();
  const input = page.getByLabel("Alias");
  const first = await input.inputValue();
  expect(first).toMatch(ALIAS);
  await page.getByRole("button", { name: "Roll one for me" }).click();
  await page.waitForTimeout(700);
  expect(await input.inputValue()).not.toBe(first);
  expect(await input.inputValue()).toMatch(ALIAS);

  const steal = page.getByRole("button", { name: /_\d\d$/ }).first();
  const name = await steal.innerText();
  await steal.click();
  await expect(input).toHaveValue(name);

  const alias = unique();
  await input.fill(`${alias.slice(0, 2)}<b> ${alias.slice(2)}`); // cleaned while typing
  expect(await input.inputValue()).toMatch(ALIAS);
  await input.fill(alias);
  await page.getByRole("button", { name: "that's me" }).click();
  await expect(page).toHaveURL(isMobile ? /\/passport$/ : /\/$/);
  if (!isMobile) await page.getByRole("link", { name: alias }).click();
  await page.getByRole("link", { name: "change alias" }).click();
  await expect(input).toHaveValue(alias); // changing it starts from the one you have
});

test("alias: says what is wrong, and the real-name switch is off until you turn it on", async ({ page }) => {
  await page.goto("/start");
  const input = page.getByLabel("Alias");
  const save = page.getByRole("button", { name: "that's me" });
  await input.fill("ab");
  await save.click();
  await expect(page.getByRole("status")).toContainText("3 to 20 characters");
  await input.fill("b1tch_07");
  await save.click();
  await expect(page.getByRole("status")).toContainText("won't fly");

  const real = page.getByRole("switch", { name: /use my real name/ });
  await expect(real).toHaveAttribute("aria-checked", "false");
  await real.click();
  await expect(real).toHaveAttribute("aria-checked", "true");
  await expect(real).toContainText("your squad will see this name");
  await expect(page.getByLabel("Your name")).toBeFocused();
  await expectClean(page, "real name on");
  await page.getByRole("button", { name: "skip" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("invite: a friend on another phone opens the link, does the three steps, and it counts", async ({ browser, page, contextOptions }) => {
  test.skip(!LOCAL, "counts a real invite; on the live site this is the two-phone check");
  await page.goto("/unlock");
  await expect(page.getByRole("heading", { name: "bring 2 friends." })).toBeVisible();
  const link = /\/i\/[A-Z2-7]{10}/.exec(await page.locator("main").innerText())![0];
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "that's your own link." })).toBeVisible();

  const friend = await phone(browser, contextOptions);
  const f = friend.page;
  await f.goto(link);
  await expect(f.getByRole("heading", { name: "your friend saved you a seat." })).toBeVisible();
  await expectClean(f, "invited");
  await f.reload(); // the same device, still welcome
  await f.getByRole("link", { name: "pick your alias" }).click();
  await expect(f.getByText(/step 1 \/ 3/i)).toBeVisible();
  await f.getByLabel("Alias").fill(unique());
  await f.getByRole("button", { name: "that's me" }).click();
  await expect(f).toHaveURL(/\/s\/ds$/);
  const strip = f.getByRole("complementary", { name: "Your invite" });
  await expect(strip).toContainText("3 practice questions to go");
  await expectClean(f, "strip");

  await page.goto("/unlock");
  await expect(page.getByText("1 friend opened your link and isn't done yet.")).toBeVisible();

  await strip.getByRole("link", { name: "practise" }).click();
  for (const left of ["2 practice questions", "1 practice question", "that counted for your friend"]) {
    await f.getByRole("button", { name: "show key points" }).click();
    await f.getByRole("button", { name: "kinda" }).click();
    await expect(strip).toContainText(left);
  }
  await friend.context.close();

  await page.reload();
  await expect(page.getByRole("heading", { name: "1 in. 1 to go." })).toBeVisible();
  await page.getByText("what counts?").click();
  await expectClean(page, "unlock, one in");
});

test("invite: someone who already used déjà q is told it doesn't count", async ({ browser, page, contextOptions }) => {
  await page.goto("/unlock");
  await expect(page.getByRole("button", { name: "send my link" })).toBeVisible();
  const link = /\/i\/[A-Z2-7]{10}/.exec(await page.locator("main").innerText())![0];
  const other = await phone(browser, contextOptions);
  await other.page.goto("/unlock");
  await expect(other.page.getByRole("button", { name: "send my link" })).toBeVisible();
  await other.page.goto(link);
  await expect(other.page.getByRole("heading", { name: "you're already in." })).toBeVisible();
  await other.context.close();
});

// No locked subject has papers yet, so the answers are made up here. The server side of
// this is tested with a real file in tests/identity.test.ts.
test("unlock: an earned unlock opens a subject that has papers, and only that", async ({ page }) => {
  let mine: string[] = [];
  await page.route("**/api/me", async (r) => {
    const json = await (await r.fetch()).json();
    await r.fulfill({ json: { ...json, invites: { counted: 2, pending: 0 }, unlocksAvailable: mine.length ? 0 : 1, unlocked: mine } });
  });
  await page.route("**/api/subjects", async (r) => {
    const json = await (await r.fetch()).json();
    Object.assign(json.subjects.find((s: { code: string }) => s.code === "cm"), { papers: 3, status: mine.length ? "open" : "locked" });
    await r.fulfill({ json });
  });
  await page.route("**/api/unlocks", async (r) => {
    expect(r.request().postDataJSON()).toEqual({ subject: "cm" });
    mine = ["cm"];
    await r.fulfill({ json: { unlocked: mine, unlocksAvailable: 0 } });
  });
  await page.goto("/unlock");
  await expect(page.getByRole("heading", { name: "1 unlock ready." })).toBeVisible();
  await expect(page.getByRole("button", { name: /^declassify/ })).toHaveCount(1);
  await expect(page.getByText("papers landing soon")).toHaveCount(2);
  await expectClean(page, "unlock ready");
  await page.getByRole("button", { name: "declassify Combinatorial Methods" }).click();
  await expect(page.getByRole("link", { name: "open the radar" })).toHaveAttribute("href", "/s/cm");
  await expect(page.getByRole("button", { name: /^declassify/ })).toHaveCount(0);
});

test("privacy: deleting asks first, then the alias, the practice and the session are gone", async ({ page, context, isMobile }) => {
  await page.goto("/start");
  const alias = unique();
  await page.getByLabel("Alias").fill(alias);
  await page.getByRole("button", { name: "that's me" }).click();
  await expect(page).toHaveURL(/\/$/);
  if (!isMobile) await expect(page.getByRole("link", { name: alias })).toBeVisible();
  await page.goto("/s/ds/practice");
  await page.getByRole("button", { name: "show key points" }).click();
  await page.getByRole("button", { name: "nailed it" }).click();
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1");

  await page.goto("/privacy");
  await page.getByRole("button", { name: "delete my data" }).click();
  await page.getByRole("button", { name: "keep it" }).click();
  await page.getByRole("button", { name: "delete my data" }).click();
  await expectClean(page, "are you sure");
  await page.getByRole("button", { name: "yes, delete it all" }).click();
  await expect(page.getByRole("heading", { name: "gone." })).toBeVisible();
  expect((await context.cookies()).filter((c) => c.name.endsWith("dq_sid"))).toEqual([]);

  await page.locator("section").getByRole("link", { name: "back to home", exact: true }).click();
  if (isMobile) await page.goto("/passport");
  await expect(page.getByRole("link", { name: isMobile ? "pick an alias" : "pick your alias" })).toBeVisible();
  await page.goto("/s/ds/practice");
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "0");
});

test("privacy: with nothing stored, deleting makes no session", async ({ page, context }) => {
  await page.goto("/privacy");
  await page.getByRole("button", { name: "delete my data" }).click();
  await page.getByRole("button", { name: "yes, delete it all" }).click();
  await expect(page.getByText("The server had nothing on you.")).toBeVisible();
  expect(await context.cookies()).toEqual([]);
});
