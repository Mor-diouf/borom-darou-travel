/** Administration, avec de fausses réponses : connexion, validation, création, largeurs. */
import { expect, test, type Page } from "@playwright/test";

import { debordements, LARGEURS } from "./debordements";
import { ALLER, fauxSupabase, LIEN } from "./faux-supabase";

const NOM = "Mouhamadou Moustapha Ndiaye-Sarr";
const dans = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

const VOYAGE = {
  ...ALLER,
  payment_url: LIEN,
  is_published: true,
  deleted_at: null,
  version: 3,
  created_at: dans(-48),
  pending: 2,
  confirmed: 34,
  boarded: 0,
  expired: 0,
  received: 51000,
  to_collect: 238000,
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
  deposit_amount: 1500,
  paid_amount: 0,
  remaining: 7000,
  refunded: 0,
  stop_id: "s1",
  stop: "Poste Keur Ayib",
  stop_position: 1,
  boarding_point_id: "bp",
  boarding_point: "ENTRE-PAVILLON ABC",
  seat_no: null,
  created_at: dans(-1),
  bus_label: ALLER.bus_label,
  bus_number: 1,
  origin: ALLER.origin,
  departure_at: ALLER.departure_at,
  booker_name: NOM,
  booker_phone: "771234567",
  payment_method: "wave",
  payer_phone: "771234567",
  payment_reference: "T-REFERENCE-TRES-LONGUE-0123456789",
  reference_reused: true,
  search: "mouhamadou moustapha ndiaye-sarr 771234567",
};
const PROFIL = { user_id: "u1", display_name: "Test Responsable", role: "owner", is_active: true };

/** Ajoute l'administration aux fausses réponses. */
async function fauxAdmin(page: Page, role = "owner") {
  const faux = await fauxSupabase(page);
  const etat = { attente: true };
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
      route_template_stops: [
        { position: 1, name: "Kaolack", fare: 8000 },
        { position: 2, name: "Dakar", fare: 8500 },
      ],
      route_template_points: [{ id: 1, stop_name: null, name: "ENTRE-PAVILLON ABC", position: 1 }],
      trip_stops: [{ id: "s1", position: 1, name: "Poste Keur Ayib", fare: 8500 }],
      boarding_points: [{ id: "bp", stop_id: null, name: "ENTRE-PAVILLON ABC", is_active: true }],
      public_settings: [{ brand_name: "BOROM DAROU TRAVEL", deposit_amount: 1500, photo_zoom: 1 }],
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
    return route.fulfill({ json: { id: ALLER.id, version: 4 } });
  });
  return faux;
}

async function connecter(page: Page) {
  await page.goto("/admin");
  await page.getByLabel("Adresse e-mail").fill("equipe@example.com");
  await page.getByLabel("Mot de passe").fill("mot-de-passe-de-test");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("button", { name: /^En attente/ })).toBeVisible();
}

test("connexion, puis validation d'une réservation", async ({ page }) => {
  const faux = await fauxAdmin(page);
  await connecter(page);
  await expect(page.getByText("Cette référence figure déjà")).toBeVisible();
  await page.getByRole("button", { name: "Valider", exact: true }).click();
  await expect(page.getByText(`${NOM} : billet envoyé`)).toBeVisible();
  await expect(page.getByText("Tout est à jour.")).toBeVisible();
  expect(faux.appels.find(([f]) => f === "admin_validate")![1]).toEqual({
    p_booking_id: "b1",
    p_passenger_ids: null,
  });
});

test("créer une caravane : le lien est obligatoire pour publier", async ({ page }) => {
  const faux = await fauxAdmin(page);
  await connecter(page);
  await page.goto("/admin/voyages/nouveau");
  // Proposés d'après la dernière caravane
  await expect(page.getByLabel("Lien Wave")).toHaveValue(LIEN);
  await expect(page.getByLabel("Places")).toHaveValue("60");
  const jour = dans(240).slice(0, 10);
  await page.getByLabel("Date du départ").fill(jour);
  await page.getByLabel("Lien Wave").fill("");
  await page.getByRole("button", { name: "Créer et publier" }).click();
  await expect(page.getByText("Ajoutez le lien de paiement pour publier")).toBeVisible();
  expect(faux.appels.some(([f]) => f === "admin_create_trip")).toBe(false);
  await page.getByLabel("Lien Wave").fill(LIEN);
  await page.getByLabel("Tarif de l'arrêt 2").fill("9000");
  await page.getByRole("button", { name: "Créer et publier" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/voyages/${ALLER.id}$`));
  const [, envoi] = faux.appels.find(([f]) => f === "admin_create_trip")!;
  expect(envoi.p_payload).toMatchObject({
    departure_at: `${jour}T19:30:00.000Z`,
    payment_url: LIEN,
    is_published: true,
    stops: [
      { name: "Kaolack", fare: 8000 },
      { name: "Dakar", fare: 9000 },
    ],
    points: [{ stop: null, name: "ENTRE-PAVILLON ABC" }],
  });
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
  await fauxAdmin(page);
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
    "/reglages/contacts",
    "/reglages/responsable",
    "/reglages/journal",
  ]) {
    await page.goto(`/admin${adresse}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeAttached();
    await page.waitForLoadState("networkidle");
    for (const width of LARGEURS[info.project.name as keyof typeof LARGEURS]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await debordements(page), `/admin${adresse} à ${width} px`).toEqual([]);
    }
  }
});
