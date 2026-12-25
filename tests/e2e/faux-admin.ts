/** Fausses réponses de l'administration, communes aux tests de l'équipe. */
import { expect, type Page } from "@playwright/test";

import { ALLER, fauxSupabase, UNIVERSITES } from "./faux-supabase";

export const LIEN = "https://pay.wave.com/m/M_sn_TEST/c/sn/";

export const NOM = "Mouhamadou Moustapha Ndiaye-Sarr";
export const dans = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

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
export const LIGNE = {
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
export const PASSAGER = {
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
export const ALERTE = {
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
export async function fauxAdmin(page: Page, role = "owner") {
  const faux = await fauxSupabase(page);
  const etat = {
    /** Réponse au contrôle d'un billet. */
    billet: { result: "unknown" } as object,
    passager: PASSAGER as object,
    whatsapp: false,
    attente: true,
    alertes: [] as object[],
    versionLigne: 1,
    lien: LIEN as string | null,
    /** Dates des sauvegardes déjà téléchargées. */
    sauvegardes: [] as string[],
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
      admin_passengers: etat.attente && statut !== "eq.expired" ? [etat.passager] : [],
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
          whatsapp_enabled: etat.whatsapp,
          wave_link: etat.lien,
          deposit_amount: 1500,
          booking_expiry_hours: 4,
          gathering_hours: 2,
          notice_hours: 12,
        },
      ],
      admin_journal: etat.sauvegardes.map((at) => ({ at })),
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
    if (fonction === "admin_backup") {
      etat.sauvegardes = [new Date().toISOString()];
      const tables = { passengers: [{ full_name: NOM }] };
      return route.fulfill({ json: { version: 1, at: etat.sauvegardes[0], tables } });
    }
    if (fonction === "admin_check_ticket") return route.fulfill({ json: etat.billet });
    if (fonction === "admin_handle_wave_payment") etat.alertes = [];
    if (fonction === "admin_update_settings") {
      const { p_payload } = route.request().postDataJSON() as {
        p_payload: { wave_auto?: boolean; wave_link?: string | null; whatsapp_enabled?: boolean };
      };
      faux.auto = p_payload.wave_auto ?? faux.auto;
      etat.whatsapp = p_payload.whatsapp_enabled ?? etat.whatsapp;
      if (p_payload.wave_link !== undefined) etat.lien = p_payload.wave_link;
    }
    return route.fulfill({ json: { id: ALLER.id, version: 4 } });
  });
  return { faux, etat };
}

export async function connecter(page: Page) {
  await page.goto("/admin");
  await page.getByLabel("Adresse e-mail").fill("equipe@example.com");
  await page.getByLabel("Mot de passe").fill("mot-de-passe-de-test");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("button", { name: /^En attente/ })).toBeVisible();
}
