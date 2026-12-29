/** Administration, avec de fausses réponses : connexion, validation, création, largeurs. */
import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { debordements, LARGEURS } from "./debordements";
import { ALERTE, connecter, dans, fauxAdmin, LIEN, NOM, PASSAGER } from "./faux-admin";
import { ALLER } from "./faux-supabase";

test("connexion, puis validation d'une réservation", async ({ page }) => {
  const { faux } = await fauxAdmin(page);
  await connecter(page);
  await expect(page.getByText("Cette référence figure déjà")).toBeVisible();
  await expect(page.getByText(/acompte/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Valider", exact: true }).click();
  await expect(page.getByText(`${NOM} : billet envoyé`)).toBeVisible();
  await expect(page.getByText("Tout est à jour.")).toBeVisible();
  expect(faux.appels.find(([f]) => f === "admin_validate")![1]).toEqual({
    p_booking_id: "b1",
    p_passenger_ids: null,
  });
});

test("un seul lien Wave, dans les réglages", async ({ page }) => {
  const { faux, etat } = await fauxAdmin(page);
  etat.lien = null;
  await connecter(page);
  await page.goto("/admin/voyages/nouveau?universite=ziguinchor");
  await page.getByRole("link", { name: "lien Wave dans les réglages" }).click();
  await expect(page.getByText("sans lui, aucune caravane ne peut être publiée")).toBeVisible();

  const champ = page.getByLabel("Mon lien de paiement Wave");
  await champ.fill("https://exemple.sn/payer");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Collez votre lien Wave.")).toBeVisible();
  // Collé avec un montant : il est retiré.
  await champ.fill(`${LIEN}?amount=8000`);
  await expect(page.getByLabel(/acompte/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Réglages enregistrés")).toBeVisible();
  expect(faux.appels.find(([f]) => f === "admin_update_settings")![1].p_payload).toMatchObject({
    wave_link: LIEN,
  });
  await expect(page.getByRole("link", { name: "Essayer mon lien avec 100 F" })).toHaveAttribute(
    "href",
    `${LIEN}?amount=100`,
  );
});

test("créer une caravane : départ, arrivée, arrêts, lieux de montée et prix", async ({ page }) => {
  const { faux } = await fauxAdmin(page);
  await connecter(page);
  await page.goto("/admin/voyages/nouveau?universite=ziguinchor");
  await expect(page.getByLabel(/Lien/)).toHaveCount(0);
  await expect(page.getByLabel("Places")).toHaveValue("60");
  // Rien n'est écrit d'avance, sauf l'université.
  await expect(page.getByLabel("Lieu de départ")).toHaveValue("");
  await expect(page.getByLabel("Lieu d'arrivée")).toHaveValue("Ziguinchor");
  const creer = page.getByRole("button", { name: "Créer et publier" });
  await creer.click();
  await expect(page.getByText("Indiquez le lieu de départ.")).toBeVisible();

  await page.getByLabel("Lieu de départ").fill("Dakar");
  await page.getByLabel("Prix, départ").fill("9000");
  await page.getByLabel("Lieu de montée 1, départ").fill("Colobane");
  await page.getByRole("button", { name: "Ajouter un lieu de montée" }).click();
  await page.getByLabel("Lieu de montée 2, départ").fill("Rond-point Liberté 6");
  await page.getByLabel("Prix du lieu 2, départ").fill("9500");
  for (const [n, nom] of [
    [1, "Kaolack"],
    [2, "Mbour"],
  ] as const) {
    await page.getByRole("button", { name: "Ajouter un arrêt" }).click();
    // Le nouvel arrêt est prêt à écrire, les autres se referment.
    const champ = page.getByRole("textbox", { name: `Arrêt ${n}`, exact: true });
    await expect(champ).toBeFocused();
    await champ.fill(nom);
    await expect(page.getByLabel(/^Prix, /)).toHaveCount(1);
  }
  await expect(page.getByRole("button", { name: /^Dakar.*2 lieux de montée.*dès/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Kaolack.*Prix manquant/ })).toBeVisible();
  await page.getByRole("button", { name: "Monter l'arrêt 2" }).click();
  await page.getByLabel("Prix, arrêt 1").fill("8500");
  const jour = dans(240).slice(0, 10);
  await page.getByLabel("Date du départ").fill(jour);
  await page.getByLabel("Heure du départ").fill("19:30");
  await creer.click();
  await expect(page.getByText("Kaolack : indiquez le prix.")).toBeVisible();
  // L'arrêt à compléter s'est rouvert tout seul.
  await page.getByLabel("Prix, arrêt 2").fill("7000");
  await page.getByRole("button", { name: "Terminé" }).click();
  await expect(page.getByLabel(/^Prix, /)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Kaolack.*7.000.F/ })).toBeVisible();

  // Quitter en pleine saisie demande une confirmation.
  await page.getByRole("link", { name: "Voyages" }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Rester ici" }).click();
  await creer.click();
  await expect(page).toHaveURL(new RegExp(`/admin/voyages/${ALLER.id}$`));
  const [, envoi] = faux.appels.find(([f]) => f === "admin_create_trip")!;
  expect(envoi.p_payload).toEqual({
    bus_label: "Bus 1",
    university_id: "ziguinchor",
    direction: "to_campus",
    stops: [
      {
        name: "Dakar",
        fare: 9000,
        points: [
          { name: "Colobane", fare: null },
          { name: "Rond-point Liberté 6", fare: 9500 },
        ],
      },
      { name: "Mbour", fare: 8500, points: [] },
      { name: "Kaolack", fare: 7000, points: [] },
    ],
    departure_at: `${jour}T19:30:00.000Z`,
    boarding_time: "15:30",
    registration_closes_at: `${jour}T18:30:00.000Z`,
    capacity: 60,
    is_published: true,
  });
});

test("ajouter un bus au retour : le trajet est repris, à l'envers", async ({ page }) => {
  const { faux } = await fauxAdmin(page);
  await connecter(page);
  await page.goto(`/admin/voyages/${ALLER.id}`);
  await page.getByRole("link", { name: "Ajouter un bus" }).click();
  await expect(page.getByLabel("Lieu de départ")).toHaveValue("Dakar");
  await page.getByRole("button", { name: "Depuis Ziguinchor" }).click();
  await expect(page.getByLabel("Lieu de départ")).toHaveValue("Ziguinchor");
  await expect(page.getByLabel("Lieu d'arrivée")).toHaveValue("Dakar");
  await expect(page.getByLabel("Heure d'embarquement")).toHaveValue("17:30");
  // Le rendez-vous habituel de l'université est proposé.
  await page.getByRole("button", { name: /^Ziguinchor.*1 lieu de montée/ }).click();
  await expect(page.getByLabel("Lieu de montée 1, départ")).toHaveValue("ENTRE-PAVILLON ABC");
  await page.getByLabel("Lieu de montée 1, départ").fill("Portail");
  await page.getByRole("button", { name: "Créer et publier" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/voyages/${ALLER.id}$`));
  const { p_payload } = faux.appels.find(([f]) => f === "admin_create_trip")![1];
  expect(p_payload).toMatchObject({
    direction: "from_campus",
    stops: [{ name: "Poste Keur Ayib" }, { name: "Mbour" }, { name: "Dakar", fare: 9000 }],
    campus_points: [{ name: "Portail" }],
  });
});

test("nouvelle caravane : vide, ou le trajet d'une autre à une nouvelle date", async ({ page }) => {
  const { faux } = await fauxAdmin(page);
  await connecter(page);
  await page.goto("/admin/voyages/nouveau");
  await page.getByRole("link", { name: /^Caravane vide/ }).click();
  await expect(page.getByLabel("Lieu de départ")).toHaveValue("");
  await page.goBack();
  await page.getByRole("link", { name: /Dakar/ }).click();
  await expect(page.getByLabel("Lieu de départ")).toHaveValue("Dakar");
  await expect(page.getByRole("button", { name: /^Mbour.*8.500.F/ })).toBeVisible();
  await expect(page.getByLabel("Nom du bus")).toHaveValue(ALLER.bus_label);
  // Il ne reste que la date.
  const creer = page.getByRole("button", { name: "Créer et publier" });
  await creer.click();
  await expect(page.getByText("Choisissez la date.")).toBeVisible();
  await page.getByLabel("Date du départ").fill(dans(240).slice(0, 10));
  await creer.click();
  await expect(page).toHaveURL(new RegExp(`/admin/voyages/${ALLER.id}$`));
  const { p_payload } = faux.appels.find(([f]) => f === "admin_create_trip")![1];
  expect(p_payload).toMatchObject({
    direction: "to_campus",
    stops: [{ name: "Dakar", fare: 9000 }, { name: "Mbour" }, { name: "Poste Keur Ayib" }],
  });
});

test("liste des passagers par lieu de montée, téléchargée en Excel et en PDF", async ({ page }) => {
  const { etat } = await fauxAdmin(page);
  etat.passager = { ...PASSAGER, status: "confirmed", paid_amount: 8500, remaining: 0 };
  await connecter(page);
  await page.goto(`/admin/voyages/${ALLER.id}`);
  await page.getByRole("link", { name: "Liste des passagers" }).click();
  await expect(page.getByText("Poste Keur Ayib · 1 passager")).toBeVisible();
  await expect(page.getByText("Bountou Pikine / Station Total · 1 passager")).toBeVisible();
  await expect(page.getByRole("row", { name: /77 123 45 67/ })).toContainText(NOM);
  const fichier = page.waitForEvent("download");
  await page.getByRole("button", { name: "Télécharger (Excel)" }).click();
  expect((await fichier).suggestedFilename()).toMatch(/^passagers-bus-1-.*\.xlsx$/);
  const pdf = page.waitForEvent("download");
  await page.getByRole("button", { name: "Télécharger (PDF)" }).click();
  expect((await pdf).suggestedFilename()).toMatch(/^passagers-bus-1-.*\.pdf$/);
  const contenu = await readFile(await (await pdf).path());
  expect(contenu.subarray(0, 5).toString()).toBe("%PDF-");
});

test("modifier une caravane : des passagers sont inscrits, seuls les arrêts changent", async ({
  page,
}) => {
  const { faux } = await fauxAdmin(page);
  await connecter(page);
  await page.goto(`/admin/voyages/${ALLER.id}/modifier`);
  await expect(page.getByLabel("Lieu de départ")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Depuis Ziguinchor" })).toBeDisabled();
  // Tout est refermé à l'ouverture ; on ouvre ce que l'on change.
  await expect(page.getByRole("button", { name: "Terminé" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Mbour/ }).click();
  await page.getByRole("button", { name: "Supprimer l'arrêt 1" }).click();
  await page.getByRole("button", { name: /^Dakar/ }).click();
  await page.getByLabel("Prix, départ").fill("9500");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/voyages/${ALLER.id}$`));
  const { p_payload } = faux.appels.find(([f]) => f === "admin_update_trip")![1];
  expect(p_payload).toMatchObject({
    stops: [
      { name: "Dakar", fare: 9500, was: "Dakar", points: [{ name: "Sédiment" }] },
      { name: "Poste Keur Ayib", points: [] },
    ],
  });
});

test("universités : ouvrir ou fermer, rendez-vous au retour", async ({ page }) => {
  const { faux } = await fauxAdmin(page);
  await connecter(page);
  await page.goto("/admin/reglages");
  await page.getByRole("link", { name: /^Universités/ }).click();
  const kolda = page.getByRole("group", { name: "Université de Kolda" });
  await kolda.getByRole("button", { name: "Ajouter un lieu" }).click();
  await kolda.getByLabel("Lieu de rendez-vous 1").fill("Portail");
  await kolda.getByRole("button", { name: "Enregistrer les lieux" }).click();
  await expect(page.getByText("Université enregistrée")).toBeVisible();
  expect(faux.appels.find(([f]) => f === "admin_save_university")![1]).toEqual({
    p_id: "kolda",
    p_payload: { campus_points: ["Portail"] },
  });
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
  await expect(page.getByRole("link", { name: "Liste des passagers" })).toBeVisible();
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
    "/voyages/nouveau?universite=ziguinchor",
    `/voyages/${ALLER.id}`,
    `/voyages/${ALLER.id}/modifier`,
    `/voyages/${ALLER.id}/liste`,
    "/scanner",
    "/passagers",
    `/passagers?passager=p1`,
    "/reglages",
    `/voyages/nouveau?copie=${ALLER.id}`,
    "/universites",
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
