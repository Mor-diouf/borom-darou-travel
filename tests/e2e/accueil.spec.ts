import { expect, test } from "@playwright/test";

import { fauxSupabase, PLEIN } from "./faux-supabase";

test("l'accueil affiche la marque et les départs", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Caravanes étudiantes");
  // Les départs viennent de Supabase : soit des cartes, soit « Aucun départ ».
  await expect(
    page.getByRole("article").first().or(page.getByText("Aucun départ ouvert pour le moment.")),
  ).toBeVisible();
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

test("un bus complet ne peut pas être réservé", async ({ page }) => {
  (await fauxSupabase(page)).trips = [PLEIN];
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Complet" })).toBeDisabled();
  await expect(page.getByRole("article").getByRole("link", { name: "Réserver" })).toHaveCount(0);
});

test("on choisit le sens du voyage", async ({ page }) => {
  await fauxSupabase(page);
  await page.goto("/");
  await expect(page.getByRole("article")).toHaveCount(3);
  await page.getByRole("button", { name: "De Dakar" }).click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("article")).toContainText("Il en reste");
});

test("une panne de réseau est expliquée, avec un bouton pour réessayer", async ({ page }) => {
  await page.route("**/rest/v1/rpc/get_public_trips", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByText("Connexion impossible.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Réessayer" })).toBeVisible();
});
