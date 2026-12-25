import { expect, test } from "@playwright/test";

import { ALLER, fauxSupabase, VERS_KOLDA } from "./faux-supabase";

test("l'accueil affiche la marque et les quatre universités", async ({ page }) => {
  await fauxSupabase(page);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByRole("banner")).toContainText("BROM DAROU TRAVEL");
  await expect(page.getByRole("banner")).toContainText("CARAVANE ETUDIANTES");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Réservez par université");
  await expect(page.getByRole("link", { name: /Université de Ziguinchor/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Université de Kolda/ })).toBeVisible();
  // Fermées : affichées, mais on ne peut pas y entrer.
  await expect(page.getByText("Indisponible pour l'instant")).toHaveCount(2);
  await expect(page.getByRole("link", { name: /Bambey|Thiès/ })).toHaveCount(0);
});

test("on navigue entre les pages sans recharger le site", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Informations" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/informations$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("responsable");
  await page.getByRole("link", { name: "Avantages" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("avantages");
});

test("une adresse ouverte directement fonctionne, une adresse inconnue est expliquée", async ({
  page,
}) => {
  await page.goto("/informations/engagements");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("engagements");
  await page.goto("/nimporte-quoi");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page introuvable");
});

test("les trajets d'une université, dans les deux sens", async ({ page }) => {
  await fauxSupabase(page);
  await page.goto("/");
  await page.getByRole("link", { name: /Université de Ziguinchor/ }).click();
  await expect(page).toHaveURL(/\/universites\/ziguinchor$/);
  const dakar = page.getByRole("region", { name: "Dakar → Mbour → Ziguinchor" });
  await expect(dakar.getByRole("article")).toHaveCount(1);
  // Un bus complet ne peut pas être réservé.
  const saintLouis = page.getByRole("region", { name: "Saint-Louis → Louga → Ziguinchor" });
  await expect(saintLouis.getByRole("button", { name: "Complet" })).toBeDisabled();
  await expect(saintLouis.getByRole("link", { name: "Réserver" })).toHaveCount(0);
  await expect(page.getByText("Touba → Ziguinchor")).toBeVisible(); // sans départ pour l'instant

  await page.getByRole("button", { name: "Depuis Ziguinchor" }).click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("article")).toContainText("Il en reste");
});

test("deux bus partent à la même heure vers deux universités", async ({ page }) => {
  await fauxSupabase(page);
  expect(ALLER.departure_at).toBe(VERS_KOLDA.departure_at);
  await page.goto("/universites/kolda");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("article")).toContainText("Kolda");
  await expect(page.getByRole("article").getByRole("link", { name: "Réserver" })).toHaveAttribute(
    "href",
    `/reserver/${VERS_KOLDA.id}`,
  );
});

test("une université fermée est expliquée, une adresse inconnue aussi", async ({ page }) => {
  await fauxSupabase(page);
  await page.goto("/universites/thies");
  await expect(page.getByText("Les réservations ouvriront bientôt")).toBeVisible();
  await page.goto("/universites/inconnue");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Université introuvable");
});

test("une panne de réseau est expliquée, avec un bouton pour réessayer", async ({ page }) => {
  await page.route("**/rest/v1/rpc/get_public_universities", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByText("Connexion impossible.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Réessayer" })).toBeVisible();
});
