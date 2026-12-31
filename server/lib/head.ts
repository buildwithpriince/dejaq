// What a page says about itself before any script runs: for search engines and for link previews
// (WhatsApp, Instagram, Telegram read only the HTML). The app still names each page in the tab
// once it has loaded (Nav.tsx). Every word here comes from our own data, never from the address.

import { CATALOG } from "../../shared/catalog.js";
import { countedPage, type PageName } from "../../shared/numbers.js";
import type { SubjectStore } from "./subjects.js";

/** The words every preview carries (CLAUDE.md, non-negotiable 1). */
const NOT_A_PREDICTION = "Patterns from past papers, not a prediction.";
const SITE = "déjà q";
export const PREVIEW_IMAGE = { path: "/og.png", width: 1200, height: 630, alt: "déjà q: you've seen this question before." };

export type Head = { title: string; description: string; index: boolean; status: 200 | 404 };

const span = (years: number[]) => (years.length > 1 ? `${years[0]}–${years.at(-1)}` : String(years[0] ?? ""));

const HOME: Head = {
  title: `${SITE}: past exam papers, sorted by what repeats`,
  description: `Find the exam questions that keep coming back, take a mock paper made from them, and practise until they stick. ${NOT_A_PREDICTION}`,
  index: true,
  status: 200,
};

/** Pages that belong to one person or one link: fine to open and share, but not for search results. */
const PRIVATE: ReadonlySet<PageName> = new Set(["papers", "add-paper", "subjects", "new-subject", "join-squad", "login", "invite", "unlock", "stamps", "judge"]);

const PLAIN: Partial<Record<PageName, [string, string]>> = {
  focus: ["lock in: a focus timer for studying", "A focus timer that counts your study time and keeps your streak."],
  break: ["brain break: Paper Toss", "A two minute paper toss game for between study sessions."],
  squad: ["squad: study together", "Lock in with your friends: see who is studying right now, and keep a streak together."],
  passport: ["your study passport", "Stamps for the subjects you studied, the mocks you sat and the streaks you kept."],
  privacy: ["privacy: what we keep", "What déjà q keeps about you, what it never asks for, and how to delete all of it."],
  "join-squad": ["join my squad", "A friend wants you in their study squad. Open it to lock in together."],
  invite: ["your friend saved you a seat", "A friend shared déjà q with you: the exam questions that keep coming back."],
  judge: ["the judge's tour", "Seven short stops through déjà q: no login, nothing to add."],
  login: ["log in", "Log in to add your own subjects and papers."],
};

export function headFor(pathname: string, subjects: SubjectStore): Head {
  const at = countedPage(pathname);
  if (!at) return { title: `admin · ${SITE}`, description: HOME.description, index: false, status: 200 };
  if (at.page === "not-found") return { title: `page not found · ${SITE}`, description: HOME.description, index: false, status: 404 };
  if (at.page === "home") return HOME;

  if (/^\/s\//.test(pathname)) {
    const code = /^\/s\/([^/]+)/.exec(pathname)![1]!.toLowerCase();
    const data = subjects.files.get(code);
    const entry = CATALOG.find((c) => c.code === code);
    // A subject a student added, or one of ours without papers yet: no words we could stand behind.
    if (!data || !entry || PRIVATE.has(at.page)) return { title: `a subject on ${SITE}`, description: HOME.description, index: false, status: 200 };
    const papers = `${data.papers.length} past ${entry.name} papers (${span(data.years)})`;
    const open = entry.access === "open";
    const pages: Partial<Record<PageName, [string, string]>> = {
      radar: [`${entry.name} past papers: what repeats`, `${papers}, sorted by topic: which questions keep coming back, and how often.`],
      repeats: [`${entry.name}: questions that repeat`, `Every ${entry.name} question that came back, across ${papers}.`],
      mock: [`${entry.name} mock paper`, `A timed ${entry.name} mock paper made from ${papers}, marked by you.`],
      practice: [`practise ${entry.name} questions`, `Practise the ${entry.name} questions from ${papers}, the ones that repeat first.`],
      wrapped: [`${entry.name}, wrapped`, `The ${entry.name} exam in five slides, from ${papers}.`],
      receipt: [`${entry.name} receipt`, `What the ${entry.name} exam is made of, from ${papers}.`],
      plan: [`${entry.name} exam countdown`, `Pick your exam date and get a day-by-day ${entry.name} plan, the topics asked most in ${papers} first.`],
    };
    const [title, description] = pages[at.page] ?? pages.radar!;
    return { title: `${title} · ${SITE}`, description: `${description} ${NOT_A_PREDICTION}`, index: open, status: 200 };
  }

  const plain = PLAIN[at.page];
  return {
    title: plain ? `${plain[0]} · ${SITE}` : `${SITE}`,
    description: plain ? plain[1] : HOME.description,
    index: !PRIVATE.has(at.page) && plain !== undefined,
    status: 200,
  };
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The tags that go in place of index.html's own title and description. */
export function headTags(head: Head, pathname: string, base: string): string {
  const url = `${base}${pathname === "/" ? "/" : pathname.replace(/\/+$/, "")}`;
  const meta = (attr: "name" | "property", key: string, value: string) => `<meta ${attr}="${key}" content="${escape(value)}" />`;
  return [
    `<title>${escape(head.title)}</title>`,
    meta("name", "description", head.description),
    head.index ? `<link rel="canonical" href="${escape(url)}" />` : meta("name", "robots", "noindex"),
    meta("property", "og:site_name", SITE),
    meta("property", "og:type", "website"),
    meta("property", "og:title", head.title),
    meta("property", "og:description", head.description),
    meta("property", "og:url", url),
    meta("property", "og:image", `${base}${PREVIEW_IMAGE.path}`),
    meta("property", "og:image:width", String(PREVIEW_IMAGE.width)),
    meta("property", "og:image:height", String(PREVIEW_IMAGE.height)),
    meta("property", "og:image:alt", PREVIEW_IMAGE.alt),
    meta("name", "twitter:card", "summary_large_image"),
  ].join("\n    ");
}

const TITLE = /<title>[^<]*<\/title>/;
const DESCRIPTION = /\s*<meta name="description"[^>]*>/;

/** index.html with this page's tags in place of its own title and description. Unchanged if it has no title. */
export function withHead(html: string, tags: string): string {
  return TITLE.test(html) ? html.replace(DESCRIPTION, "").replace(TITLE, tags) : html;
}

/** What search engines may read, and where the list of pages is. */
export function robotsTxt(base: string): string {
  return ["User-agent: *", "Disallow: /api/", "Disallow: /admin", "Disallow: /i/", "Disallow: /squad/join/", "", `Sitemap: ${base}/sitemap.xml`, ""].join("\n");
}

/** Home, privacy, and every page of our open subjects that have papers. */
export function sitemapXml(base: string, subjects: SubjectStore): string {
  const paths = ["/", ...CATALOG.filter((c) => c.access === "open" && subjects.files.has(c.code)).flatMap((c) => ["", "/repeats", "/mock", "/practice"].map((p) => `/s/${c.code}${p}`)), "/privacy"];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...paths.map((p) => `  <url><loc>${escape(base + p)}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n");
}
