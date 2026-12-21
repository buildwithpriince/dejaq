// The first-visit review (21 Dec): what a new student sees must say what a page is for, a running
// timer must stay in sight, a failed load must offer a retry, and every page names itself.

import { expect } from "@playwright/test";
import { test } from "./test";

test.skip(/^https:/.test(process.env.E2E_BASE_URL ?? ""), "needs the stand-ins");

test("add my papers: the login says why, and the way ahead is counted", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the phone's first screen has the button");
  await page.goto("/");
  await page.getByRole("link", { name: "add my papers" }).click();
  await expect(page.getByRole("heading", { name: "log in to add your papers." })).toBeVisible();
  await expect(page.getByText("step 1 of 3 · your course")).toBeVisible();
  // asked without a reason to add papers, the page is the plain one
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "one login, all your devices." })).toBeVisible();
});

test("every page names itself in the browser tab", async ({ page }) => {
  const titles: [string, RegExp][] = [
    ["/focus", /^lock in · déjà q$/],
    ["/squad", /^squad · déjà q$/],
    ["/passport", /^passport · déjà q$/],
    ["/privacy", /^privacy · déjà q$/],
    ["/s/ds", /^Data Structures · radar · déjà q$/],
    ["/s/ds/repeats", /^Data Structures · repeat offenders · déjà q$/],
    ["/s/ds/practice", /^Data Structures · practice · déjà q$/],
    ["/s/ds/wrapped", /^wrapped · déjà q$/],
  ];
  for (const [path, title] of titles) {
    await page.goto(path);
    await expect(page, path).toHaveTitle(title);
  }
});

test("phone subject pages say what each tab is for", async ({ page, isMobile }) => {
  test.skip(!isMobile, "a PC has a headline per tab");
  await page.goto("/s/ds");
  await expect(page.getByText(/Every row is a topic, every column a paper/)).toBeVisible();
  await page.getByRole("link", { name: "mock", exact: true }).click();
  await expect(page.getByText(/A practice paper built from the pattern/)).toBeVisible();
});

test("a running focus shows its time on the focus tab of the bar, on every page", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the bar is the phone's");
  await page.goto("/focus");
  await page.getByRole("button", { name: "lock in", exact: true }).click();
  const bar = page.getByRole("navigation", { name: "Main" });
  await bar.getByRole("link", { name: "squad" }).click();
  await expect(page).toHaveURL(/\/squad/);
  await expect(bar.getByRole("link", { name: "focus" })).toContainText(/\d:\d\d/);
  await bar.getByRole("link", { name: "home" }).click();
  await expect(bar.getByRole("link", { name: "focus" })).toContainText(/\d:\d\d/);
});

test("a subject that doesn't load can be tried again", async ({ page }) => {
  let fail = true;
  await page.route("**/api/subjects/ds", (route) => (fail ? route.abort() : route.continue()));
  await page.goto("/s/ds");
  await expect(page.getByText("the lore didn't load")).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "try again" }).click();
  await expect(page.getByText(/BASED ON 4 PAPERS/)).toBeVisible();
  await expect(page.getByText("the lore didn't load")).toHaveCount(0);
});

test("a subject link typed with capitals still lands", async ({ page }) => {
  await page.goto("/s/DS/repeats");
  await expect(page).toHaveURL(/\/s\/ds\/repeats$/);
  await expect(page.getByText("this page is a side quest")).toHaveCount(0);
});

test("the phone's repeats page ends with a way on to practice", async ({ page, isMobile }) => {
  test.skip(!isMobile, "a PC has the card at the end of the wall");
  await page.goto("/s/ds/repeats");
  await page.getByRole("link", { name: "practise these" }).click();
  await expect(page).toHaveURL(/\/s\/ds\/practice$/);
});
