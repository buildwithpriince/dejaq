// Uploading a paper, picking topics, the personal radar, and the review of an old
// paper up to the unlock. Local only: it needs e2e/fake-gemini.mjs and the throwaway
// ADMIN_TOKEN from e2e/server.env.

import AxeBuilder from "@axe-core/playwright";
import { expect, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { test } from "./test";
import { expectLayout } from "./layout";
import { pdf } from "../tests/fixtures/uploads";

test.skip(/^https:/.test(process.env.E2E_BASE_URL ?? ""), "needs the stand-in AI");
test.setTimeout(60_000);

const ADMIN_TOKEN = "e2e-only-admin-token-0000";
const unique = () => Math.random().toString(36).slice(2);

async function expectClean(page: Page, where: string) {
  await page.waitForTimeout(1300);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), where).toBeLessThanOrEqual(0);
  await expectLayout(page, where);
}

/** A browser on its own network, so the limits per address don't add up over the run. */
async function phone(browser: Browser, options: BrowserContextOptions) {
  const part = () => 1 + Math.floor(Math.random() * 250);
  const context = await browser.newContext({ ...options, extraHTTPHeaders: { "X-Forwarded-For": `10.${part()}.${part()}.9, 10.0.0.1` } });
  return { context, page: await context.newPage() };
}

const file = (buffer: Buffer, name = "ds.pdf", mimeType = "application/pdf") => ({ name, mimeType, buffer });

test("a personal paper: read, pick topics, see the radar, use it in a mock, delete it", async ({ browser, contextOptions }) => {
  const { context, page } = await phone(browser, contextOptions);
  const violations: string[] = [];
  page.on("console", (m) => /Content Security Policy|Refused to/i.test(m.text()) && violations.push(m.text()));

  await page.goto("/s/ds");
  await page.getByRole("link", { name: "got a paper of your own? add it" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("feed it a paper.");
  const send = page.getByRole("button", { name: "read my paper" });
  const says = page.getByRole("status");
  await send.click();
  await expect(says).toHaveText("which year is it from?"); // only one subject is open: already picked
  await page.getByLabel("year").selectOption("2022");
  await send.click();
  await expect(says).toHaveText("pick the file first.");
  await page.getByLabel(/one paper, PDF or photo/).setInputFiles(file(pdf(["DS", unique()])));
  await expect(page.getByText("not this one? swap it")).toBeVisible();
  await expectClean(page, "form filled in");
  await send.click();

  await expect(page.getByRole("heading", { name: "reading it." })).toBeVisible();
  await expectClean(page, "reading");
  await expect(page.getByRole("heading", { name: "your paper, stamped." })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("the paper itself seems to say 2021")).toBeVisible();
  await expect(page.getByText(/patterns from past papers, not a prediction/)).toBeVisible();

  // two near-ties: pick one of the options, then one from the whole list
  const picks = page.getByRole("region", { name: "which topic is this?" });
  await expect(picks.getByText("question 1 of 2")).toBeVisible();
  await expectClean(page, "with picks");
  await picks.getByRole("button", { name: "Applications of stacks" }).click();
  await expect(picks.getByText("question 2 of 2")).toBeVisible();
  const fromList = async (topic: string) => page.getByRole("dialog", { name: "topic of 4(b)" }).getByRole("button", { name: topic }).click();
  await picks.getByRole("button", { name: /another topic/ }).click();
  await fromList("Fields, records and files");
  await expect(page.getByRole("region", { name: "all sorted." })).toBeVisible();

  const heat = page.getByRole("table");
  await expect(heat.getByRole("columnheader", { name: "'22 (your paper)" })).toBeVisible();
  await expect(heat.getByRole("row", { name: /Fields, records and files/ })).toContainText("10 marks in 2022");
  await expect(heat.getByRole("row", { name: /AVL trees/ })).toContainText("5 marks in 2022"); // half of an OR pair
  await expect(page.getByText(/52 of 70 marks/)).toBeVisible();
  await expectClean(page, "personal radar");

  // the pick survives a reload, and can still be changed
  await page.reload();
  await page.getByText("every question we read").click();
  const last = page.getByRole("button", { name: "topic of question 4(b)" });
  await expect(last).toContainText("Fields, records and files");
  await last.click();
  await fromList("Indexing and multi-key access");
  await expect(heat.getByRole("row", { name: /Indexing and multi-key access/ })).toContainText("10 marks in 2022");
  await expectClean(page, "all questions");

  // in the mock, marked as yours
  await page.getByRole("link", { name: "print a mock paper" }).click();
  const tag = page.getByText("your upload · '22").first();
  for (let i = 0; i < 40 && !(await tag.isVisible()); i++) await page.getByRole("button", { name: "shuffle" }).click();
  await expect(tag).toBeVisible();

  await page.goto("/upload");
  await expect(page.getByRole("link", { name: "DS '22" })).toBeVisible();
  await expect(page.getByText("on your radar", { exact: true })).toBeVisible();
  await expectClean(page, "list");
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "delete DS '22" }).click();
  await expect(page.getByRole("link", { name: "DS '22" })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("dq-papers-ds"))).toBeNull();
  expect(violations).toEqual([]);
  await context.close();
});

test("a photo is redrawn before it is sent: no metadata, not even its name", async ({ browser, contextOptions }) => {
  const { context, page } = await phone(browser, contextOptions);
  await page.goto("/upload");
  // A real JPEG from this browser, with an EXIF block holding a place put in front.
  const plain = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 4000;
      c.height = 3000;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#eee";
      ctx.fillRect(0, 0, 4000, 3000);
      return c.toDataURL("image/jpeg").split(",")[1]!;
    }),
    "base64",
  );
  const exif = Buffer.from("Exif\0\0GPS 22.3072N 73.1812E", "latin1");
  const withPlace = Buffer.concat([plain.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, exif.length + 2]), exif, plain.subarray(2)]);

  await page.getByLabel("year").selectOption("2022");
  await page.getByLabel(/one paper, PDF or photo/).setInputFiles(file(withPlace, "IMG_hostel_room_12.jpg", "image/jpeg"));
  let sent = "";
  await page.route("**/api/upload", async (route) => {
    sent = route.request().postDataBuffer()?.toString("latin1") ?? "";
    await route.fulfill({ status: 422, contentType: "application/json", body: '{"error":"unreadable"}' });
  });
  await page.getByRole("button", { name: "read my paper" }).click();
  await expect(page.getByText("that file didn't open. try scanning it again.")).toBeVisible();
  expect(sent).toContain("image/jpeg");
  expect(sent).toContain("JFIF");
  expect(sent).not.toContain("GPS");
  expect(sent).not.toContain("hostel");
  await context.close();
});

test("says what is wrong with a file, and the server refuses a renamed program", async ({ browser, contextOptions }) => {
  const { context, page } = await phone(browser, contextOptions);
  await page.goto("/upload");
  await page.getByLabel("year").selectOption("2022");
  const input = page.getByLabel(/one paper, PDF or photo/);
  await input.setInputFiles(file(Buffer.from("hello"), "notes.txt", "text/plain"));
  await expect(page.getByRole("status")).toContainText("that's not a PDF or a photo");
  await page.getByLabel(/swap it/).setInputFiles(file(Buffer.concat([Buffer.from("MZ\x90\0"), Buffer.alloc(900)]), "ds-2022.pdf"));
  await page.getByRole("button", { name: "read my paper" }).click();
  await expect(page.getByRole("status")).toContainText("that's not a PDF or a photo");
  await context.close();
});

test("an old paper: sent in, reviewed, approved, unlock earned", async ({ browser, contextOptions }) => {
  const { context, page } = await phone(browser, contextOptions);
  await page.goto("/unlock");
  await page.getByRole("link", { name: "Send it in" }).click();
  await expect(page.getByRole("radio", { name: /unlock a subject/ })).toBeChecked();
  await page.getByRole("combobox", { name: /subject/ }).selectOption("cm");
  expect(await page.getByLabel("year").locator("option").nth(1).innerText()).toBe("2022");
  await page.getByLabel("year").selectOption("2021");
  await page.getByLabel(/one paper, PDF or photo/).setInputFiles(file(pdf(["CM", unique()])));
  await page.getByRole("button", { name: "send it for review" }).click();
  await expect(page.getByRole("heading", { name: "in the queue." })).toBeVisible({ timeout: 15_000 });
  await expectClean(page, "in review");
  const id = page.url().split("/").pop()!;

  const desk = await phone(browser, contextOptions);
  await desk.page.goto("/admin");
  await desk.page.getByLabel("admin token").fill("wrong");
  await desk.page.getByRole("button", { name: "open" }).click();
  await expect(desk.page.getByText("wrong token.")).toBeVisible();
  await desk.page.getByLabel("admin token").fill(ADMIN_TOKEN);
  await desk.page.getByRole("button", { name: "open" }).click();
  const mine = desk.page.getByRole("listitem").filter({ hasText: "Combinatorial Methods 2021" }).last();
  await expect(mine).toContainText("Doesn't match, look closely."); // the stand-in reads 2019
  await expectClean(desk.page, "review desk");
  const download = desk.page.waitForEvent("download");
  await mine.getByRole("button", { name: "download" }).click();
  expect((await download).suggestedFilename()).toBe("cm-2021.pdf");
  expect(await desk.page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(ADMIN_TOKEN);
  expect(desk.page.url()).not.toContain(ADMIN_TOKEN);
  // Other tests send papers at the same time, so approve exactly this one.
  const approved = await desk.page.request.post(`/api/admin/uploads/${id}`, { headers: { "x-admin-token": ADMIN_TOKEN }, data: { decision: "approve" } });
  expect(approved.status()).toBe(204);

  await page.reload();
  await expect(page.getByText("LEGEND", { exact: true })).toBeVisible();
  await expectClean(page, "approved");
  await page.getByRole("link", { name: "use my unlock" }).click();
  await expect(page.getByRole("heading", { name: "1 unlock ready." })).toBeVisible();
  await expect(page.getByText(/1 paper approved\. Legend\./)).toBeVisible();
  await context.close();
  await desk.context.close();
});
