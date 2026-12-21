// Draws public/og.png, the picture in link previews (WhatsApp, Instagram, Google): 1200×630.
// Run it again only when the words or the look change: node scripts/preview-image.mjs
// Uses the browser Playwright already has (Edge) and our own self-hosted font, nothing from outside.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const font = (path) => readFileSync(fileURLToPath(new URL(`../node_modules/${path}`, import.meta.url))).toString("base64");
const bricolage = font("@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-opsz-normal.woff2");

// WhatsApp shows a small square from the middle on phones, so everything that matters sits there.
const html = `<!doctype html><html><head><style>
@font-face { font-family: B; src: url(data:font/woff2;base64,${bricolage}) format("woff2"); font-weight: 200 800; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; display: flex; flex-direction: column; align-items: center; justify-content: center;
  background: #ece9e1; color: #121212; font-family: B; text-align: center; }
.tag { padding: 12px 26px; border-radius: 99px; background: #c8f04b; font-size: 30px; font-weight: 800; letter-spacing: -0.02em; }
h1 { margin: 6px 0 0; font-size: 250px; font-weight: 800; line-height: 1; letter-spacing: -0.065em; }
h1 span { color: #e2412f; }
.line { margin-top: 18px; font-size: 52px; font-weight: 800; letter-spacing: -0.045em; }
.small { margin-top: 30px; color: #3a3a3a; font-size: 26px; font-weight: 600; letter-spacing: -0.01em; }
</style></head><body>
<p class="tag">past papers · what repeats</p>
<h1>déjà <span>q</span></h1>
<p class="line">you've seen this question before.</p>
<p class="small">patterns from past papers, not a prediction. study the full syllabus.</p>
</body></html>`;

const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
const out = fileURLToPath(new URL("../public/og.png", import.meta.url));
await page.screenshot({ path: out, type: "png" });
await browser.close();
console.log(`wrote ${out}`);
