import { defineConfig, devices } from "@playwright/test";

/** Port réservé aux tests : « npm run dev » peut rester ouvert sur le port 3000. */
const SITE = "http://localhost:3100";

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
    baseURL: SITE,
    locale: "fr-FR",
    timezoneId: "Africa/Dakar",
    trace: "on-first-retry",
    // Le travail en arrière-plan (public/sw.js) garde des fichiers d'un test à l'autre :
    // il n'est permis que dans les tests qui le contrôlent.
    serviceWorkers: "block",
    // Navigateur installé par « npx playwright install chromium »
    channel: "chromium",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "bureau", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    // « --mode development » : toujours le projet de test, jamais .env.production.
    command: "npx vite build --mode development && npx vite preview --port 3100 --strictPort",
    url: SITE,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
