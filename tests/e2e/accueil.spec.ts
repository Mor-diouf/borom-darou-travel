import { expect, test } from "@playwright/test";

test("la page d'accueil affiche la marque", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Caravanes étudiantes");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
});
