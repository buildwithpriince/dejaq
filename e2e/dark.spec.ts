import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { test } from "./test";
import { expectLayout } from "./layout";

// Night paper: public/theme.js picks day or night before the first paint, the switch on /passport
// changes it. Every route of routes.spec.ts, on both papers.
const ROUTES = ["/", "/s/ds", "/s/ds/repeats", "/s/ds/mock", "/s/ds/practice", "/s/ds/wrapped", "/s/ds/receipt", "/s/ds/plan", "/focus", "/break", "/squad", "/squad/join/nope", "/squad/join/AAAAAAAA", "/passport", "/passport/stamps", "/start", "/account", "/unlock", "/privacy", "/judge", "/judge/upload", "/judge/squad", "/judge/passport", "/judge/stamps", "/subjects", "/upload", "/upload/nope", "/admin", "/i/nope", "/nope"];
const DAY = "#ECE9E1";
const NIGHT = "#1C1A17";

const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
const themeColor = (page: Page) => page.locator('meta[name="theme-color"]').getAttribute("content");

/** CSP violations, including ones before the app runs (theme.js runs first of all). */
async function watchCsp(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return () => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
}

/** Stamps are marks: their ink needs 3:1 against what they sit on (axe checks the text in them). */
async function weakStamps(page: Page) {
  return page.evaluate(() => {
    const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
    const lum = ([r, g, b]: number[]) =>
      [r!, g!, b!].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
    const ratio = (a: number[], b: number[]) => {
      const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
      return (x! + 0.05) / (y! + 0.05);
    };
    // A stamp can be a filled badge (the wrapped one on phones is a lime pill): then its own fill counts.
    const under = (el: Element) => {
      for (let at: Element | null = el; at; at = at.parentElement) {
        const c = rgb(getComputedStyle(at).backgroundColor);
        if (c.length === 3 || c[3] === 1) return c;
      }
      return rgb(getComputedStyle(document.body).backgroundColor);
    };
    return [...document.querySelectorAll(".dq-stamp")]
      .filter((el) => el.checkVisibility() && !el.closest(".dq-day"))
      .map((el) => ({ el, r: ratio(rgb(getComputedStyle(el).color), under(el)) }))
      .filter(({ r }) => r < 3)
      .map(({ el, r }) => `"${(el.textContent ?? "").trim().slice(0, 30)}" ${r.toFixed(2)}:1`);
  });
}

/** The Embarko badge's corner (a same-size stand-in locally): nothing tappable under it at the page end. */
async function underBadge(page: Page) {
  return page.evaluate(() => {
    const gap = innerWidth < 768 ? 12 : 16;
    const b = { left: gap, right: gap + 98, bottom: innerHeight - gap, top: innerHeight - gap - 36 };
    scrollTo(0, document.documentElement.scrollHeight);
    return [...document.querySelectorAll<HTMLElement>("a, button, [role=button], input, select, textarea")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
      })
      .map((el) => `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 30)}"`);
  });
}

for (const mode of ["dark", "light"] as const) {
  for (const path of ROUTES) {
    test(`${path} on ${mode === "dark" ? "night" : "day"} paper: no CSP or axe violations, stamps read, nothing cut off or under the badge`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: mode });
      const violations = await watchCsp(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(400); // stamp and flap animations, for axe's contrast check
      expect(await theme(page)).toBe(mode);
      expect(await themeColor(page)).toBe(mode === "dark" ? NIGHT : DAY);
      expect(await violations()).toEqual([]);

      const axe = await new AxeBuilder({ page }).analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      expect(await weakStamps(page)).toEqual([]);
      await expectLayout(page, `${path} (${mode})`);
      expect(await underBadge(page)).toEqual([]);
    });
  }
}

test("night paper is on before the page is drawn: no white flash", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  // Record data-theme the moment <body> exists, before anything below it is parsed or painted.
  await page.addInitScript(() => {
    const seen = new MutationObserver(() => {
      if (!document.body) return;
      (window as unknown as { __atBody: string | undefined }).__atBody = document.documentElement.dataset.theme;
      seen.disconnect();
    });
    seen.observe(document, { childList: true, subtree: true });
  });
  await page.goto("/s/ds");
  expect(await page.evaluate(() => (window as unknown as { __atBody?: string }).__atBody)).toBe("dark");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(28, 26, 23)");
});

test("a stored choice beats the system, both ways", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => localStorage.setItem("dq-theme", "light"));
  await page.goto("/");
  expect(await theme(page)).toBe("light");
  expect(await themeColor(page)).toBe(DAY);

  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => localStorage.setItem("dq-theme", "dark"));
  await page.goto("/");
  expect(await theme(page)).toBe("dark");
});

test("auto follows the system when it changes, without a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/s/ds/plan");
  expect(await theme(page)).toBe("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => theme(page)).toBe("dark");
  expect(await themeColor(page)).toBe(NIGHT);
});

test("the switch on /passport: night sticks across a reload, auto goes back to the system", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/passport");
  const paper = page.getByRole("group", { name: "paper" });
  await expect(paper.getByRole("radio", { name: "auto" })).toBeChecked();

  await paper.getByRole("radio", { name: "night" }).check();
  await expect.poll(() => theme(page)).toBe("dark");
  expect(await page.evaluate(() => localStorage.getItem("dq-theme"))).toBe("dark");

  await page.reload();
  expect(await theme(page)).toBe("dark");
  await expect(page.getByRole("group", { name: "paper" }).getByRole("radio", { name: "night" })).toBeChecked();

  await page.getByRole("group", { name: "paper" }).getByRole("radio", { name: "auto" }).check();
  await expect.poll(() => theme(page)).toBe("light");
  expect(await page.evaluate(() => localStorage.getItem("dq-theme"))).toBeNull();

  // keys work too: the radios are real radios
  await page.getByRole("radio", { name: "auto" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => theme(page)).toBe("light");
  await expect(page.getByRole("radio", { name: "day" })).toBeChecked();
});

test("share cards stay on day paper in night mode (they are pictures)", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/s/ds/receipt");
  await page.getByRole("button", { name: "post my receipt" }).click();
  const card = page.getByRole("dialog").locator(".dq-day").first();
  await expect(card).toBeVisible();
  const tokens = await card.evaluate((el) => ["--paper", "--ink", "--white"].map((t) => getComputedStyle(el).getPropertyValue(t).trim()));
  expect(tokens).toEqual(["#ece9e1", "#121212", "#fff"]); // as the build writes them
});

// The sun / moon button at the top of the pages: one tap between day and night. Pages that are one
// task (wrapped) or only a way out (not found) leave it off.
const NO_TOGGLE = ["/s/ds/wrapped", "/upload/nope", "/nope"];
const toggle = (page: Page) => page.getByRole("button", { name: /^switch to (night|day) paper$/ });

test("the sun / moon button is at the top of every page but the one-task ones", async ({ page }) => {
  const missing: string[] = [];
  for (const path of ROUTES) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const shown = await toggle(page).first().isVisible();
    if (shown === NO_TOGGLE.includes(path)) missing.push(`${path}: ${shown ? "shown" : "missing"}`);
    if (shown) {
      // at the top: in the first screen, above the page's own headline
      const box = (await toggle(page).first().boundingBox())!;
      expect(box.y, path).toBeLessThan(120);
      expect(Math.min(box.width, box.height), path).toBeGreaterThanOrEqual(44);
    }
  }
  expect(missing).toEqual([]);
});

test("the sun / moon button flips the paper, keeps it across a reload, and /passport's switch agrees", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/s/ds");
  await toggle(page).first().click();
  await expect.poll(() => theme(page)).toBe("dark");
  await expect(page.getByRole("button", { name: "switch to day paper" }).first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("dq-theme"))).toBe("dark");
  expect(await themeColor(page)).toBe(NIGHT);

  await page.reload();
  expect(await theme(page)).toBe("dark");

  // the two controls read one store: a tap on the button shows on the radios at once
  await page.goto("/passport");
  const paper = page.getByRole("group", { name: "paper" });
  await expect(paper.getByRole("radio", { name: "night" })).toBeChecked();
  await page.getByRole("button", { name: "switch to day paper" }).click();
  await expect(paper.getByRole("radio", { name: "day" })).toBeChecked();
  expect(await theme(page)).toBe("light");
  await paper.getByRole("radio", { name: "night" }).check();
  await expect(page.getByRole("button", { name: "switch to day paper" })).toBeVisible();
});

test("in auto the button shows the paper the system picked, and a tap picks the other", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/focus");
  await expect(page.getByRole("button", { name: "switch to day paper" })).toBeVisible();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.getByRole("button", { name: "switch to night paper" })).toBeVisible(); // still auto: follows
  expect(await page.evaluate(() => localStorage.getItem("dq-theme"))).toBeNull();
  await page.getByRole("button", { name: "switch to night paper" }).click();
  await expect.poll(() => theme(page)).toBe("dark");
  await page.keyboard.press("Enter"); // the focus stays on it, and keys work
  await expect.poll(() => theme(page)).toBe("light");
});
