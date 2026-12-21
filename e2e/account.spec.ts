import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { test } from "./test";
import { expectLayout } from "./layout";

// Google and Supabase are played by e2e/fake-supabase.mjs, so this is for a local server only.
const LOCAL = /localhost|127\.0\.0\.1/.test(process.env.E2E_BASE_URL ?? "localhost");
test.skip(!LOCAL, "needs the stand-in for Google");

const unique = () => `s_${Math.random().toString(36).slice(2, 12)}`;

async function expectClean(page: Page, where: string) {
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  await expectLayout(page, where);
}

/** Through "Google": the stand-in asks for an email and nothing else. */
async function google(page: Page, email: string) {
  await page.getByRole("button", { name: "continue with Google" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "continue" }).click();
}
async function pickCollege(page: Page, typed: string, name: RegExp) {
  await page.getByRole("searchbox", { name: "university or college" }).fill(typed);
  await page.getByRole("button", { name }).click();
}

test("log in, fill in the page, log out, and find everything again", async ({ page, context, isMobile }) => {
  const [email, alias] = [`${unique()}@example.test`, unique()];
  await page.goto("/start");
  await page.getByLabel("Alias").fill(alias);
  await page.getByRole("button", { name: "that's me" }).click();
  await expect(page).toHaveURL(/\/$/);
  if (!isMobile) await expect(page.getByRole("link", { name: alias })).toBeVisible();

  await page.goto("/passport");
  await page.getByRole("link", { name: "log in" }).click();
  await expect(page.getByRole("heading", { name: "one login, all your devices." })).toBeVisible();
  await expectClean(page, "before the login");
  await google(page, email);

  await expect(page.getByRole("heading", { name: "you're in. what do you study?" })).toBeVisible();
  expect((await context.cookies()).map((c) => [c.name, c.httpOnly])).toEqual([["dq_sid", true]]); // the login cookie is gone
  await expect(page.getByLabel("alias", { exact: true })).toHaveValue(alias);
  await expectClean(page, "empty form");
  const save = page.getByRole("button", { name: "that's me" });
  await save.click();
  await expect(page.getByText("pick your college, or add it.")).toBeVisible();
  await page.getByRole("searchbox", { name: "university or college" }).fill("msu");
  await expect(page.getByRole("button", { name: /Sayajirao/ })).toBeVisible();
  await expectClean(page, "search results");
  await page.getByRole("button", { name: /Sayajirao/ }).click();
  await page.getByLabel("course").selectOption("B.E. / B.Tech");
  await page.getByLabel("branch or main subject").selectOption("Civil");
  await page.getByLabel("semester").selectOption("5");
  await page.getByLabel("phone number, only if you want").fill("12");
  await save.click();
  await expect(page.getByText("that phone number doesn't look right")).toBeVisible();
  await expectClean(page, "filled in, with a problem");
  await page.getByLabel("phone number, only if you want").fill("");
  await save.click();
  await expect(page).toHaveURL((url) => url.pathname === "/passport");

  await page.getByRole("link", { name: "my account" }).click();
  await expect(page.getByLabel("semester")).toHaveValue("5");
  await expect(page.getByLabel("branch or main subject")).toHaveValue("Civil");
  await page.getByRole("button", { name: "log out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/passport");
  await expect(page.getByText(alias)).toHaveCount(0);

  await page.getByRole("link", { name: "log in" }).click();
  await google(page, email);
  await expect(page).toHaveURL((url) => url.pathname === "/passport"); // the page is filled in, so it isn't asked again
  await page.goto("/start");
  await expect(page.getByLabel("Alias")).toHaveValue(alias);
});

test("a college that belongs to a university, one that is autonomous, and one that isn't listed", async ({ page }) => {
  await page.goto("/account?next=/upload");
  await google(page, `${unique()}@example.test`);
  await pickCollege(page, "sardar eng", /Sardar Patel/);
  await expect(page.getByRole("radio", { name: "Gujarat Technological University" })).toBeChecked();
  await page.getByText("my college itself").click();
  await expect(page.getByRole("radio", { name: /my college itself/ })).toBeChecked();
  await expectClean(page, "autonomous");

  await page.getByRole("button", { name: "change: university or college" }).click();
  const name = `Riverside College ${unique()}`;
  await page.getByRole("searchbox", { name: "university or college" }).fill(name);
  await page.getByRole("button", { name: "not listed? add yours" }).click();
  await expect(page.getByLabel("college, full name")).toHaveValue(name);
  await page.getByLabel("city").fill("Bharuch");
  await expectClean(page, "add a college");
  await page.getByRole("button", { name: "add it" }).click();
  await expect(page.getByRole("button", { name: "change: university or college" })).toBeVisible();
  await page.getByRole("searchbox", { name: "which university?" }).fill("gtu");
  await page.getByRole("button", { name: /Gujarat Technological/ }).click();

  await page.getByLabel("course").selectOption("not listed");
  await page.getByLabel("Your course", { exact: true }).fill("B.Voc");
  await page.getByLabel("semester").selectOption("2");
  await expectClean(page, "a course that isn't listed");
  await page.getByRole("button", { name: "that's me" }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/upload");

  await page.goto("/account");
  await expect(page.getByLabel("Your course", { exact: true })).toHaveValue("B.Voc");
  await expect(page.getByText("Gujarat Technological University").first()).toBeVisible();
});

test("stopping at Google says so, and a made-up way back goes nowhere", async ({ page }) => {
  await page.goto("/account");
  await page.getByRole("button", { name: "continue with Google" }).click();
  await page.getByRole("button", { name: "cancel" }).click();
  await expect(page.getByText("you stopped at Google. nothing changed.")).toBeVisible();
  await page.goto("/account?login=constructor"); // not one of ours: no message, and the page still opens
  await expect(page.getByRole("button", { name: "continue with Google" })).toBeVisible();
  await page.goto("/api/auth/callback?state=abc&code=11111111-1111-1111-1111-111111111111");
  await expect(page.getByText("that login took too long or began in another tab. try again.")).toBeVisible();
});

test("deleting the account ends the login", async ({ page }) => {
  const email = `${unique()}@example.test`;
  await page.goto("/account");
  await google(page, email);
  await pickCollege(page, "msu", /Sayajirao/);
  await page.getByRole("link", { name: "delete my account" }).click();
  await page.getByRole("button", { name: "delete my data" }).click();
  await page.getByRole("button", { name: "yes, delete it all" }).click();
  await expect(page.getByRole("heading", { name: "gone." })).toBeVisible();
  await page.goto("/account");
  await expect(page.getByRole("button", { name: "continue with Google" })).toBeVisible();
});

test("with accounts down, the page says so and the app carries on", async ({ page }) => {
  await page.route("**/api/account", (r) => r.fulfill({ status: 503, json: { error: "accounts can't be reached" } }));
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "accounts are on a break." })).toBeVisible();
  await expectClean(page, "accounts down");
  await page.goto("/s/ds");
  await expect(page.getByRole("table")).toBeVisible();
});
