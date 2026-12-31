import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { test } from "./test";
import { expectLayout } from "./layout";

const ROUTES = ["/", "/s/ds", "/s/ds/repeats", "/s/ds/mock", "/s/ds/practice", "/s/ds/wrapped", "/s/ds/receipt", "/s/ds/plan", "/focus", "/break", "/squad", "/squad/join/nope", "/squad/join/AAAAAAAA", "/passport", "/passport/stamps", "/start", "/account", "/unlock", "/privacy", "/judge", "/judge/upload", "/judge/squad", "/judge/passport", "/judge/stamps", "/subjects", "/upload", "/upload/nope", "/admin", "/i/nope", "/nope"];
const DISCLAIMER = "patterns from past papers, not a prediction. study the full syllabus.";

/** Records every CSP violation, including ones that fire before app code runs. */
async function watchCsp(page: Page) {
  const fromConsole: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) fromConsole.push(m.text());
  });
  await page.addInitScript(() => {
    (window as unknown as { __csp: unknown[] }).__csp = [];
    document.addEventListener("securitypolicyviolation", (e) =>
      (window as unknown as { __csp: unknown[] }).__csp.push({ directive: e.violatedDirective, blocked: e.blockedURI, sample: e.sample }),
    );
  });
  return async () => [...fromConsole, ...(await page.evaluate(() => (window as unknown as { __csp: unknown[] }).__csp)).map((v) => JSON.stringify(v))];
}

for (const path of ROUTES) {
  test(`${path}: no CSP violations, no axe violations, nothing cut off or too small`, async ({ page }) => {
    const violations = await watchCsp(page);
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400); // let stamp and flap animations settle for axe's contrast check
    expect(await violations()).toEqual([]);

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

    await expectLayout(page, path);
  });
}

test("radar, receipt, mock and practice carry the disclaimer", async ({ page }) => {
  for (const path of ["/s/ds", "/s/ds/receipt", "/s/ds/mock", "/s/ds/practice"]) {
    await page.goto(path);
    await expect(page.getByText(DISCLAIMER).first()).toBeVisible();
  }
});

test("wrapped: five slides, each share card renders to a 1080×1920 PNG with the disclaimer", async ({ page }) => {
  const violations = await watchCsp(page);
  await page.goto("/s/ds/wrapped");
  for (let i = 0; i < 5; i++) {
    await expect(page.getByText(`Slide ${i + 1} of 5`)).toBeAttached();
    await page.getByRole("button", { name: /share (this slide|my receipt)/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(DISCLAIMER)).toBeVisible();
    await expect(dialog.getByText("dejaq.embarko.app")).toBeVisible();
    await page.waitForTimeout(300);
    const axe = await new AxeBuilder({ page }).include("dialog").analyze();
    expect(axe.violations.map((v) => `slide ${i + 1} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    const download = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "save image" }).click();
    const file = await download;
    const png = await (await file.createReadStream()).toArray();
    const buf = Buffer.concat(png);
    expect(buf.subarray(1, 4).toString()).toBe("PNG");
    expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([1080, 1920]);
    await dialog.getByRole("button", { name: "Close" }).click();
    if (i < 4) await page.keyboard.press("ArrowRight");
  }
  expect(await violations()).toEqual([]);
});

test("receipt share card renders to a 1080×1920 PNG", async ({ page }) => {
  await page.goto("/s/ds/receipt");
  await page.getByRole("button", { name: "post my receipt" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(DISCLAIMER)).toBeVisible();
  const axe = await new AxeBuilder({ page }).include("dialog").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "save image" }).click();
  const buf = Buffer.concat(await (await (await download).createReadStream()).toArray());
  expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([1080, 1920]);
});

// Embarko injects a fixed 98×36 badge in the bottom-left corner of every page, 12px
// from the edges on phones and 16px from 768px up (measured live, Dec 2026). Locally there is no badge, so put a
// stand-in of the same size there; on the live site the real one is used.
async function badgeRect(page: Page) {
  return page.evaluate(() => {
    let el = document.querySelector<HTMLElement>("embarko-badge");
    if (!el) {
      el = document.createElement("div");
      el.id = "badge-stand-in";
      const gap = window.innerWidth < 768 ? "12px" : "16px";
      Object.assign(el.style, { position: "fixed", left: gap, bottom: gap, width: "98px", height: "36px", zIndex: "2147483646" });
      document.body.append(el);
    }
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  });
}

for (const path of ROUTES) {
  test(`${path}: nothing tappable sits under the Embarko badge`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const badge = await badgeRect(page);
    for (const where of ["top", "bottom"] as const) {
      if (where === "bottom") await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(150);
      // Scrolling content may pass under the badge mid-scroll (it can be scrolled
      // clear); fixed controls never may, and at the page end nothing may.
      const covered = await page.evaluate(({ b, onlyFixed }) => {
        const isFixed = (el: Element | null): boolean => {
          for (; el; el = el.parentElement) if (["fixed", "sticky"].includes(getComputedStyle(el).position)) return true;
          return false;
        };
        const hits: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>("a, button, [role=button], input, select, textarea")) {
          if (onlyFixed && !isFixed(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const overlap = r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
          if (overlap) hits.push(`${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 30)}"`);
        }
        return hits;
      }, { b: badge, onlyFixed: where === "top" });
      expect(covered, `scrolled to ${where}`).toEqual([]);
    }
  });
}
