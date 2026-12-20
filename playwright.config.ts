import { defineConfig, devices } from "@playwright/test";

// E2E_BASE_URL=https://dejaq.embarko.app npm run e2e   (live)
// npm run e2e                                          (local `npm start`)
// On the live site: a full run makes about 130 API requests and the server allows 300 per 15 min
// per IP, so running it back to back soon fails with 429s: restart the local server first.
// Uses the installed Microsoft Edge, so no browser download is needed.
// The server's limit is per address, so every local worker gets its own (the live proxies ignore this).
const part = () => 1 + Math.floor(Math.random() * 250);
const live = /^https:/.test(process.env.E2E_BASE_URL ?? "");

export default defineConfig({
  // The stand-ins for the AI that reads uploads, and for Supabase and Google (see e2e/server.env). Never against the live site.
  ...(live ? {} : {
        webServer: [
          { command: "node e2e/fake-gemini.mjs", url: "http://127.0.0.1:3101", reuseExistingServer: true },
          { command: "node e2e/fake-supabase.mjs", url: "http://127.0.0.1:3102", reuseExistingServer: true },
        ],
      }),
  testDir: "e2e",
  timeout: 30_000,
  retries: 0,
  // Three projects in parallel starve the axe-core runs on a laptop and time out.
  workers: 4,
  reporter: "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    // The worker would answer instead of the server. offline.spec.ts turns it on.
    serviceWorkers: "block",
    ...(live ? {} : { extraHTTPHeaders: { "X-Forwarded-For": `10.${part()}.${part()}.8, 10.0.0.1` } }),
    channel: process.env.E2E_CHANNEL ?? "msedge",
    ...devices["iPhone 13"],
    defaultBrowserType: "chromium",
    viewport: { width: 390, height: 844 },
  },
  projects: [
    { name: "390", use: { viewport: { width: 390, height: 844 } } },
    { name: "360", use: { viewport: { width: 360, height: 780 } } },
    // PC (Phase 3.5): a mouse, no touch. desktop.spec.ts also walks the other widths.
    { name: "1440", use: { ...devices["Desktop Edge"], viewport: { width: 1440, height: 900 } } },
  ],
});
