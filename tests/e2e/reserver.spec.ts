/** Parcours de l'étudiant, du choix du départ jusqu'au billet, avec un faux Supabase. */
import { expect, test, type Page } from "@playwright/test";

import {
  ALLER,
  CODE,
  connecte,
  fauxSupabase,
  fiche,
  LIEN,
  RESERVATION,
  RETOUR,
} from "./faux-supabase";

/** Le même bouton existe dans la page (ordinateur) et dans la barre du bas (téléphone). */
const bouton = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name }).filter({ visible: true });

async function remplir(page: Page, n: number, nom: string, telephone = "77 123 45 67") {
  const passager = page.getByRole("group", { name: `Passager ${n}` });
  await passager.getByLabel("Prénom et nom").fill(nom);
  await passager.getByLabel("Téléphone").fill(telephone);
  return passager;
}

/** Un passager jusqu'au résumé. */
async function jusquauResume(page: Page) {
  await page.goto(`/reserver/${ALLER.id}`);
  const moi = await remplir(page, 1, "Awa Diop");
  await moi.getByLabel("Arrêt de descente").selectOption({ label: "Kaolack · 8 000 F" });
  await bouton(page, /^Continuer/).click();
  await expect(page.getByRole("heading", { name: "Vérifiez votre réservation" })).toBeVisible();
}

test("de l'accueil au billet, pour deux passagers", async ({ page }) => {
  const faux = await fauxSupabase(page);
  await page.goto("/");
  await page.getByRole("article").first().getByRole("link", { name: "Réserver" }).click();

  const moi = await remplir(page, 1, "Awa Diop");
  await moi.getByLabel("Arrêt de descente").selectOption({ label: "Kaolack · 8 000 F" });
  // Un seul lieu de départ : il est indiqué, sans rien à choisir.
  await expect(moi.getByText("ENTRE-PAVILLON ABC")).toBeVisible();
  await page.getByRole("button", { name: "Ajouter un passager" }).click();
  const ami = await remplir(page, 2, "Moussa Fall");
  // L'arrêt du premier passager est repris.
  await expect(ami.getByLabel("Arrêt de descente")).toHaveValue(/.+/);
  await ami.getByLabel("Arrêt de descente").selectOption({ label: "Dakar · 8 500 F" });
  await bouton(page, /^Continuer/).click();

  // Résumé : 8 000 + 8 500 = 16 500 F, dont 3 000 F maintenant.
  await expect(page.getByText("16 500 F")).toBeVisible();
  await expect(page.getByText("13 500 F")).toBeVisible();
  await page.getByLabel(/J'ai lu, compris et accepté/).check();
  await page.getByLabel(/Je confirme avoir communiqué/).check();
  const paiement = page.waitForEvent("popup");
  await bouton(page, /^Réserver et payer/).click();
  expect((await paiement).url()).toBe(LIEN);

  // Ce qui a été envoyé à la base
  const [, envoi] = faux.appels.find(([f]) => f === "passenger_reserve")!;
  expect(envoi.p_payload).toMatchObject({
    trip_id: ALLER.id,
    booker_name: "Awa Diop",
    booker_phone: "771234567",
    accept: true,
    collective_consent: true,
    passengers: [
      { full_name: "Awa Diop", fare: 8000 },
      { full_name: "Moussa Fall", fare: 8500 },
    ],
  });

  // Page de paiement
  await expect(page).toHaveURL(new RegExp(`/paiement/${RESERVATION}$`));
  await expect(page.getByTestId("code")).toHaveText(CODE);
  await expect(page.getByText("3 000 F", { exact: true })).toBeVisible();
  await expect(page.getByText(/Places gardées jusqu'à/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Payer avec Wave" })).toHaveAttribute("href", LIEN);

  // Le code survit à la fermeture de la page, jusqu'à « J'ai noté mon code ».
  await page.reload();
  await expect(page.getByTestId("code")).toHaveText(CODE);
  await page.getByRole("button", { name: "J'ai noté mon code" }).click();
  await expect(page.getByTestId("code")).toHaveCount(0);

  await page.getByRole("link", { name: "Voir mes billets" }).click();
  await expect(page.getByText("En attente de validation")).toBeVisible();

  // L'organisateur valide : un billet par passager.
  faux.bookings = [fiche("confirmed", ["Awa Diop", "Moussa Fall"])];
  await page.reload();
  await expect(page.getByRole("article", { name: /^Billet de/ })).toHaveCount(2);
  await expect(page.getByText("7 000 F").first()).toBeVisible();
  await page.getByRole("button", { name: "Agrandir le QR code" }).first().click();
  await expect(page.getByRole("dialog").getByRole("img", { name: "QR code" })).toBeVisible();
});

test("les champs oubliés sont signalés, et le retour ne perd rien", async ({ page }) => {
  await fauxSupabase(page);
  await page.goto(`/reserver/${RETOUR.id}`);
  await bouton(page, /^Continuer/).click();
  await expect(page.getByText("Saisissez le prénom et le nom.")).toBeVisible();
  await expect(page.getByLabel("Prénom et nom")).toBeFocused();

  await remplir(page, 1, "Awa Diop");
  await page.getByLabel("Lieu de montée").selectOption({ label: "Dakar · 8 500 F" });
  await bouton(page, /^Continuer/).click();
  // Dakar a trois points d'embarquement : il faut en choisir un.
  await expect(page.getByText("Choisissez le point d'embarquement.")).toBeVisible();
  await page.getByLabel("Point d'embarquement").selectOption("Sédiment");
  await bouton(page, /^Continuer/).click();
  await expect(page.getByText("Embarquement : Sédiment")).toBeVisible();

  await page.goBack();
  await expect(page.getByLabel("Prénom et nom")).toHaveValue("Awa Diop");
});

test("sans accepter les conditions, on est amené à la case à cocher", async ({ page }) => {
  const faux = await fauxSupabase(page);
  await jusquauResume(page);
  await bouton(page, /^Réserver et payer/).click();
  await expect(page.getByText("Cochez la case pour accepter les conditions.")).toBeInViewport();
  await expect(page.getByRole("checkbox")).toBeFocused();
  expect(faux.appels.some(([f]) => f === "passenger_reserve")).toBe(false);

  // On peut aussi les lire, puis les accepter dans la fenêtre.
  await page.getByRole("button", { name: "Lire les conditions" }).click();
  await page.getByRole("button", { name: "J'ai lu et j'accepte" }).click();
  await expect(page.getByRole("checkbox")).toBeChecked();
});

test("un refus de la base est expliqué, et la demande renvoyée garde son identifiant", async ({
  page,
}) => {
  const faux = await fauxSupabase(page);
  faux.refus = { code: "BDT_BUS_FULL", details: { free_seats: 0 } };
  await jusquauResume(page);
  await page.getByRole("checkbox").check();
  await bouton(page, /^Réserver et payer/).click();
  await expect(page.getByText("Ce bus est complet.")).toBeInViewport();

  faux.refus = null;
  await bouton(page, /^Réserver et payer/).click();
  await expect(page.getByTestId("code")).toHaveText(CODE);
  const demandes = faux.appels.filter(([f]) => f === "passenger_reserve");
  const ids = demandes.map(
    ([, p]) => (p.p_payload as unknown as { request_id: string }).request_id,
  );
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
});

test("« Mes billets » s'ouvre avec le numéro et le code", async ({ page }) => {
  const faux = await fauxSupabase(page);
  faux.bookings = [fiche("confirmed", ["Awa Diop"])];
  await page.goto("/mes-billets");
  await page.getByLabel("Numéro de téléphone").fill("77 123 45 67");
  await page.getByLabel("Code de réservation").fill("aaaa-aaaa");
  await page.getByRole("button", { name: "Voir mes billets" }).click();
  await expect(page.getByText("Numéro ou code incorrect.")).toBeVisible();

  await page.getByLabel("Code de réservation").fill(CODE.toLowerCase());
  await page.getByRole("button", { name: "Voir mes billets" }).click();
  await expect(page.getByRole("article", { name: "Billet de Awa Diop" })).toBeVisible();

  // « Se déconnecter » ne laisse rien sur l'appareil.
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page.getByLabel("Code de réservation")).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test("les billets restent lisibles sans réseau", async ({ page, context }) => {
  const faux = await fauxSupabase(page);
  await connecte(page, faux, [fiche("confirmed", ["Awa Diop"])]);
  await page.goto("/mes-billets");
  await expect(page.getByRole("article", { name: "Billet de Awa Diop" })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText(/Vous êtes hors connexion/)).toBeVisible();
  await expect(page.getByRole("img", { name: "QR code du billet" })).toBeVisible();
});

test("session terminée : les billets restent affichés, avec la connexion au-dessus", async ({
  page,
}) => {
  const faux = await fauxSupabase(page);
  await connecte(page, faux, [fiche("confirmed", ["Awa Diop"])]);
  await page.goto("/mes-billets");
  await expect(page.getByRole("article", { name: "Billet de Awa Diop" })).toBeVisible();
  faux.sessionFinie = true;
  await page.reload();
  await expect(page.getByText("Votre session est terminée.")).toBeVisible();
  await expect(page.getByRole("article", { name: "Billet de Awa Diop" })).toBeVisible();
});

test("on annule sa demande après une confirmation", async ({ page }) => {
  const faux = await fauxSupabase(page);
  await connecte(page, faux, [fiche("pending", ["Awa Diop"])]);
  await page.goto("/mes-billets");
  await page.getByRole("button", { name: "Annuler ma demande" }).click();
  await expect(page.getByText("Si vous avez déjà payé, n'annulez pas")).toBeVisible();
  await page.getByRole("button", { name: "Oui, annuler ma demande" }).click();
  await expect(page.getByText("Aucun voyage à venir.")).toBeVisible();
});

test("une réservation expirée ou refusée est expliquée", async ({ page }) => {
  const faux = await fauxSupabase(page);
  await connecte(page, faux, [
    fiche("expired", ["Awa Diop"]),
    fiche("refused", ["Moussa Fall"], { id: "autre" }),
  ]);
  await page.goto("/mes-billets");
  await expect(page.getByText("Votre réservation a expiré faute de validation.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Appeler" }).first()).toBeVisible();
  await page.getByText("Réservations passées ou annulées (1)").click();
  await expect(page.getByText("Motif : Paiement non reçu.")).toBeVisible();
});
