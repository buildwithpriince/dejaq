import { expect, type Page } from "@playwright/test";
import { test } from "./test";
import { expectLayout } from "./layout";

// Where can I go from here? The same four places on every page: a dock on phones,
// the top row on a PC.

const main = (page: Page) => page.getByRole("navigation", { name: "Main" });
const PLACES = ["subjects", "focus", "squad", "passport"];

test("every page leads to the four places, and shows which one you are in", async ({ page }) => {
  for (const [path, place] of [["/s/ds", "subjects"], ["/s/ds/mock", "subjects"], ["/upload", "subjects"], ["/unlock", "subjects"], ["/focus", "focus"], ["/break", "focus"], ["/squad", "squad"], ["/passport", "passport"], ["/passport/stamps", "passport"], ["/account", "passport"]] as const) {
    await page.goto(path);
    await expect(main(page).getByRole("link"), path).toHaveText(PLACES);
    await expect(main(page).locator("[aria-current]"), path).toHaveText([place]);
    for (const link of await main(page).getByRole("link").all()) await expect(link, path).toBeInViewport({ ratio: 1 });
  }
});

test("one tap from a scrolled page to the top of the next, and back to the subjects", async ({ page }) => {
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
  await main(page).getByRole("link", { name: "subjects" }).click();
  await expect(page.getByRole("heading", { name: "pick your subject." })).toBeInViewport();
  await expect(page.getByRole("link", { name: /Data Structures/ })).toBeInViewport();
});

test("pages that are one task have no dock or links in the way", async ({ page }) => {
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

test("phone home: the open subject and its three ways in fit the first screen", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  for (const [way, url] of [["see what repeats", /\/s\/ds$/], ["mock paper", /\/s\/ds\/mock$/], ["practice", /\/s\/ds\/practice$/]] as const) {
    await page.goto("/");
    const link = page.getByRole("link", { name: way });
    await expect(link).toBeInViewport({ ratio: 1 });
    const [l, dock] = [(await link.boundingBox())!, (await main(page).boundingBox())!];
    expect(l.y + l.height, `${way} clear of the dock`).toBeLessThanOrEqual(dock.y);
    await link.click();
    await expect(page).toHaveURL(url);
  }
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
