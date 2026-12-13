import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ROUTES = ["/", "/s/ds", "/s/ds/repeats", "/s/ds/mock", "/s/ds/practice", "/s/ds/wrapped", "/s/ds/receipt", "/unlock", "/nope"];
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
  test(`${path}: no CSP violations, no axe violations, no sideways scroll`, async ({ page }) => {
    const violations = await watchCsp(page);
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400); // let stamp and flap animations settle for axe's contrast check
    expect(await violations()).toEqual([]);

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("radar, receipt and every share card carry the disclaimer", async ({ page }) => {
  for (const path of ["/s/ds", "/s/ds/receipt"]) {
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
