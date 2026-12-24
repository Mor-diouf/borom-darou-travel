/**
 * Fausses réponses de Supabase pour les tests navigateur : le parcours complet se
 * teste sans rien écrire dans la base, et toujours avec les mêmes données.
 */
import type { Page } from "@playwright/test";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HEURE = 3_600_000;
const JOUR = 24 * HEURE;
const dans = (ms: number) => new Date(Date.now() + ms).toISOString();

/** Prochain départ dans `jours` jours, à l'heure donnée (Dakar = UTC). */
function depart(jours: number, heure: string): string {
  return `${dans(jours * JOUR).slice(0, 10)}T${heure}:00Z`;
}

export const CODE = "7K2M-9P4Q";
export const LIEN = "https://paiement.test/caravane-1";
export const RESERVATION = id(90);

const LIGNE = [
  "Poste Keur Ayib",
  "Nioro du Rip",
  "Ndoffane",
  "Kaolack",
  "Fatick",
  "Niongolor",
  "Diouroup",
  "Keur Martin",
  "Tattaguine",
  "Ndiosmone",
  "Thiadiaye",
  "Sandiara",
  "Louly",
  "Keur Balla",
  "Mbour",
  "Dakar",
];

export const ALLER = {
  id: id(1),
  bus_label: "Bus 1",
  bus_number: 1,
  origin: "Ziguinchor",
  departure_at: depart(9, "19:30"),
  boarding_time: "17:30",
  registration_closes_at: depart(9, "15:30"),
  capacity: 60,
  free_seats: 24,
  min_fare: 8000,
};
export const RETOUR = {
  ...ALLER,
  id: id(2),
  bus_label: "Bus 2 · Grand confort",
  origin: "Dakar",
  departure_at: depart(20, "17:30"),
  boarding_time: "15:30",
  free_seats: 3,
};
export const PLEIN = { ...ALLER, id: id(3), bus_label: "Bus 3", free_seats: 0 };

const DETAILS = {
  [ALLER.id]: {
    ...ALLER,
    is_open: true,
    stops: LIGNE.map((name, i) => ({
      id: id(100 + i),
      position: i + 1,
      name,
      fare: i < 7 ? 8000 : 8500,
    })),
    boarding_points: [{ id: id(21), stop_id: null, name: "ENTRE-PAVILLON ABC", position: 1 }],
  },
  [RETOUR.id]: {
    ...RETOUR,
    is_open: true,
    stops: [...LIGNE].reverse().map((name, i) => ({
      id: id(200 + i),
      position: i + 1,
      name,
      fare: i < 9 ? 8500 : 8000,
    })),
    boarding_points: ["Bountou Pikine / Station Total", "Sédiment", "Diamniadio"]
      .map((name, i) => ({ id: id(30 + i), stop_id: id(200), name, position: i + 1 }))
      .concat({ id: id(40), stop_id: id(201), name: "Pamecas", position: 1 }),
  },
};

export type Statut = "pending" | "confirmed" | "boarded" | "expired" | "refused" | "cancelled";

/** Une réservation de « Mes billets », avec un passager par nom. */
export function fiche(statut: Statut, noms: string[], over: Record<string, unknown> = {}) {
  const valide = statut === "confirmed" || statut === "boarded";
  return {
    id: RESERVATION,
    booker_name: noms[0],
    booker_phone: "771234567",
    created_at: dans(-HEURE),
    payment_method: null,
    payer_phone: "771234567",
    payment_reference: null,
    passengers: noms.map((full_name, i) => ({
      id: id(300 + i),
      full_name,
      phone: "771234567",
      status: statut,
      expires_at: dans(statut === "expired" ? -HEURE : 3 * HEURE),
      price: 8500,
      deposit_amount: 1500,
      paid_amount: valide ? 1500 : 0,
      remaining: 7000,
      seat_no: null,
      refuse_reason: statut === "refused" ? "Paiement non reçu." : null,
      cancel_reason: null,
      boarded_at: null,
      stop: "Dakar",
      boarding_point: "ENTRE-PAVILLON ABC",
      trip: { ...ALLER, deleted: false, payment_url: statut === "pending" ? LIEN : null },
    })),
    ...over,
  };
}

export interface Faux {
  trips: object[];
  bookings: object[];
  /** Refus renvoyé par passenger_reserve(), s'il y en a un. */
  refus: { code: string; details?: object } | null;
  /** Vrai : le jeton de « Mes billets » n'est plus valable. */
  sessionFinie: boolean;
  /** Appels reçus : [nom de la fonction, paramètres]. */
  appels: [string, Record<string, never>][];
}

/** Branche les fausses réponses. L'objet renvoyé se modifie pendant le test. */
export async function fauxSupabase(page: Page): Promise<Faux> {
  const faux: Faux = {
    trips: [ALLER, RETOUR, PLEIN],
    bookings: [],
    refus: null,
    sessionFinie: false,
    appels: [],
  };
  await page.route("**/rest/v1/rpc/*", async (route) => {
    const fonction = route.request().url().split("/rpc/")[1]!.split("?")[0]!;
    const p = (route.request().postDataJSON() ?? {}) as Record<string, never>;
    faux.appels.push([fonction, p]);
    const reponses: Record<string, () => unknown> = {
      get_public_settings: () => ({
        contact_phone: "770000001",
        orange_money_number: "770000002",
        mixx_number: "760000003",
        manager_first_name: "Prénom",
        manager_last_name: "Nom",
        manager_role: "Responsable",
      }),
      get_public_trips: () => faux.trips,
      get_public_trip: () => DETAILS[p.p_trip_ref!] ?? null,
      passenger_reserve: () => {
        if (faux.refus) return { ok: false, details: null, ...faux.refus };
        const noms = (
          p.p_payload as unknown as { passengers: { full_name: string }[] }
        ).passengers.map((x) => x.full_name);
        faux.bookings = [fiche("pending", noms)];
        return {
          ok: true,
          booking_id: RESERVATION,
          code: CODE,
          session: "jeton-de-test",
          expires_at: dans(4 * HEURE),
          deposit_total: noms.length * 1500,
          payment_url: LIEN,
        };
      },
      passenger_login: () =>
        p.p_code === CODE.replace("-", "")
          ? { ok: true, session: "jeton-de-test" }
          : { ok: false, code: "BDT_LOGIN_FAILED", details: null },
      passenger_get_bookings: () =>
        faux.sessionFinie
          ? { ok: false, code: "BDT_SESSION_EXPIRED", details: null }
          : { ok: true, bookings: faux.bookings },
      passenger_update_payment_info: () => ({ ok: true }),
      passenger_cancel: () => {
        faux.bookings = [fiche("cancelled", ["Awa Diop"])];
        return { ok: true };
      },
      passenger_logout: () => ({ ok: true }),
    };
    await route.fulfill({ json: reponses[fonction]?.() ?? null });
  });
  // La page de paiement s'ouvre à côté : on la remplace par une page vide.
  await page
    .context()
    .route("https://paiement.test/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<h1>Page de paiement</h1>" }),
    );
  return faux;
}

/** Ouvre « Mes billets » avec ces réservations, comme après une connexion. */
export async function connecte(page: Page, faux: Faux, bookings: object[]) {
  faux.bookings = bookings;
  await page.addInitScript(() => localStorage.setItem("bdt.session", '"jeton-de-test"'));
}
