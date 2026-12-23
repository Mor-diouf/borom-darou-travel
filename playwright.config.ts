import { defineConfig, devices } from "@playwright/test";

/**
 * Tests de bout en bout (Phase 7) : mobile Android émulé + bureau.
 * Ils utilisent le projet Supabase de TEST (.env.local) et une version compilée du site.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3000",
    locale: "fr-FR",
    timezoneId: "Africa/Dakar",
    trace: "on-first-retry",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "bureau", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "npm run build && npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
