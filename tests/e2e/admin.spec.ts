/** Administration, avec de fausses réponses : connexion, validation, création, largeurs. */
import { expect, test } from "@playwright/test";

import { debordements, LARGEURS } from "./debordements";
import { ALERTE, connecter, dans, fauxAdmin, LIEN, LIGNE, NOM } from "./faux-admin";
import { ALLER } from "./faux-supabase";

test("connexion, puis validation d'une réservation", async ({ page }) => {
  const { faux } = await fauxAdmin(page);
  await connecter(page);
  await expect(page.getByText("Cette référence figure déjà")).toBeVisible();
  // L'étudiant a choisi l'acompte, mais tout le tarif est arrivé.
  await expect(page.getByRole("button", { name: "Acompte 1 500 F" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Tout 8 500 F" }).click();
  await page.getByRole("button", { name: "Valider", exact: true }).click();
  await expect(page.getByText(`${NOM} : billet envoyé`)).toBeVisible();
  await expect(page.getByText("Tout est à jour.")).toBeVisible();
  expect(faux.appels.find(([f]) => f === "admin_validate")![1]).toEqual({
    p_booking_id: "b1",
    p_passenger_ids: null,
    p_deposit: false,
  });
});

test("un seul lien Wave, dans les réglages", async ({ page }) => {
  const { faux, etat } = await fauxAdmin(page);
  etat.lien = null;
  await connecter(page);
  await page.goto("/admin/voyages/nouveau");
  await page.getByRole("link", { name: "lien Wave dans les réglages" }).click();
  await expect(page.getByText("sans lui, aucune caravane ne peut être publiée")).toBeVisible();

  const champ = page.getByLabel("Mon lien de paiement Wave");
  await champ.fill("https://exemple.sn/payer");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Collez votre lien Wave.")).toBeVisible();
  // Collé avec un montant : il est retiré.
  await champ.fill(`${LIEN}?amount=8000`);
  await page.getByLabel("Acompte par passager").fill("2000");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Réglages enregistrés")).toBeVisible();
  expect(faux.appels.find(([f]) => f === "admin_update_settings")![1].p_payload).toMatchObject({
    wave_link: LIEN,
    deposit_amount: 2000,
  });
  await expect(page.getByRole("link", { name: "Essayer mon lien avec 100 F" })).toHaveAttribute(
    "href",
    `${LIEN}?amount=100`,
  );
});

test("créer une caravane, sans lien de paiement à saisir", async ({ page }) => {
  const { faux } = await fauxAdmin(page);
  await connecter(page);
  await page.goto("/admin/voyages/nouveau");
  // Proposés d'après la dernière caravane et la ligne
  await expect(page.getByLabel(/Lien/)).toHaveCount(0);
  await expect(page.getByLabel("Places")).toHaveValue("60");
  await expect(page.getByLabel("Heure d'embarquement")).toHaveValue("15:30");
  await expect(page.getByText("2 arrêts avec leur prix.")).toBeVisible();
  await page.getByRole("button", { name: "Ziguinchor → Mbour → Dakar" }).click();
  await expect(page.getByLabel("Heure d'embarquement")).toHaveValue("17:30");
  const jour = dans(240).slice(0, 10);
  await page.getByLabel("Date du départ").fill(jour);
  await page.getByLabel("Heure du départ").fill("19:30");
  await page.getByRole("button", { name: "Créer et publier" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/voyages/${ALLER.id}$`));
  const [, envoi] = faux.appels.find(([f]) => f === "admin_create_trip")!;
  expect(envoi.p_payload).toEqual({
    bus_label: "Bus 1",
    route_id: LIGNE.id,
    direction: "from_campus",
    departure_at: `${jour}T19:30:00.000Z`,
    boarding_time: "17:30",
    registration_closes_at: `${jour}T18:30:00.000Z`,
    capacity: 60,
    is_published: true,
  });
});

test("arrêts et tarifs : prix, arrêts et points d'embarquement", async ({ page }) => {
  const { faux } = await fauxAdmin(page);
  await connecter(page);
  await page.goto("/admin/voyages");
  await page.getByRole("link", { name: "Arrêts et tarifs" }).click();
  await expect(page.getByText("1 arrêt n'a pas encore de prix")).toBeVisible();
  await page.getByRole("textbox", { name: "Tarif de l'arrêt 3" }).fill("8000");
  // Un nouveau point à Dakar, avec son prix
  await page.getByText("Points d'embarquement et tarifs (1)").first().click();
  await page.getByRole("button", { name: "Ajouter un point d'embarquement" }).first().click();
  await page.getByRole("textbox", { name: "Point 2 de Dakar", exact: true }).fill("Sédiment");
  await page.getByRole("textbox", { name: "Tarif du point 2 de Dakar" }).fill("9000");
  // Un arrêt sans nom est refusé, puis supprimé
  await page.getByRole("button", { name: "Ajouter un arrêt" }).click();
  await page.getByRole("button", { name: "Enregistrer le trajet" }).click();
  await expect(page.getByText("Un arrêt n'a pas de nom.")).toBeVisible();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page.getByRole("button", { name: "Monter Poste Keur Ayib" }).click();

  // Quitter sans enregistrer demande une confirmation.
  await page
    .getByRole("combobox", { name: "Université" })
    .selectOption({ label: "Université de Kolda" });
  await page.getByRole("button", { name: "Rester ici" }).click();
  await page.getByRole("button", { name: "Enregistrer le trajet" }).click();
  await expect(page.getByText("Trajet enregistré, 2 caravanes mises à jour")).toBeVisible();
  const [, envoi] = faux.appels.find(([f]) => f === "admin_save_route")!;
  expect(envoi).toEqual({
    p_route_id: LIGNE.id,
    p_version: 1,
    p_payload: {
      university_id: "ziguinchor",
      cities: ["Dakar", "Mbour"],
      stops: [
        {
          name: "Dakar",
          fare: 8500,
          points: [
            { name: "Bountou Pikine", fare: null, was: "Bountou Pikine" },
            { name: "Sédiment", fare: 9000 },
          ],
        },
        { name: "Poste Keur Ayib", fare: 8000, points: [] },
        { name: "Mbour", fare: 8500, points: [{ name: "Pamecas", fare: 8000, was: "Pamecas" }] },
      ],
    },
  });
  await expect(page.getByRole("button", { name: "Enregistrer le trajet" })).toBeDisabled();
});

test("relier le compte Wave : plus de paiement à vérifier", async ({ page }) => {
  const { faux, etat } = await fauxAdmin(page);
  await connecter(page);
  await page.goto("/admin/reglages/paiement");
  await expect(page.getByText("Validation manuelle", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Relier mon compte Wave" }).click();
  await expect(page.getByText("Relié : paiement automatique")).toBeVisible();
  expect(faux.appels.find(([f]) => f === "admin_update_settings")![1]).toEqual({
    p_payload: { wave_auto: true },
  });

  // Reste à traiter : l'argent reçu trop tard.
  etat.attente = false;
  etat.alertes = [ALERTE];
  await page.goto("/admin");
  await expect(page.getByText("Personne n'est en train de payer.")).toBeVisible();
  await expect(page.getByText(/le bus s'est rempli/)).toBeVisible();
  await page.getByRole("button", { name: "C'est réglé" }).click();
  await expect(page.getByText(/le bus s'est rempli/)).toHaveCount(0);
  expect(faux.appels.find(([f]) => f === "admin_handle_wave_payment")![1]).toEqual({ p_id: "w1" });
});

test("un agent ne voit ni création, ni corbeille, ni réglages", async ({ page }) => {
  await fauxAdmin(page, "agent");
  await connecter(page);
  await page.goto("/admin/voyages");
  await expect(page.getByRole("heading", { name: "Bus 1" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Nouvelle caravane" })).toHaveCount(0);
  await page.goto(`/admin/voyages/${ALLER.id}`);
  await expect(page.getByRole("link", { name: "Liste et Excel" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mettre à la corbeille" })).toHaveCount(0);
  await page.goto("/admin/reglages");
  await expect(page.getByText("Les autres réglages sont réservés au responsable.")).toBeVisible();
});

test("déconnexion après 15 minutes sans geste", async ({ page }) => {
  await fauxAdmin(page);
  await connecter(page);
  await page.evaluate(() => {
    localStorage.setItem("bdt.admin.activite", String(Date.now() - 16 * 60_000));
    document.dispatchEvent(new Event("visibilitychange")); // retour sur la page
  });
  await expect(page.getByText("après une longue inactivité")).toBeVisible();
  expect(
    await page.evaluate(() => Object.keys(localStorage).filter((k) => /^sb-/.test(k))),
  ).toEqual([]);
});

test("aucune page de l'administration ne déborde", async ({ page }, info) => {
  test.slow();
  const { etat } = await fauxAdmin(page);
  etat.alertes = [ALERTE];
  await connecter(page);
  for (const adresse of [
    "",
    "/voyages",
    "/voyages/nouveau",
    `/voyages/${ALLER.id}`,
    `/voyages/${ALLER.id}/modifier`,
    `/voyages/${ALLER.id}/liste`,
    "/scanner",
    "/passagers",
    `/passagers?passager=p1`,
    "/reglages",
    "/lignes",
    "/lignes?universite=ziguinchor&ligne=nouvelle",
    "/reglages/paiement",
    "/reglages/contacts",
    "/reglages/responsable",
    "/reglages/journal",
    "/reglages/notifications",
  ]) {
    await page.goto(`/admin${adresse}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeAttached();
    await page.waitForLoadState("networkidle");
    // Tout est déplié : le texte caché est contrôlé aussi.
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
    for (const width of LARGEURS[info.project.name as keyof typeof LARGEURS]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await debordements(page), `/admin${adresse} à ${width} px`).toEqual([]);
    }
  }
});
