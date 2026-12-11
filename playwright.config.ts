import { defineConfig, devices } from "@playwright/test";

// E2E runs against a seeded database (npm run db:seed). Locally, point E2E_BASE_URL at a running server;
// otherwise Playwright builds nothing and starts `npm run start` (run `npm run build` first).
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL, viewport: { width: 1440, height: 1000 }, trace: "off", screenshot: "only-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } }],
  webServer: process.env.E2E_BASE_URL ? undefined : { command: "npm run start", url: `${baseURL}/en`, reuseExistingServer: true, timeout: 120_000 },
});
