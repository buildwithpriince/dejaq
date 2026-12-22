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

const SLUG = "data-structures-and-algorithms-for";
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

  // The address shows a word made from the name, not the subject's code (src/lib/subjectCode.tsx).
  await expect(page).toHaveURL(new RegExp(`/s/${SLUG}/papers$`)); // nothing to count yet
  const code = await page.evaluate(async () => ((await (await fetch("/api/my/subjects")).json()) as { mine: { code: string }[] }).mine[0]!.code);
  expect(code).toMatch(/^my[a-z2-7]{10}$/);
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

  // ---- it tells you when it is done, on another page and after closing the app
  await page.goto("/focus");
  const done = page.getByRole("dialog", { name: "scan done." });
  await expect(done).toBeVisible({ timeout: 20_000 });
  await expect(done.getByRole("heading", { name: "2 questions need you" })).toBeVisible();
  await expect(done.getByText(/^end sem 2024: \d+ questions, \d+ marks\.$/)).toBeVisible();
  await expect(done.getByRole("listitem")).toHaveCount(2);
  await expectClean(page, "scan done");
  await done.getByRole("button", { name: "later" }).click();

  // ---- one way in for papers: the upload page knows this subject too, and leads to its own form
  await page.goto("/upload");
  await page.getByRole("combobox", { name: "subject" }).selectOption(code);
  await expect(page.getByText("pick the file")).toHaveCount(0);
  await expectClean(page, "upload for a subject of your own");
  await page.getByRole("link", { name: "add the pages" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${SLUG}/add$`));
  await page.goto(`/s/${code}/papers`);
  await expect(page).toHaveURL(new RegExp(`/s/${SLUG}/papers$`)); // an address with the code swaps to the word
  const mine = page.getByRole("link", { name: /end sem 2024/ });
  await expect(mine).toBeVisible({ timeout: 20_000 });
  await expect(mine).toContainText("yours · shared · not checked yet");
  await expect(mine).toContainText("2 questions need a topic");
  await expectClean(page, "one paper");
  await page.waitForTimeout(1500);
  await expect(done).toHaveCount(0); // once is enough

  // ---- the paper: pick the topics, see the covered page
  await mine.click();
  const sorting = page.getByRole("region", { name: "which topic is this?" });
  await expect(sorting.getByText("question 1 of 2")).toBeVisible();
  await expect(sorting.getByRole("button", { name: "back" })).toBeHidden();
  await expectClean(page, "sorting");
  if (!isMobile) {
    // the question, its answers and the whole page of the paper, without scrolling
    const screen = page.viewportSize()!;
    await page.evaluate(() => scrollTo(0, 0));
    await expect(sorting.getByRole("button", { name: "skip" })).toBeInViewport({ ratio: 1 });
    const sheet = (await page.getByRole("img", { name: "Page 1 of the paper" }).boundingBox())!;
    expect(sheet.height).toBeLessThan(screen.height);
    expect(sheet.width).toBeLessThan(screen.width / 2);
  }
  await sorting.getByRole("button", { name: "skip" }).click();
  await expect(sorting.getByText("question 2 of 2")).toBeVisible();
  await sorting.getByRole("button", { name: "back" }).click();
  await sorting.getByRole("button", { name: "Applications of stacks" }).click();
  await expect(sorting.getByText("question 2 of 2")).toBeVisible();
  await sorting.getByRole("button", { name: "back" }).click(); // the answer is still there, and can be changed
  await expect(sorting.getByRole("button", { name: "Applications of stacks" })).toHaveAttribute("aria-pressed", "true");
  await sorting.getByRole("button", { name: "next" }).click();
  await sorting.getByRole("button", { name: /^another topic.*question 4\(b\)$/ }).click();
  const topicList = page.getByRole("dialog", { name: "topic of 4(b)" });
  await expectClean(page, "all topics");
  await topicList.getByRole("searchbox").fill("zzz");
  await expect(topicList.getByText("no topic with that name")).toBeVisible();
  await topicList.getByRole("searchbox").fill("tree thread");
  await topicList.getByRole("button", { name: "Threaded binary trees" }).click();
  const sorted = page.getByRole("region", { name: "all sorted." });
  await expect(sorted.getByRole("link", { name: "see the radar" })).toHaveAttribute("href", `/s/${SLUG}`);
  await expectClean(page, "all sorted");

  // ---- page by page, and close up
  const pages = page.getByRole("region", { name: "The pages" });
  await pages.getByRole("button", { name: "next page" }).click();
  await expect(pages.getByText("page 2 of 2")).toBeVisible();
  await expect(page.getByRole("img", { name: "Page 2 of the paper" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Page 1 of the paper" })).toBeHidden();
  await pages.getByRole("button", { name: "look closer" }).click();
  const closer = page.getByRole("dialog", { name: "Page 2, big" });
  await closer.getByRole("button", { name: "bigger" }).click();
  await expectClean(page, "close up");
  await closer.getByRole("button", { name: "Close" }).click();
  await pages.getByRole("button", { name: "page before" }).click();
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
  await page.reload(); // both answers were saved
  await expect(page.getByRole("heading", { name: "end sem 2024." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "which topic is this?" })).toHaveCount(0);

  // ---- the way back and the way on
  await page.getByRole("link", { name: "back to all papers" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${SLUG}/papers$`));
  await page.getByRole("navigation", { name: "Before and after this page" }).getByRole("link", { name: "practice" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${SLUG}/practice$`));
  await page.getByRole("link", { name: "back to all subjects" }).click();
  await expect(page).toHaveURL(/\/subjects$/);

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
    await expect(page.getByRole("heading", { name: /wrapped|receipt/ }).first()).toBeAttached(); // read, so its animations have begun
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
  await expect(other.page).toHaveURL(new RegExp(`/s/${SLUG}$`));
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

// ---- the same pages with a real syllabus and a real paper, at the widths students have

const CODE = "myabcdefghij";
const PAPER = "a".repeat(32);
/** 71 topics, 28 questions, 10 of them unsure, with code in them: like the OOPJ paper that looked wrong on 21 Dec. */
function bigSubject(papers = 1) {
  const topics = Array.from({ length: 71 }, (_, i) => ({ unit: `Unit ${1 + Math.floor(i / 12)}: overview of basic object oriented programming concepts`, topic: `Machine dependent code and platform independent code ${i + 1}`, inCurrentSyllabus: true }));
  const code = 'Debug the following code. In case of correct code, write the output. In case of erroneous code, mention what is the error. class A { private void show() { System.out.println("Hello"); } } class B extends A { void show() { System.out.println("Hi"); } }';
  const questions = Array.from({ length: 28 }, (_, i) => ({ id: `q${i}`, paperId: `${CODE}-2025-endsem`, qno: `Q-${1 + Math.floor(i / 6)}.${"ABCDEF"[i % 6]}`, marks: 2.5, text: i % 2 ? "Differentiate between JDK, JRE, and JVM." : code, style: "theory", source: "upload" }));
  const matches = Object.fromEntries(questions.map((q, i) => [q.id, { options: i < 10 ? [{ topic: topics[i]!.topic, confidence: 0.6 }, { topic: topics[i + 1]!.topic, confidence: 0.58 }] : [{ topic: topics[i]!.topic, confidence: 0.96 }] }]));
  const content = { paper: { paperId: `${CODE}-2025-endsem`, year: 2025, session: "endsem", maxMarks: 70 }, questions, matches };
  const paper = { id: PAPER, content, mine: true, shared: true, takenDown: false, hidden: false, confirmed: 0, confirmedByMe: false, reportedByMe: false, pages: 2 };
  return { subject: { code: CODE, name: "Object Oriented Programming with Java", topics, canEdit: true, students: 1, papers: papers ? [paper] : [] }, jobs: [], canRead: true };
}

async function withBigSubject(page: Page, upload: object | null, papers = 1) {
  await page.route(`**/api/my/subjects/${CODE}`, (r) => r.fulfill({ json: bigSubject(papers) }));
  await page.route("**/api/my/papers/*/pages/*", (r) => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="2100"><rect width="1500" height="2100" fill="#ddd"/></svg>' }));
  await page.route(`**/api/uploads/${PAPER}`, (r) => (upload ? r.fulfill({ json: upload }) : r.fulfill({ status: 404, json: {} })));
  if (upload) await page.addInitScript(([id, code]) => localStorage.setItem("dq-reading", JSON.stringify([{ id, code }])), [PAPER, CODE] as const);
}

test("a big paper: the question, its answers and the page fit the screen together", async ({ page, isMobile }) => {
  await withBigSubject(page, null);
  await page.goto(`/s/${CODE}/papers/${PAPER}`);
  const sizes = isMobile ? [page.viewportSize()!] : [{ width: 1920, height: 940 }, { width: 1366, height: 768 }, { width: 1024, height: 768 }];
  for (const size of sizes) {
    const at = `${size.width}px`;
    await page.setViewportSize(size);
    await expect(page.getByText("question 1 of 10")).toBeVisible();
    const box = async (name: string) => (await page.getByRole("img", { name }).boundingBox())!;
    const sheet = await box("Page 1 of the paper");
    expect(sheet.height, `${at}: one page is never taller than the screen`).toBeLessThan(size.height * (isMobile ? 0.6 : 0.9));
    const name = page.getByText("Object Oriented Programming with Java", { exact: true });
    expect(await name.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), `${at}: the subject can be read`).toBeGreaterThanOrEqual(isMobile ? 19 : 26);
    if (!isMobile) {
      const skip = (await page.getByRole("button", { name: "skip" }).boundingBox())!;
      expect(skip.y + skip.height, `${at}: no scrolling to answer`).toBeLessThanOrEqual(size.height);
      expect(sheet.x, `${at}: the paper is beside it`).toBeGreaterThan(skip.x);
    }
    await expectClean(page, `${at} sorting`);
  }
  // 71 topics: the list scrolls inside its window, and the window keeps clear of the edges
  await page.getByRole("button", { name: /^another topic/ }).click();
  const list = page.getByRole("dialog", { name: "topic of Q-1.A" });
  const window_ = (await list.boundingBox())!;
  const scroll = (await list.getByRole("group", { name: "Topics" }).boundingBox())!;
  expect(window_.y).toBeGreaterThanOrEqual(12);
  expect(window_.y + window_.height).toBeLessThanOrEqual(page.viewportSize()!.height - 12);
  expect(scroll.y).toBeGreaterThan(window_.y + 80);
  expect(scroll.y + scroll.height).toBeLessThan(window_.y + window_.height);
  await expectClean(page, "71 topics");
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);

  // an answer that doesn't save comes back
  await page.route("**/api/my/papers/*/topic", (r) => r.fulfill({ status: 503, json: {} }));
  await page.getByRole("button", { name: "Machine dependent code and platform independent code 1", exact: true }).click();
  await expect(page.getByText("your answer for Q-1.A didn't save.")).toBeVisible();
  await expect(page.getByText("question 1 of 10")).toBeVisible();
  await expectClean(page, "not saved");

  await page.goto(`/s/${CODE}/papers`);
  await expect(page.getByText("10 questions need a topic")).toBeVisible();
  await expectClean(page, "its papers");
});

const UPLOAD = { id: PAPER, subject: CODE, year: 2025, purpose: "personal", problem: null, result: null, printedYear: null, createdAt: 0 };

test("scan done: ten questions to sort, not on top of a form, and gone once you go there", async ({ page }) => {
  await withBigSubject(page, { ...UPLOAD, status: "ready" });
  await page.goto(`/s/${CODE}/add`);
  await expect(page.getByRole("button", { name: "share it and read it" })).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(page.getByRole("dialog")).toHaveCount(0); // half a paper filled in: it waits
  await page.getByRole("link", { name: "back to papers" }).click();
  const done = page.getByRole("dialog", { name: "scan done." });
  await expect(done.getByRole("heading", { name: "10 questions need you" })).toBeVisible();
  await expect(done.getByText("and 7 more")).toBeVisible();
  await expect(done.getByRole("link", { name: "sort them now" })).toBeInViewport({ ratio: 1 });
  await expectClean(page, "ten to sort");
  await done.getByRole("link", { name: "sort them now" }).click();
  await expect(page).toHaveURL(new RegExp(`/papers/${PAPER}$`));
  await expect(page.getByText("question 1 of 10")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("dq-reading"))).toBeNull();
});

test("scan done: later counts at once, also when the page is left right then", async ({ page }) => {
  await withBigSubject(page, { ...UPLOAD, status: "ready" });
  await page.goto("/passport");
  const later = page.getByRole("dialog", { name: "scan done." }).getByRole("button", { name: "later" });
  await expect(later).toBeVisible();
  // read in the same moment as the tap, before the browser says the window has closed (GitHub, 21 Dec)
  const kept = await later.evaluate((el) => {
    (el as HTMLButtonElement).click();
    return localStorage.getItem("dq-reading");
  });
  expect(kept).toBeNull();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a scan that failed says why", async ({ page }) => {
  await withBigSubject(page, { ...UPLOAD, status: "failed", problem: "marks" }, 0);
  await page.goto("/passport");
  const failed = page.getByRole("dialog", { name: "that didn't scan." });
  await expect(failed.getByText(/the marks we read don't add up/)).toBeVisible();
  await expectClean(page, "failed");
  await failed.getByRole("button", { name: "not now" }).click();
  await expect(failed).toHaveCount(0);
});
