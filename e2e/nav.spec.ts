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
  for (const says of ["déjà q finds exam questions that repeat.", "drop your papers in.", "we catch the repeats.", "you practise those first."]) await expect(page.getByText(says)).toBeInViewport({ ratio: 1 }); // what we do, without scrolling
  expect(await page.locator("main").textContent()).not.toMatch(/data structures|msu|baroda/i); // it is for students anywhere
  const bar = (await main(page).boundingBox())!;
  for (const [name, url] of [["add my papers", /\/(account\?next=\/subjects|upload)$/], ["try an example", /\/s\/ds$/]] as const) {
    const link = page.getByRole("link", { name });
    await expect(link).toBeInViewport({ ratio: 1 });
    const l = (await link.boundingBox())!;
    expect(l.y + l.height, `${name}: clear of the bar`).toBeLessThanOrEqual(bar.y);
    await link.click();
    await expect(page).toHaveURL(url);
    await page.goBack();
  }
});

test("a subject of ours goes on your list with a tap, and is then there on every page", async ({ page, isMobile }) => {
  await page.goto("/s/ds");
  await page.getByRole("button", { name: "add to mine Data Structures" }).click();
  await expect(page.getByRole("button", { name: "take off list Data Structures" })).toBeVisible();
  await expectLayout(page, "subject page, on the list");
  await main(page).getByRole("link", { name: "focus" }).click();
  await expect(page.getByRole("radio")).toHaveCount(2); // DS and something else
  await expect(page.getByRole("radio", { name: "DS" })).toBeAttached();
  await expectLayout(page, "focus with a subject");
  if (isMobile) {
    await main(page).getByRole("link", { name: "home" }).click();
    await expect(page.getByRole("button", { name: "Data Structures, 4 papers" })).toBeVisible();
  }
  await page.goto("/subjects");
  const list = page.getByRole("region", { name: "on your list" });
  await expect(list.getByRole("link", { name: /Data Structures/ })).toBeVisible();
  await expectLayout(page, "subjects, one on the list");
  await page.getByRole("button", { name: "take off list Data Structures" }).click();
  await expect(list).toHaveCount(0);
  await page.goto("/focus");
  await expect(page.getByRole("link", { name: "add a subject" })).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(1);
});

test("phone home: the q plays once, cheaply, and then everything rests", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  await page.goto("/");
  const stage = page.locator("[data-phase]");
  await expect(stage).toHaveAttribute("data-phase", "done", { timeout: 5000 }); // the flight has begun
  const moving = () =>
    page.evaluate(() =>
      // not the rows that follow your finger: those move only while you scroll
      document.getAnimations().filter((a) => a.timeline instanceof DocumentTimeline).map((a) => ({
        props: (a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k)).filter((k) => !/^(offset|computedOffset|easing|composite)$/.test(k)),
        endless: a.effect!.getComputedTiming().iterations === Infinity,
      })),
    );
  const now = await moving();
  expect(now.length).toBeGreaterThan(3);
  expect(now.filter((a) => a.endless || a.props.some((p) => !/^(transform|opacity|translate|scale)$/.test(p)))).toEqual([]);
  await expect.poll(async () => (await moving()).length, { timeout: 6000 }).toBe(0);
  // What every card says and draws can be seen: on the screen, above the tab, and not under the next card.
  const cards = await stage.evaluate((el) => {
    const tab = document.querySelector("section[aria-label='How it works']")!.getBoundingClientRect().top;
    return [...el.querySelectorAll("strong, [data-drawing]")].filter((t) => {
      const r = t.getBoundingClientRect();
      const on = [0.06, 0.94].every((x) => t.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * 0.75)));
      return !on || r.left < 8 || r.right > innerWidth - 8 || r.bottom > tab;
    }).map((t) => t.textContent);
  });
  expect(cards).toEqual([]);
});

test("phone home: scrolling tells how it works, panel by panel", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  await page.goto("/");
  const how = page.getByRole("button", { name: "see how it works" });
  await expect(how).toBeInViewport({ ratio: 1 }); // it peeks over the bar, so you see there is more
  await how.click();
  await expect(page.getByRole("heading", { name: "every question, read." })).toBeInViewport({ ratio: 1 });
  for (const name of ["same question. three different papers.", "now zoom out. that's the pattern.", "your turn."]) {
    const heading = page.getByRole("heading", { name });
    for (let i = 0; i < 12 && !(await heading.evaluate((h) => h.getBoundingClientRect().top < innerHeight * 0.35)); i++) {
      await page.evaluate(() => scrollBy({ top: innerHeight / 4, behavior: "instant" }));
      await page.waitForTimeout(60);
    }
    await expect(heading).toBeInViewport({ ratio: 1 });
  }
  await expect(page.locator("[data-seen=false]")).toHaveCount(0);
  await expectLayout(page, "the story");
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  await page.getByRole("link", { name: "start with one paper" }).click();
  await expect(page).toHaveURL(/\/(account\?next=\/subjects|upload)$/);
});

test("phone home: with less motion asked for, the end is there at once", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("[data-phase]")).toHaveAttribute("data-phase", "done");
  await expect(page.locator("[data-ball]")).toHaveCSS("opacity", "0");
  await expect(page.locator("[data-landed]")).toHaveAttribute("data-landed", "3");
});

const STUDENTS = { topics: 5, students: 1 };
/** Someone who is logged in, with these subjects. The real thing is in own.spec.ts. */
async function withSubjects(page: Page, mine: { code: string; name: string; papers: number }[] | null) {
  await page.route("**/api/subjects", async (r) => {
    const json = await (await r.fetch()).json();
    json.subjects[0].mine = true; // Data Structures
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
