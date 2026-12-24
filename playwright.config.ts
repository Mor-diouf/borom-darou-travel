import { defineConfig, devices } from "@playwright/test";

/**
 * Tests de bout en bout : mobile Android émulé + ordinateur.
 * Ils utilisent le projet Supabase de TEST (.env.local) et une version compilée du site.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3000",
    locale: "fr-FR",
    timezoneId: "Africa/Dakar",
    trace: "on-first-retry",
    // Navigateur installé par « npx playwright install chromium »
    channel: "chromium",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "bureau", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    // « --mode development » : toujours le projet de test, jamais .env.production.
    command: "npx vite build --mode development && npx vite preview",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
