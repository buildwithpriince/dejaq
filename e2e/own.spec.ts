// A subject a student adds: topics from a syllabus, a paper with a covered part, the radar and a mock
// from it, and a classmate who finds it, checks it and reports it. Local only: it needs the
// stand-ins for the AI, Google and Supabase.

import AxeBuilder from "@axe-core/playwright";
import { expect, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { pdf } from "../tests/fixtures/uploads";
import { expectLayout } from "./layout";
import { test } from "./test";

test.skip(/^https:/.test(process.env.E2E_BASE_URL ?? ""), "needs the stand-ins");
test.setTimeout(120_000);

const unique = () => Math.random().toString(36).slice(2, 10);

async function expectClean(page: Page, where: string) {
  await expectLayout(page, where); // first: it waits for the animations, and colours mid-fade fail axe
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

/** Another student on another network, logged in, with their course filled in. */
async function student(browser: Browser, options: BrowserContextOptions, course: string) {
  const part = () => 1 + Math.floor(Math.random() * 250);
  const context = await browser.newContext({ ...options, extraHTTPHeaders: { "X-Forwarded-For": `10.${part()}.${part()}.9, 10.0.0.1` } });
  const page = await context.newPage();
  const refused: string[] = [];
  page.on("console", (m) => /Content Security Policy|Refused to/i.test(m.text()) && refused.push(m.text()));
  await page.goto("/subjects");
  await page.getByRole("link", { name: "log in" }).click();
  await page.getByRole("button", { name: "continue with Google" }).click();
  await page.getByLabel("Email").fill(`o_${unique()}@example.test`);
  await page.getByRole("button", { name: "continue" }).click();
  await page.getByRole("searchbox", { name: "university or college" }).fill("msu");
  await page.getByRole("button", { name: /Sayajirao/ }).click();
  await page.getByLabel("course").selectOption("not listed");
  await page.getByLabel("Your course", { exact: true }).fill(course);
  await page.getByLabel("semester").selectOption("3");
  await page.getByRole("button", { name: "that's me" }).click();
  await expect(page.getByRole("heading", { name: "your subjects." })).toBeVisible();
  await expect(page.getByText("nothing here yet.")).toBeVisible();
  return { context, page, refused };
}

test("the pages say what is missing when you aren't logged in", async ({ page }) => {
  for (const path of ["/subjects", "/subjects/new", "/s/myaaaaaaaaaa", "/s/myaaaaaaaaaa/add"]) {
    await page.goto(path);
    await expect(page.getByText("Log in first")).toBeVisible();
    await expect(page.getByRole("link", { name: "log in" })).toHaveAttribute("href", `/account?next=${path}`);
  }
  await expectClean(page, "not logged in");
  await page.goto("/");
  await page.getByRole("link", { name: "all subjects" }).click();
  await expect(page).toHaveURL(/\/subjects$/);
  await page.goto("/s/ds/papers");
  await expect(page.getByRole("navigation", { name: "DS sections" })).toHaveCount(0); // ours has no such page
});

test("add a subject and a paper, use it, and share it with a classmate", async ({ browser, contextOptions, isMobile }) => {
  const course = `B.Test ${unique()}`;
  const { context, page, refused } = await student(browser, contextOptions, course);
  await expectClean(page, "empty list");

  // ---- the subject, its topics sorted from a pasted syllabus
  await page.getByRole("link", { name: "add a new subject" }).click();
  const says = page.locator("form p[role=status]").last();
  await page.getByRole("button", { name: "add the subject" }).click();
  await expect(says).toHaveText("what's the subject called?");
  await page.getByLabel("name", { exact: true }).fill("Data Structures and Algorithms for Engineers");
  await page.getByLabel("topics", { exact: true }).fill("Heaps, and priority queues\nTries");
  await expect(page.getByText("2 topics", { exact: true })).toBeVisible(); // a comma splits nothing
  await page.getByRole("button", { name: "add the subject" }).click();
  await expect(says).toHaveText("at least 3 topics, one per line.");
  await page.getByLabel("topics", { exact: true }).fill("Unit 1. Linear structures: stacks, queues. Unit 2. Trees and graphs.");
  await page.getByRole("button", { name: "sort my syllabus" }).click();
  await expect(page.getByText(/13 topics, sorted by an AI/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel("topics", { exact: true })).toHaveValue(/^Linear structures:\nData structure basics/);
  await expectClean(page, "new subject");
  await page.getByRole("button", { name: "add the subject" }).click();

  await expect(page).toHaveURL(/\/s\/my[a-z2-7]{10}\/papers$/); // nothing to count yet
  const code = /my[a-z2-7]{10}/.exec(page.url())![0];
  await expect(page.getByText("no papers yet. add one and the radar starts.")).toBeVisible();
  await expectClean(page, "no papers");

  // ---- a paper: a PDF and a photo, the top of a page covered, a page left out
  await page.getByRole("link", { name: "add a paper" }).click();
  await expect(page.getByRole("heading", { name: "add a paper." })).toBeVisible();
  const picker = page.getByLabel(/pick a PDF or photos|add more pages/);
  await picker.setInputFiles({ name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("no") });
  await expect(page.getByText("that's not a PDF or a photo")).toBeVisible();
  await picker.setInputFiles({ name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 nope") });
  await expect(page.getByText("that PDF didn't open")).toBeVisible();
  await picker.setInputFiles({ name: "ds.pdf", mimeType: "application/pdf", buffer: pdf(["Seat number 1234567", "Second page"]) });
  await expect(page.getByRole("list", { name: "2 pages" })).toBeVisible({ timeout: 15_000 });
  const photo = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 1200;
      c.height = 1600;
      const x = c.getContext("2d")!;
      x.fillStyle = "#eee";
      x.fillRect(0, 0, 1200, 1600);
      return c.toDataURL("image/png").split(",")[1]!;
    }),
    "base64",
  );
  await picker.setInputFiles({ name: "page.png", mimeType: "image/png", buffer: photo });
  await expect(page.getByRole("list", { name: "3 pages" })).toBeVisible();
  await page.getByRole("button", { name: "look at page 1 or cover a part of it" }).click();
  const dialog = page.getByRole("dialog", { name: "Page 1" });
  await expectClean(page, "one page, big");
  await dialog.getByRole("button", { name: "cover the top" }).click();
  const canvas = (await dialog.getByRole("img", { name: "Page 1 of your paper" }).boundingBox())!;
  await page.mouse.move(canvas.x + canvas.width * 0.2, canvas.y + canvas.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width * 0.6, canvas.y + canvas.height * 0.7, { steps: 4 });
  await page.mouse.up();
  await dialog.getByRole("button", { name: "done" }).click();
  await expect(page.getByText("page 1, covered")).toBeVisible();
  await page.getByRole("button", { name: "leave out page 3" }).click();
  await expect(page.getByRole("list", { name: "2 pages" })).toBeVisible();

  const share = page.getByRole("button", { name: "share it and read it" });
  await share.click();
  await expect(page.getByText("which year is it from?")).toBeVisible();
  await page.getByLabel("year").selectOption("2024");
  await page.getByLabel("exam", { exact: true }).selectOption("endsem");
  await page.getByLabel("keep it private").check();
  await expect(page.getByRole("button", { name: "read it, just for me" })).toBeVisible();
  await page.getByLabel("keep it private").uncheck();
  await expectClean(page, "a paper, ready to send");
  await share.click();
  await expect(page.getByText("being read. this can take a minute or two.")).toBeVisible();
  const mine = page.getByRole("link", { name: /end sem 2024/ });
  await expect(mine).toBeVisible({ timeout: 20_000 });
  await expect(mine).toContainText("yours · shared · not checked yet");
  await expect(mine).toContainText("2 questions need a topic");
  await expectClean(page, "one paper");

  // ---- the paper: pick the topics, see the covered page
  await mine.click();
  await page.getByRole("button", { name: "Applications of stacks" }).click();
  await expect(page.getByRole("heading", { name: "not sure about this one" })).toBeVisible();
  await page.getByRole("combobox", { name: "Topic of question 4(b)" }).first().selectOption("Threaded binary trees");
  await expect(page.getByRole("heading", { name: /not sure about/ })).toHaveCount(0);
  const first = page.getByRole("img", { name: "Page 1 of the paper" });
  await first.scrollIntoViewIfNeeded();
  await expect.poll(() => first.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(1000);
  // black where it was covered, white next to it: in the picture itself
  const shade = await first.evaluate((el) => {
    const img = el as HTMLImageElement;
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0);
    const at = (fx: number, fy: number) => x.getImageData(Math.floor(fx * c.width), Math.floor(fy * c.height), 1, 1).data[0]!;
    return { top: at(0.1, 0.05), drawn: at(0.4, 0.6), beside: at(0.9, 0.6) };
  });
  expect(shade.top).toBeLessThan(20);
  expect(shade.drawn).toBeLessThan(20);
  expect(shade.beside).toBeGreaterThan(235);
  await expectClean(page, "my paper");

  // ---- the same pages our own subjects have
  await page.goto(`/s/${code}`);
  await expect(page.getByText(/BASED ON 1 PAPER/)).toBeVisible();
  await expectClean(page, "radar");
  await page.goto(`/s/${code}/practice`);
  await expect(page.getByRole("button", { name: "show key points" })).toBeVisible();
  await expect(page.getByRole("button", { name: "flag this" })).toHaveCount(0);
  await expectClean(page, "practice");
  await page.goto(`/s/${code}/mock`);
  await page.getByRole("radio", { name: "80 marks" }).check();
  await expect(page.getByText(/not enough questions for a paper of 80 marks yet/)).toBeVisible();
  await expectClean(page, "no mock yet");
  await page.getByRole("radio", { name: "40 marks" }).check();
  await page.getByRole("button", { name: /^lock in/ }).click();
  await expect(page.getByRole("button", { name: "done, mark it" })).toBeVisible();
  const paperText = await page.locator("[data-print=paper]").innerText();
  await page.reload();
  await expect(page.getByRole("button", { name: "done, mark it" })).toBeVisible();
  expect((await page.locator("[data-print=paper]").innerText()).replace(/\s+/g, " ")).toBe(paperText.replace(/\s+/g, " "));
  for (const path of ["wrapped", "receipt"]) {
    await page.goto(`/s/${code}/${path}`);
    await expect(page.getByText(/MSU/)).toHaveCount(0);
    await expectClean(page, path);
  }
  await page.goto("/");
  if (isMobile) {
    await expect(page.getByRole("button", { name: "Data Structures and Algorithms for Engineers, 1 paper", expanded: true })).toBeVisible();
    await expect(page.getByText("One paper in. Add another one to see what comes back.")).toBeVisible();
    await expect(page.getByRole("link", { name: "see what repeats" })).toHaveAttribute("href", `/s/${code}`);
  } else await expect(page.getByRole("link", { name: /Data Structures and Algorithms for Engineers/ })).toHaveAttribute("href", `/s/${code}`);
  await expectClean(page, "home with a subject");

  // ---- a classmate
  const other = await student(browser, contextOptions, course);
  await other.page.getByRole("button", { name: /Data Structures and Algorithms.*1 paper · 13 topics · 1 student/ }).click();
  await expect(other.page).toHaveURL(new RegExp(`/s/${code}$`));
  await other.page.goto(`/s/${code}/papers`);
  await expect(other.page.getByRole("link", { name: "change the topics" })).toHaveCount(0);
  await other.page.getByRole("link", { name: /end sem 2024.*from your course/ }).click();
  await expect(other.page.getByRole("button", { name: /delete|stop sharing/ })).toHaveCount(0);
  await other.page.getByRole("button", { name: "it's the real paper" }).click();
  await expect(other.page.getByText("You said this is the real paper. Thanks.")).toBeVisible();
  await expectClean(other.page, "a classmate's paper");
  await other.page.getByRole("button", { name: "report it" }).click();
  await expectClean(other.page, "report");
  await other.page.getByLabel("there's a name or a number of a person on it").check();
  await other.page.getByRole("button", { name: "send it" }).click();
  // one report about a name hides it from everyone but the student who added it
  await expect(other.page.getByRole("heading", { name: "gone." }).or(other.page.getByText("You reported this one."))).toBeVisible();

  await page.goto(`/s/${code}/papers`);
  await expect(page.getByRole("link", { name: /end sem 2024/ })).toContainText("reported, so others can't see it now");

  // ---- the admin looks and brings it back
  const desk = await context.newPage();
  await desk.goto("/admin");
  await desk.getByLabel("admin token").fill("e2e-only-admin-token-0000");
  await desk.getByRole("button", { name: "open" }).click();
  const report = desk.getByRole("listitem").filter({ hasText: "Data Structures and Algorithms for Engineers, end sem 2024" }).last();
  await report.getByRole("button", { name: "look at it" }).click();
  await expect(report.getByRole("img", { name: "Page 2" })).toBeVisible();
  await expectClean(desk, "admin");
  await report.getByRole("button", { name: "it's fine" }).click();
  await expect(desk.getByText("it's back.")).toBeVisible();

  // ---- take it back, delete it, leave. The classmate reported it, so their "it's real" is gone too.
  await page.reload();
  await page.getByRole("link", { name: /end sem 2024.*not checked yet/ }).click();
  page.on("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "stop sharing it" }).click();
  await expect(page.getByText(/yours · only you see it/)).toBeVisible();
  await expect(page.getByRole("img", { name: /of the paper/ })).toHaveCount(0);
  await page.getByRole("button", { name: "delete it" }).click();
  await expect(page.getByText("no papers yet. add one and the radar starts.")).toBeVisible();
  await page.getByRole("link", { name: "change the topics" }).click();
  await expect(page.getByLabel("topics", { exact: true })).toHaveValue(/^Linear structures:/);
  await expectClean(page, "edit the topics");
  await page.getByRole("button", { name: "save the topics" }).click();
  await page.getByRole("button", { name: "leave this subject" }).click();
  await expect(page.getByText("nothing here yet.")).toBeVisible();

  expect([...refused, ...other.refused]).toEqual([]);
  await Promise.all([context.close(), other.context.close()]);
});
