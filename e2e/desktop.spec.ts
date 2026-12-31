import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./test";
import { expectLayout } from "./layout";

const DISCLAIMER = "patterns from past papers, not a prediction. study the full syllabus.";

// The PC layouts (Phase 3.5). The "1440" project also runs the shared specs;
// this file checks what only exists on a PC, at every width we promise.
test.skip(({ isMobile }) => isMobile, "PC layouts only");

const PC = [
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1366, height: 650 }, // a small laptop with the browser bars open
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
const BADGE = { right: 114, height: 52 }; // Embarko's 98×36 pill, 16px from the bottom-left on screens this wide

const box = async (l: Locator) => (await l.boundingBox())!;
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const HERO = "seen this q before?";
const SCENES = [
  [1, "every question, read."],
  [2, "same question. three different papers."],
  [3, "now zoom out. that's the pattern."],
] as const;

async function openHome(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "see how it works" })).toBeVisible();
}

/** Scrolls the landing story to a scene (0 opening … 3 pattern) and waits for its text. */
async function toScene(page: Page, n: number, heading: string) {
  await page.evaluate((s) => {
    const track = document.querySelector<HTMLElement>("main > section")!;
    window.scrollTo(0, ((track.offsetHeight - window.innerHeight * 2) * s) / 3);
  }, n);
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  await page.waitForTimeout(1600); // let everything arrive
}

test("home: the first screen says what this is and has one clear button", async ({ page }) => {
  await openHome(page);
  await page.waitForTimeout(7000); // the q has landed on every panel
  await expect(page.getByRole("heading", { level: 1, name: "déjà q" })).toBeVisible();
  const addMine = page.getByRole("link", { name: "add my papers" });
  await expect(addMine).toHaveAttribute("href", /^\/(account\?next=\/subjects|upload)$/);
  const tryOne = page.getByRole("link", { name: "try one" });
  await expect(tryOne).toHaveAttribute("href", "/s/ds/mock");
  await expect(page.getByText(DISCLAIMER).first()).toBeInViewport();
  for (const size of PC) {
    await page.setViewportSize(size);
    await page.waitForTimeout(150);
    const at = `${size.width}px`;
    const letters = page.locator("[data-zoom] > g + g path");
    const [start, end] = [await box(letters.first()), await box(letters.last())];
    expect(end.x + end.width, `${at}: the headline fills the width`).toBeGreaterThan(size.width * 0.8);
    expect(end.x + end.width, `${at}: and is not cut off`).toBeLessThanOrEqual(size.width);
    expect(start.x, at).toBeGreaterThanOrEqual(0);
    const q = await box(page.locator("[data-q]"));
    const intro = await box(page.getByText("Past papers repeat themselves."));
    expect(intro.y, `${at}: text clear of the headline`).toBeGreaterThanOrEqual(q.y + q.height - 4);
    const s = await box(addMine);
    expect(s.y, `${at}: button clear of the headline`).toBeGreaterThanOrEqual(q.y + q.height - 4);
    const l = await box(tryOne);
    expect(l.y + l.height, `${at}: button visible without scrolling`).toBeLessThan(size.height);
    const note = await box(page.getByText(DISCLAIMER).first());
    expect(note.x + note.width, `${at}: the disclaimer never covers the button`).toBeLessThanOrEqual(l.x);
    expect(await overflow(page), at).toBeLessThanOrEqual(0);
  }
});

test("home: the q lands on three panels that say what déjà q does", async ({ page }) => {
  await openHome(page);
  const panels = page.locator("[data-landed]");
  await expect(panels).toHaveAttribute("data-landed", "3", { timeout: 10_000 });
  const says = ["drop your papers in.", "we catch the repeats.", "you practise those first."];
  for (const name of says) await expect(page.getByRole("heading", { name })).toBeVisible();
  await page.waitForTimeout(900); // the last panel settles
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  for (const size of PC) {
    await page.setViewportSize(size);
    await page.waitForTimeout(150);
    // The words, the q beside them and the disclaimer keep clear of each other, and nothing leaves its panel.
    const wrong = await page.evaluate(() => {
      const text = (el: Element) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect();
      };
      const note = document.querySelector("[data-landed]")!.parentElement!.nextElementSibling!.getBoundingClientRect(); // the disclaimer
      return [...document.querySelectorAll("[data-landed] section")].flatMap((section, i, all) => {
        const [own, title, q] = [section.getBoundingClientRect(), text(section.querySelector("h3")!), section.querySelector("[data-spot]")!.getBoundingClientRect()];
        const right = i < 2 ? all[i + 1]!.getBoundingClientRect().left : own.right;
        const rows = [...section.querySelectorAll("li, a")].map((r) => r.getBoundingClientRect());
        return [
          ...(title.right > q.left ? [`${i}: q on the words`] : []),
          ...(q.right > right ? [`${i}: q cut off`] : []),
          ...(rows.some((r) => r.bottom > note.top && r.left < note.right && r.right > note.left) ? [`${i}: disclaimer on a row`] : []),
        ];
      });
    });
    expect(wrong, `${size.width}px`).toEqual([]);
  }
  await page.getByRole("button", { name: "play it again" }).click();
  await expect(panels).toHaveAttribute("data-landed", "0");
  await expect(panels).toHaveAttribute("data-landed", "3", { timeout: 10_000 });
});

test("home: every scene has its text and no axe violations", async ({ page }) => {
  await openHome(page);
  for (const [at, heading] of SCENES) {
    await toScene(page, at, heading);
    await expect(page.getByRole("heading", { name: HERO })).toBeHidden();
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${heading} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
  await expect(page.getByText(DISCLAIMER).first()).toBeInViewport(); // next to the pattern
  await page.getByRole("link", { name: "try a real one" }).click();
  await expect(page).toHaveURL(/\/s\/ds$/);
});

test("home: the repeats line up on their shared words, which become squares of the pattern", async ({ page }) => {
  test.setTimeout(60_000); // ten scenes, about 2.5 s each to scroll to and settle
  await openHome(page);
  for (const size of PC) {
    await page.setViewportSize(size);
    await toScene(page, 2, SCENES[1][1]);
    const words = page.locator("[data-words]");
    await expect(words).toHaveText(["the law of demand", "the law of demand", "the law of demand"]);
    const lefts = await words.evaluateAll((all) => all.map((w) => w.getBoundingClientRect().left));
    expect(Math.max(...lefts) - Math.min(...lefts), `${size.width}px: one column`).toBeLessThan(1);

    await toScene(page, 3, SCENES[2][1]);
    const off = await page.evaluate(() => {
      const chips = [...document.querySelectorAll("[data-chip]")];
      return [...document.querySelectorAll<HTMLElement>("[data-words]")].map((w, i) => {
        const cell = document.querySelector(`[data-cell="${CSS.escape(w.dataset.words!)}"]`)!.getBoundingClientRect();
        const chip = chips[i]!.getBoundingClientRect();
        return Math.hypot(cell.left - chip.left, cell.top - chip.top) + Math.abs(cell.width - chip.width);
      });
    });
    expect(Math.max(...off), `${size.width}px: every highlight lands on its year`).toBeLessThan(2);
    const pattern = await box(page.locator("[data-cell]").last());
    expect(pattern.y + pattern.height, `${size.width}px: the whole pattern fits`).toBeLessThanOrEqual(size.height);
  }
});

test("home: one click jumps to the subjects", async ({ page }) => {
  await openHome(page);
  await page.getByRole("link", { name: "subjects", exact: true }).click();
  await expect(page.getByRole("link", { name: /^add yours/ })).toBeInViewport();
  const example = page.getByRole("link", { name: /^an example/ });
  await expect(example).toBeInViewport();
  await example.click();
  await expect(page).toHaveURL(/\/s\/ds$/);
});

test("home: the copy is for students anywhere", async ({ page }) => {
  await openHome(page);
  expect(await page.locator("main").textContent()).not.toMatch(/msu|baroda/i);
});

test("subjects: ours are there without a login, the locked ones too", async ({ page }) => {
  await page.goto("/subjects");
  await expect(page.getByRole("link", { name: /^Data Structures/ })).toHaveAttribute("href", "/s/ds");
  await page.getByRole("link", { name: /locked subjects.*declassify/ }).click();
  await expect(page).toHaveURL(/\/unlock$/);
});

test("home: with reduced motion the scenes cut", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openHome(page);
  await expect(page.locator("[data-landed]")).toHaveAttribute("data-landed", "3"); // already there, nothing flies
  await expect(page.getByRole("button", { name: "play it again" })).toHaveCount(0);
  await toScene(page, 0.6, SCENES[0][1]); // past halfway: already the next scene, nothing in between
  await expect(page.locator("[data-zoom]")).toBeHidden();
  for (const [at, heading] of SCENES) await toScene(page, at, heading);
});

test("radar: actions sit beside the heatmap and stay in view", async ({ page }) => {
  await page.goto("/s/ds");
  const heat = page.getByRole("table");
  const mock = page.getByRole("link", { name: "print a mock paper" });
  await expect(heat).toBeVisible();
  for (const size of PC) {
    await page.setViewportSize(size);
    const at = `${size.width}px`;
    const [h, m] = [await box(heat), await box(mock)];
    expect(m.x, `${at}: actions right of the heatmap`).toBeGreaterThan(h.x + h.width);
    expect(m.height, at).toBeGreaterThanOrEqual(44);
    expect(m.y + m.height, `${at}: actions visible without scrolling`).toBeLessThan(size.height);
    expect(await overflow(page), at).toBeLessThanOrEqual(0);
  }
  // All topics open: the side column follows, so the next step is never lost.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: /show all/ }).click();
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect(mock).toBeInViewport({ ratio: 1 });
});

// Every page but home, at every PC width: fills the window, headline in view, nothing
// tappable under the badge or smaller than 44px, no sideways scroll, no axe violations.
const PAGES = ["/s/ds", "/s/ds/repeats", "/s/ds/mock", "/s/ds/practice", "/s/ds/wrapped", "/s/ds/receipt", "/s/ds/plan", "/focus", "/squad", "/squad/join/nope", "/squad/join/AAAAAAAA", "/passport", "/passport/stamps", "/start", "/account", "/unlock", "/privacy", "/judge", "/judge/upload", "/judge/squad", "/judge/passport", "/judge/stamps", "/subjects", "/upload", "/upload?for=unlock", "/admin", "/i/nope", "/nope"];
for (const path of PAGES) {
  test(`${path}: has a PC layout at every width`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    for (const size of PC) {
      await page.setViewportSize(size);
      await page.waitForTimeout(1900); // entrances
      const at = `${size.width}x${size.height}`;
      expect(await overflow(page), at).toBeLessThanOrEqual(0);
      // At the page end: content may pass under the badge mid-scroll (routes.spec.ts covers fixed controls).
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const found = await page.evaluate((badge) => {
        const all = [...document.querySelectorAll<HTMLElement>("main a, main button, main label, main summary")]
          .map((el) => ({ el, r: el.getBoundingClientRect(), name: (el.textContent || el.ariaLabel || "").trim().slice(0, 30) }))
          .filter(({ r }) => r.width > 1); // 1px = text for screen readers only
        const texts = [...document.querySelectorAll<HTMLElement>("main h1, main h2")].filter((h) => h.offsetWidth > 1);
        return {
          width: Math.max(...all.map(({ r }) => r.right)) - Math.min(...all.map(({ r }) => r.left)),
          small: all.filter(({ el, r }) => r.height < 43.5 && !el.matches("td *")).map((x) => `${x.name} ${Math.round(x.r.height)}px`),
          badge: all.filter(({ r }) => r.left < badge.right && r.bottom > innerHeight - badge.height && r.top < innerHeight).map((x) => x.name),
          cut: texts.filter((h) => h.scrollWidth > h.clientWidth + 2 && getComputedStyle(h).whiteSpace !== "nowrap").map((h) => h.textContent),
        };
      }, BADGE);
      expect(found.small, at).toEqual([]);
      expect(found.badge, at).toEqual([]);
      expect(found.cut, at).toEqual([]);
      if (!["/squad", "/squad/join/nope", "/squad/join/AAAAAAAA", "/account", "/unlock", "/privacy", "/admin", "/i/nope", "/nope", "/s/ds/receipt"].includes(path)) expect(found.width, `${at}: uses the width`).toBeGreaterThan(size.width * 0.8);
      if (size.width === 1024 || size.width === 1440) {
        await expectLayout(page, at);
        const axe = await new AxeBuilder({ page }).analyze();
        expect(axe.violations.map((v) => `${at} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      }
    }
  });
}

test("repeats: every repeated question is a card with its years", async ({ page }) => {
  await page.goto("/s/ds/repeats");
  const cards = page.getByRole("article");
  const count = Number(/(\d+) question/i.exec(await page.getByText(/ASKED IN 2\+ YEARS/).innerText())![1]);
  await expect(cards).toHaveCount(count);
  await expect(cards.first().getByRole("img", { name: /^Asked in \d{4}, \d{4}/ })).toBeVisible();
  await expect(page.getByText(DISCLAIMER)).toBeVisible();
});

test("mock: the controls and the clock stay beside the paper", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 650 });
  await page.goto("/s/ds/mock");
  const paper = page.locator('[data-print="paper"]');
  const lockIn = page.getByRole("button", { name: /lock in/ });
  await expect(paper).toBeVisible();
  await page.waitForTimeout(700); // the paper is dealt onto the desk
  expect((await box(paper)).x).toBeGreaterThan((await box(lockIn)).x + (await box(lockIn)).width);
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect(lockIn).toBeInViewport({ ratio: 1 });
  await lockIn.click();
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect(page.getByRole("img", { name: /minutes left/ })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "done, mark it" })).toBeInViewport({ ratio: 1 });
});

test("practice: key points and the rating open beside the question", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 650 });
  await page.goto("/s/ds/practice");
  const question = page.getByRole("heading", { level: 2 });
  await page.getByRole("button", { name: "show key points" }).click();
  await page.waitForTimeout(700);
  const [q, points] = [await box(question), await box(page.getByRole("heading", { name: "key points" }))];
  expect(points.x).toBeGreaterThan(q.x + q.width);
  await expect(page.getByRole("button", { name: "nailed it" })).toBeInViewport({ ratio: 1 });
});

test("wrapped: every slide fits the window, with the mouse or the keys", async ({ page }) => {
  test.setTimeout(90_000); // 25 slides, 1.5 s each to settle
  for (const size of PC) {
    await page.setViewportSize(size);
    await page.goto("/s/ds/wrapped");
    for (let i = 1; i <= 5; i++) {
      await expect(page.getByText(`Slide ${i} of 5`)).toBeAttached();
      await page.waitForTimeout(1500);
      const at = `${size.width}x${size.height} slide ${i}`;
      const fit = await page.evaluate(() => {
        const main = document.querySelector("main")!;
        const bottom = Math.max(...[...main.querySelectorAll("[data-slide] > *")].map((e) => e.getBoundingClientRect().bottom));
        return { gap: main.querySelector("footer")!.getBoundingClientRect().top - bottom, tall: document.documentElement.scrollHeight - innerHeight };
      });
      expect(fit.gap, `${at}: content clear of the buttons`).toBeGreaterThanOrEqual(0);
      expect(fit.tall, `${at}: no scrolling`).toBeLessThanOrEqual(0);
      if (size.width === 1440) {
        const axe = await new AxeBuilder({ page }).analyze();
        expect(axe.violations.map((v) => `${at} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      }
      if (i === 5) break;
      if (i % 2) await page.getByRole("button", { name: /next/ }).click();
      else await page.keyboard.press("ArrowRight");
    }
  }
});

test("tablet: one wider column, the action bar clear of the badge", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  for (const path of ["/", ...PAGES, "/s/ds"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await overflow(page), path).toBeLessThanOrEqual(0);
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const bar = await box(page.getByRole("link", { name: "print a mock paper" }));
  expect(bar.x > BADGE.right || bar.y + bar.height <= 1024 - BADGE.height).toBe(true);
});
