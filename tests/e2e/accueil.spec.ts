import { expect, test } from "@playwright/test";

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

/** Remplace la réponse de Supabase : ces deux tests ne dépendent pas des données. */
const TRIPS = "**/rest/v1/rpc/get_public_trips";

test("un bus complet ne peut pas être réservé", async ({ page }) => {
  await page.route(TRIPS, (route) =>
    route.fulfill({
      json: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          bus_label: "Bus 1",
          origin: "Ziguinchor",
          departure_at: "2030-01-02T18:00:00Z",
          boarding_time: "16:00",
          capacity: 20,
          free_seats: 0,
          min_fare: 8000,
        },
      ],
    }),
  );
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Complet" })).toBeDisabled();
  await expect(page.getByRole("article").getByRole("link", { name: "Réserver" })).toHaveCount(0);
});

test("une panne de réseau est expliquée, avec un bouton pour réessayer", async ({ page }) => {
  await page.route(TRIPS, (route) => route.abort());
  await page.goto("/");
  await expect(page.getByText("Connexion impossible.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Réessayer" })).toBeVisible();
});
