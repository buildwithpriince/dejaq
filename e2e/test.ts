// The server counts requests per address, and one address is good for about 300 in 15 minutes. Playwright
// reads its config once per worker, so an address made up there is shared by every test that worker runs:
// with few workers the last ones got a 429 (GitHub, 21 Dec). Here every test gets its own.

import { test as base } from "@playwright/test";

const LIVE = /^https:/.test(process.env.E2E_BASE_URL ?? "");
const part = () => 1 + Math.floor(Math.random() * 250);

export const test = base.extend({
  // The live site's proxies ignore this, so there it would only be noise.
  extraHTTPHeaders: async ({ extraHTTPHeaders }, use) =>
    use(LIVE ? extraHTTPHeaders : { ...extraHTTPHeaders, "X-Forwarded-For": `10.${part()}.${part()}.${part()}, 10.0.0.1` }),

  // A test can end while the page still asks for something. Where a page.route() was busy with that
  // answer, the browser throws it away and the finished test failed (GitHub, 21 Dec).
  page: async ({ page }, use) => {
    await use(page);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  },
});
