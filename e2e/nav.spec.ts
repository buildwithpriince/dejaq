import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { test } from "./test";
import { expectLayout } from "./layout";

// Where can I go from here? The same four places on every page: a bar at the bottom
// on phones, the top row on a PC. And home on phones, which is where it starts.

const main = (page: Page) => page.getByRole("navigation", { name: "Main" });
const FIRST = (isMobile: boolean) => (isMobile ? "home" : "subjects"); // on a PC, home opens with the story

test("every page leads to the four places, and shows which one you are in", async ({ page, isMobile }) => {
  const PLACES = [FIRST(isMobile), "focus", "squad", "passport"];
  for (const [path, at] of [["/s/ds", "subjects"], ["/s/ds/mock", "subjects"], ["/upload", "subjects"], ["/unlock", "subjects"], ["/focus", "focus"], ["/break", "focus"], ["/squad", "squad"], ["/passport", "passport"], ["/passport/stamps", "passport"], ["/account", "passport"]] as const) {
    const place = at === "subjects" ? FIRST(isMobile) : at;
    await page.goto(path);
    await expect(main(page).getByRole("link"), path).toHaveText(PLACES);
    await expect(main(page).locator("[aria-current]"), path).toHaveText([place]);
    for (const link of await main(page).getByRole("link").all()) await expect(link, path).toBeInViewport({ ratio: 1 });
  }
});

test("one tap from a scrolled page to the top of the next, and back home", async ({ page, isMobile }) => {
  await page.goto("/s/ds");
  await expect(page.getByRole("table")).toBeVisible();
  await page.evaluate(() => scrollTo(0, 500));
  await main(page).getByRole("link", { name: "passport" }).click();
  await expect(page).toHaveURL(/\/passport$/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  for (const place of ["squad", "focus"]) {
    await main(page).getByRole("link", { name: place }).click();
    await expect(page).toHaveURL(new RegExp(`/${place}$`));
  }
  await main(page).getByRole("link", { name: FIRST(isMobile) }).click();
  await expect(page.getByRole("heading", { name: isMobile ? "seen this q before?" : "pick your subject." })).toBeInViewport();
  await expect(page.getByRole("link", { name: /an example/ })).toBeInViewport();
});

test("pages that are one task have no bar or links in the way", async ({ page }) => {
  for (const path of ["/start", "/s/ds/wrapped"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(main(page), path).toHaveCount(0);
  }
  await page.goto("/s/ds/mock");
  await page.getByRole("button", { name: /lock in/ }).click();
  await expect(page.getByRole("button", { name: "done, mark it" })).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) < 1024) await expect(main(page)).toBeHidden();
});

test("phone home: a first visit has one thing to do, and all of it fits the first screen", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "seen this q before?" })).toBeInViewport({ ratio: 1 });
  expect(await page.locator("main").textContent()).not.toMatch(/data structures|msu|baroda/i); // it is for students anywhere
  const bar = (await main(page).boundingBox())!;
  for (const [name, url] of [["add my papers", /\/(account\?next=\/subjects|upload)$/], ["no papers on you? try an example", /\/s\/ds$/]] as const) {
    const link = page.getByRole("link", { name });
    await expect(link).toBeInViewport({ ratio: 1 });
    const l = (await link.boundingBox())!;
    expect(l.y + l.height, `${name}: clear of the bar`).toBeLessThanOrEqual(bar.y);
    await link.click();
    await expect(page).toHaveURL(url);
    await page.goBack();
  }
});

const STUDENTS = { topics: 5, students: 1 };
/** Someone who is logged in, with these subjects. The real thing is in own.spec.ts. */
async function withSubjects(page: Page, mine: { code: string; name: string; papers: number }[] | null) {
  await page.route("**/api/subjects", async (r) => {
    const json = await (await r.fetch()).json();
    json.subjects[0].started = true; // Data Structures
    await r.fulfill({ json: { ...json, accounts: true, signedIn: true } });
  });
  await page.route("**/api/my/subjects", (r) =>
    mine ? r.fulfill({ json: { ready: true, mine: mine.map((s) => ({ ...s, ...STUDENTS })), course: [] } }) : r.fulfill({ status: 503, json: {} }),
  );
  await page.route("**/api/my/subjects/*", (r) => r.fulfill({ status: 503, json: {} }));
}

test("phone home: subjects are a stack of cards, and a tap brings one out", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  await withSubjects(page, [
    { code: "myaaaaaaaaaa", name: "Organic chemistry", papers: 0 },
    { code: "mybbbbbbbbbb", name: "Constitutional Law and the Philosophy of Human Rights in India", papers: 4 },
  ]);
  await page.goto("/");
  const cards = page.getByRole("article");
  await expect(cards).toHaveCount(3);
  await expect(page.getByRole("link", { name: "add a paper" })).toHaveAttribute("href", "/s/myaaaaaaaaaa/add");
  await expectLayout(page, "an empty subject is out");

  await page.getByRole("button", { name: "Data Structures, 4 papers" }).click();
  await expect(page.getByText("10 questions keep coming back")).toBeVisible();
  const bar = (await main(page).boundingBox())!;
  for (const [way, to] of [["see what repeats", ""], ["mock paper", "/mock"], ["practice", "/practice"]] as const) {
    const link = page.getByRole("link", { name: way });
    await expect(link).toHaveAttribute("href", `/s/ds${to}`);
    await expect(link).toBeInViewport({ ratio: 1 });
    const l = (await link.boundingBox())!;
    expect(l.y + l.height, `${way}: clear of the bar`).toBeLessThanOrEqual(bar.y);
  }
  for (const card of await cards.getByRole("button").all()) await expect(card).toBeInViewport({ ratio: 1 });
  await expectLayout(page, "three cards");
  await page.getByRole("button", { name: /^Constitutional Law/ }).click();
  await expect(page.getByText("Open it to see what repeats.")).toBeVisible();
  await expect(page.getByRole("link", { name: "practice" })).toHaveCount(1);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

  await page.getByRole("link", { name: "see what repeats" }).click();
  await main(page).getByRole("link", { name: "home" }).click();
  await expect(page.getByRole("button", { name: /^Constitutional Law/ })).toHaveAttribute("aria-expanded", "true"); // still out
});

test("home says so when your subjects don't load, and tries again", async ({ page }) => {
  await withSubjects(page, null);
  await page.goto("/");
  await expect(page.getByText("your subjects didn't load.")).toBeAttached();
  await expectLayout(page, "not loaded");
  await page.unroute("**/api/my/subjects");
  await withSubjects(page, [{ code: "myaaaaaaaaaa", name: "Organic chemistry", papers: 2 }]);
  await page.getByRole("button", { name: "try again" }).click();
  await expect(page.getByText(/Organic chemistry/).first()).toBeAttached();
  await expect(page.getByText("your subjects didn't load.")).toHaveCount(0);
});

test("phone subject: all four tabs fit and stay in reach while you scroll", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  await page.goto("/s/ds");
  const tabs = page.getByRole("navigation", { name: "DS sections" });
  await expect(tabs.getByRole("link")).toHaveText(["radar", "repeats", "mock", "practice"]);
  expect(await tabs.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await page.evaluate(() => scrollTo(0, 600));
  for (const tab of await tabs.getByRole("link").all()) await expect(tab).toBeInViewport({ ratio: 1 });
  await expectLayout(page, "scrolled radar");
});
