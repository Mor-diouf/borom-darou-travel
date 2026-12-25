/** Administration, avec de fausses réponses : connexion, validation, création, largeurs. */
import { expect, test, type Page } from "@playwright/test";

import { debordements, LARGEURS } from "./debordements";
import { ALLER, fauxSupabase, UNIVERSITES } from "./faux-supabase";

const LIEN = "https://pay.wave.com/m/M_sn_TEST/c/sn/";

const NOM = "Mouhamadou Moustapha Ndiaye-Sarr";
const dans = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

const { university, ...DEPART } = ALLER;
const VOYAGE = {
  ...DEPART,
  university: university.short_name,
  university_id: university.id,
  is_published: true,
  deleted_at: null,
  version: 3,
  created_at: dans(-48),
  pending: 2,
  confirmed: 34,
  boarded: 0,
  expired: 0,
  received: 289000,
  to_collect: 500,
};
/** Ligne Dakar – Mbour – Ziguinchor, avec un arrêt sans tarif. */
const LIGNE = {
  id: ALLER.route_id,
  university_id: university.id,
  position: 1,
  cities: ["Dakar", "Mbour"],
  boarding_time_to: "15:30:00",
  boarding_time_from: "17:30:00",
  stops: [
    { name: "Dakar", fare: 8500, points: [{ name: "Bountou Pikine", fare: null }] },
    { name: "Mbour", fare: 8500, points: [{ name: "Pamecas", fare: 8000 }] },
    { name: "Poste Keur Ayib", fare: 0, points: [] },
  ],
  version: 1,
};
const PASSAGER = {
  id: "p1",
  booking_id: "b1",
  trip_id: ALLER.id,
  full_name: NOM,
  phone: "771234567",
  status: "pending",
  expires_at: dans(3),
  price: 8500,
  deposit: 1500,
  pay_deposit: true,
  paid_amount: 0,
  remaining: 8500,
  refunded: 0,
  stop_id: "s1",
  stop: "Poste Keur Ayib",
  stop_position: 1,
  boarding_point_id: "bp",
  boarding_point: "Bountou Pikine / Station Total",
  dropoff_point_id: null,
  dropoff_point: null,
  created_at: dans(-1),
  bus_label: ALLER.bus_label,
  bus_number: 1,
  direction: ALLER.direction,
  university: university.short_name,
  university_id: university.id,
  departure_at: ALLER.departure_at,
  booker_name: NOM,
  booker_phone: "771234567",
  payer_phone: "771234567",
  payment_reference: "T-REFERENCE-TRES-LONGUE-0123456789",
  wave_transaction: null,
  reference_reused: true,
  search: "mouhamadou moustapha ndiaye-sarr 771234567",
};
/** Payé après le délai, alors que le bus s'était rempli. */
const ALERTE = {
  id: "w1",
  booking_id: "b2",
  amount: 17000,
  problem: "BDT_BUS_FULL",
  paid_at: dans(-1),
  transaction_id: "TCN4Y4ZC3FM-0123456789",
  booker_name: NOM,
  booker_phone: "771234567",
  trip_id: ALLER.id,
  bus_label: ALLER.bus_label,
  departure_at: ALLER.departure_at,
  passenger_id: "p1",
};
const PROFIL = { user_id: "u1", display_name: "Test Responsable", role: "owner", is_active: true };

/** Ajoute l'administration aux fausses réponses. */
async function fauxAdmin(page: Page, role = "owner") {
  const faux = await fauxSupabase(page);
  const etat = {
    attente: true,
    alertes: [] as object[],
    versionLigne: 1,
    lien: LIEN as string | null,
  };
  await page.route("**/auth/v1/token*", (route) =>
    route.fulfill({
      json: {
        access_token: "e30.e30.e30",
        refresh_token: "r",
        token_type: "bearer",
        expires_in: 36_000,
        expires_at: Math.floor(Date.now() / 1000) + 36_000,
        user: { id: "u1", aud: "authenticated", app_metadata: {}, user_metadata: {} },
      },
    }),
  );
  await page.route("**/auth/v1/logout*", (route) => route.fulfill({ status: 204 }));
  await page.route(/\/rest\/v1\/(?!rpc)/, (route) => {
    const url = new URL(route.request().url());
    const seul = route.request().headers().accept?.includes("vnd.pgrst.object");
    const statut = url.searchParams.get("status");
    const tables: Record<string, object[]> = {
      admins: [{ ...PROFIL, role }],
      admin_trips: [VOYAGE],
      admin_passengers: etat.attente && statut !== "eq.expired" ? [PASSAGER] : [],
      admin_wave_alerts: etat.alertes,
      universities: UNIVERSITES.map((u, i) => ({
        ...u,
        position: i + 1,
        campus_points: i === 0 ? ["ENTRE-PAVILLON ABC"] : [],
      })),
      routes: [
        { ...LIGNE, version: etat.versionLigne },
        { ...LIGNE, id: "r2", university_id: "kolda", cities: ["Touba"], stops: [] },
      ],
      trip_stops: [{ id: "s1", position: 1, name: "Poste Keur Ayib", fare: 8500 }],
      boarding_points: [
        { id: "bp", stop_id: "s1", name: "Poste Keur Ayib", fare: null, is_active: true },
      ],
      public_settings: [
        {
          brand_name: "BROM DAROU TRAVEL",
          photo_zoom: 1,
          wave_auto: faux.auto,
          wave_link: etat.lien,
          deposit_amount: 1500,
          booking_expiry_hours: 4,
          gathering_hours: 2,
          notice_hours: 12,
        },
      ],
      admin_journal: [],
    };
    const lignes = tables[url.pathname.split("/").pop()!] ?? [];
    return route.fulfill({
      json: seul || (statut === null && url.searchParams.has("id")) ? lignes[0] : lignes,
    });
  });
  await page.route("**/rpc/admin_*", (route) => {
    const fonction = route.request().url().split("/rpc/")[1]!;
    faux.appels.push([fonction, route.request().postDataJSON() as Record<string, never>]);
    if (fonction === "admin_validate") {
      etat.attente = false;
      return route.fulfill({ json: { validated: 1, already: false } });
    }
    if (fonction === "admin_save_route") {
      etat.versionLigne++;
      return route.fulfill({ json: { id: LIGNE.id, trips: 2 } });
    }
    if (fonction === "admin_handle_wave_payment") etat.alertes = [];
    if (fonction === "admin_update_settings") {
      const { p_payload } = route.request().postDataJSON() as {
        p_payload: { wave_auto?: boolean; wave_link?: string | null };
      };
      faux.auto = p_payload.wave_auto ?? faux.auto;
      if (p_payload.wave_link !== undefined) etat.lien = p_payload.wave_link;
    }
    return route.fulfill({ json: { id: ALLER.id, version: 4 } });
  });
  return { faux, etat };
}

async function connecter(page: Page) {
  await page.goto("/admin");
  await page.getByLabel("Adresse e-mail").fill("equipe@example.com");
  await page.getByLabel("Mot de passe").fill("mot-de-passe-de-test");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("button", { name: /^En attente/ })).toBeVisible();
}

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
  await expect(page.getByText("Les réglages sont réservés au responsable.")).toBeVisible();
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
    "/passagers",
    `/passagers?passager=p1`,
    "/reglages",
    "/lignes",
    "/lignes?universite=ziguinchor&ligne=nouvelle",
    "/reglages/paiement",
    "/reglages/contacts",
    "/reglages/responsable",
    "/reglages/journal",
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
