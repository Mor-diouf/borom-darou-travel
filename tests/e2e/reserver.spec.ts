/** Parcours de l'étudiant, du choix du départ jusqu'au billet, avec un faux Supabase. */
import { expect, test, type Page } from "@playwright/test";

import {
  ALLER,
  CODE,
  connecte,
  fauxSupabase,
  fiche,
  LIEN,
  PAGE_WAVE,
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
  await moi.getByLabel("Mon lieu d'embarquement").selectOption({ label: "Kaolack · 8 000 F" });
  await bouton(page, /^Continuer/).click();
  await expect(page.getByRole("heading", { name: "Vérifiez votre réservation" })).toBeVisible();
}

test("de l'accueil au billet, pour deux passagers", async ({ page }) => {
  const faux = await fauxSupabase(page);
  await page.goto("/");
  await page.getByRole("link", { name: /Université de Ziguinchor/ }).click();
  await page.getByRole("article").first().getByRole("link", { name: "Réserver" }).click();

  const moi = await remplir(page, 1, "Awa Diop");
  await moi.getByLabel("Mon lieu d'embarquement").selectOption({ label: "Mbour · 8 500 F" });
  // Un seul point à cet arrêt : il est indiqué, sans rien à choisir.
  await expect(moi.getByText("Pamecas")).toBeVisible();
  await page.getByRole("button", { name: "Ajouter un passager" }).click();
  const ami = await remplir(page, 2, "Moussa Fall");
  // L'arrêt du premier passager est repris.
  await expect(ami.getByLabel("Mon lieu d'embarquement")).toHaveValue(/.+/);
  await ami.getByLabel("Mon lieu d'embarquement").selectOption({ label: "Dakar · dès 8 500 F" });
  // Ce point a son propre tarif.
  await ami
    .getByLabel("Point d'embarquement à Dakar")
    .selectOption({ label: "Bountou Pikine / Station Total · 9 000 F" });
  await expect(ami.getByText("Tarif du passager 2")).toBeVisible();
  await bouton(page, /^Continuer/).click();

  // Résumé : 8 500 + 9 000 = 17 500 F
  await expect(page.getByText("17 500 F").first()).toBeVisible();
  await expect(page.getByText("payez tout ou un acompte de 1 500 F par passager")).toBeVisible();
  await page.getByLabel(/J'ai lu, compris et accepté/).check();
  await page.getByLabel(/Je confirme avoir communiqué/).check();
  await bouton(page, /^Réserver et payer/).click();

  // Ce qui a été envoyé à la base
  const [, envoi] = faux.appels.find(([f]) => f === "passenger_reserve")!;
  expect(envoi.p_payload).toMatchObject({
    trip_id: ALLER.id,
    booker_name: "Awa Diop",
    booker_phone: "771234567",
    accept: true,
    collective_consent: true,
    passengers: [
      { full_name: "Awa Diop", fare: 8500 },
      { full_name: "Moussa Fall", fare: 9000 },
    ],
  });

  // Page de paiement : le montant est déjà dans le lien Wave.
  await expect(page).toHaveURL(new RegExp(`/paiement/${RESERVATION}$`));
  await expect(page.getByTestId("code")).toHaveText(CODE);
  await expect(page.getByText(/Réservation gardée jusqu'à/)).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Tout payer 17 500 F/ })).toBeChecked();
  await expect(page.getByRole("link", { name: "Payer 17 500 F avec Wave" })).toHaveAttribute(
    "href",
    `${LIEN}?amount=17500`,
  );

  // Ou un acompte pour les deux passagers : le lien change de montant.
  await page.getByRole("radio", { name: /^Payer un acompte 3 000 F/ }).check();
  await expect(page.getByText("Puis 14 500 F à l'organisateur")).toBeVisible();
  const acompte = page.getByRole("link", { name: "Payer 3 000 F avec Wave" });
  const onglet = page.waitForEvent("popup");
  await acompte.click();
  expect((await onglet).url()).toBe(`${LIEN}?amount=3000`);
  expect(faux.appels.findLast(([f]) => f === "passenger_choose_payment")![1]).toMatchObject({
    p_booking_id: RESERVATION,
    p_deposit: true,
  });

  // Le code survit à la fermeture de la page, jusqu'à « J'ai noté mon code ».
  await page.reload();
  await expect(page.getByTestId("code")).toHaveText(CODE);
  await expect(acompte).toBeVisible(); // le choix aussi
  await page.getByRole("button", { name: "J'ai noté mon code" }).click();
  await expect(page.getByTestId("code")).toHaveCount(0);

  await page.getByRole("link", { name: "Voir mes billets" }).click();
  await expect(page.getByText("En attente")).toBeVisible();

  // L'organisateur valide : un billet par passager.
  faux.bookings = [fiche("confirmed", ["Awa Diop", "Moussa Fall"])];
  await page.reload();
  await expect(page.getByRole("article", { name: /^Billet de/ })).toHaveCount(2);
  await expect(page.getByText("Rien d'autre à payer le jour du départ.")).toHaveCount(2);
  await page.getByRole("button", { name: "Agrandir le QR code" }).first().click();
  await expect(page.getByRole("dialog").getByRole("img", { name: "QR code" })).toBeVisible();
});

test("compte Wave relié : on paie, et les billets s'affichent tout seuls", async ({ page }) => {
  const faux = await fauxSupabase(page);
  faux.auto = true;
  await jusquauResume(page);
  await expect(page.getByText("Vous avez 30 minutes pour payer.")).toBeVisible();
  await page.getByRole("checkbox").check();
  await bouton(page, /^Réserver et payer/).click();
  await expect(page.getByTestId("code")).toHaveText(CODE);
  // Rien à déclarer à l'organisateur : Wave confirme.
  await expect(page.getByText("Numéro Wave qui a payé")).toHaveCount(0);

  await page.getByRole("button", { name: "Payer 8 000 F avec Wave" }).click();
  await expect(page).toHaveURL(PAGE_WAVE);
  const [, demande] = faux.appels.findLast(
    ([f, p]) => f === "wave-checkout" && (p.action as unknown) === "payer",
  )!;
  expect(demande).toMatchObject({ booking_id: RESERVATION, session: "jeton-de-test" });

  // Paiement abandonné : on peut réessayer.
  await page.goto(`/paiement/${RESERVATION}?retour=echec`);
  await expect(page.getByText("Le paiement n'a pas abouti")).toBeVisible();
  await expect(page.getByRole("button", { name: "Payer 8 000 F avec Wave" })).toBeVisible();

  // Payé, mais Wave n'a pas encore confirmé : aucun bouton pour payer deux fois.
  await page.goto(`/paiement/${RESERVATION}?retour=ok`);
  await expect(page.getByText("Vérification de votre paiement…")).toBeVisible();
  await expect(page.getByRole("button", { name: /avec Wave$/ })).toHaveCount(0);
  faux.paye = true;
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Votre réservation est payée", {
    timeout: 10_000,
  });
  await expect(page.getByRole("article", { name: "Billet de Awa Diop" })).toBeVisible();
});

test("les champs oubliés sont signalés, et le retour ne perd rien", async ({ page }) => {
  await fauxSupabase(page);
  await page.goto(`/reserver/${RETOUR.id}`);
  await bouton(page, /^Continuer/).click();
  await expect(page.getByText("Saisissez le prénom et le nom.")).toBeVisible();
  await expect(page.getByLabel("Prénom et nom")).toBeFocused();

  await remplir(page, 1, "Awa Diop");
  await page.getByLabel("Ma destination").selectOption({ label: "Dakar · dès 8 500 F" });
  // Au retour, tout le monde monte au même endroit.
  await expect(page.getByText("ENTRE-PAVILLON ABC")).toBeVisible();
  await bouton(page, /^Continuer/).click();
  // Dakar a trois points de descente : il faut en choisir un.
  await expect(page.getByText("Choisissez le point de descente.")).toBeVisible();
  await page.getByLabel("Point de descente à Dakar").selectOption({ label: "Sédiment · 8 500 F" });
  await bouton(page, /^Continuer/).click();
  await expect(page.getByText("Destination : Dakar, Sédiment")).toBeVisible();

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

test("choix de l'acompte refusé (réseau, réservation validée) : retour au vrai montant", async ({
  page,
}) => {
  const faux = await fauxSupabase(page);
  await connecte(page, faux, [fiche("pending", ["Awa Diop"])]);
  await page.route("**/rpc/passenger_choose_payment", (route) =>
    route.fulfill({ json: { ok: false, code: "BDT_NOT_EDITABLE", details: null } }),
  );
  await page.goto(`/paiement/${RESERVATION}`);
  await page.getByRole("radio", { name: /^Payer un acompte/ }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("link", { name: "Payer 8 500 F avec Wave" })).toBeVisible();
});

test("acompte validé : le billet dit ce qu'il reste à payer", async ({ page }) => {
  const faux = await fauxSupabase(page);
  const b = fiche("confirmed", ["Awa Diop"]);
  Object.assign(b.passengers[0]!, { paid_amount: 1500, remaining: 7000 });
  await connecte(page, faux, [b]);
  await page.goto("/mes-billets");
  await expect(page.getByRole("article", { name: "Billet de Awa Diop" })).toContainText(
    // « \s » : les montants ont des espaces insécables.
    /Payé1\s500\sF\s*Reste à payer à l'organisateur le jour du départ : 7\s000\sF/,
  );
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
  const [, sortie] = faux.appels.find(([f]) => f === "passenger_logout")!;
  expect(Object.keys(sortie as object)).toEqual(["p_session"]);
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
  await expect(page.getByText("Votre réservation a expiré")).toBeVisible();
  await expect(page.getByRole("link", { name: "Appeler" }).first()).toBeVisible();
  await page.getByText("Réservations passées ou annulées (1)").click();
  await expect(page.getByText("Motif : Paiement non reçu.")).toBeVisible();
});
