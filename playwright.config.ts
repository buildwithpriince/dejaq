import { defineConfig, devices } from "@playwright/test";

// E2E_BASE_URL=https://dejaq.embarko.app npm run e2e   (live)
// npm run e2e                                          (local `npm start`)
// Uses the installed Microsoft Edge, so no browser download is needed.
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    channel: process.env.E2E_CHANNEL ?? "msedge",
    ...devices["iPhone 13"],
    defaultBrowserType: "chromium",
    viewport: { width: 390, height: 844 },
  },
  projects: [
    { name: "390", use: { viewport: { width: 390, height: 844 } } },
    { name: "360", use: { viewport: { width: 360, height: 780 } } },
  ],
});
