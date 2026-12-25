/**
 * Fausses réponses de Supabase pour les tests navigateur : le parcours complet se
 * teste sans rien écrire dans la base, et toujours avec les mêmes données.
 */
import type { Page, WebSocketRoute } from "@playwright/test";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HEURE = 3_600_000;
const JOUR = 24 * HEURE;
const dans = (ms: number) => new Date(Date.now() + ms).toISOString();

/** Prochain départ dans `jours` jours, à l'heure donnée (Dakar = UTC). */
function depart(jours: number, heure: string): string {
  return `${dans(jours * JOUR).slice(0, 10)}T${heure}:00Z`;
}

export const CODE = "7K2M-9P4Q";
export const LIEN = "https://paiement.test/lien-wave";
export const PAGE_WAVE = "https://paiement.test/session-au-montant-exact";
export const RESERVATION = id(90);
/** Clé publique d'essai des notifications (65 octets, exemple de la norme RFC 8291). */
export const CLE_PUSH =
  "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";

const VILLES = [
  "Dakar",
  "Mbour",
  "Keur Balla",
  "Louly",
  "Sandiara",
  "Thiadiaye",
  "Ndiosmone",
  "Tattaguine",
  "Keur Martin",
  "Diouroup",
  "Niongolor",
  "Fatick",
  "Kaolack",
  "Ndoffane",
  "Nioro du Rip",
  "Poste Keur Ayib",
];
const PAVILLON = "ENTRE-PAVILLON ABC";

export const UASZ = { id: "ziguinchor", name: "Université de Ziguinchor", short_name: "UASZ" };
export const KOLDA = { id: "kolda", name: "Université de Kolda", short_name: "UASZ/K" };
const ligne = (n: number, ...cities: string[]) => ({ id: id(500 + n), cities });
const lignes = (n: number) => [
  ligne(n + 1, "Dakar", "Mbour"),
  ligne(n + 2, "Saint-Louis", "Louga"),
  ligne(n + 3, "Louga"),
  ligne(n + 4, "Touba"),
  ligne(n + 5, "Thiès", "Bambey"),
];
export const UNIVERSITES = [
  { ...UASZ, city: "Ziguinchor", is_open: true, open_trips: 2, routes: lignes(0) },
  { ...KOLDA, city: "Kolda", is_open: true, open_trips: 1, routes: lignes(10) },
  {
    id: "bambey",
    name: "Université de Bambey",
    short_name: "UABD",
    city: "Bambey",
    is_open: false,
    open_trips: 0,
    routes: [],
  },
  {
    id: "thies",
    name: "Université de Thiès",
    short_name: "UIDT",
    city: "Thiès",
    is_open: false,
    open_trips: 0,
    routes: [],
  },
];

export const ALLER = {
  id: id(1),
  bus_label: "Bus 1",
  bus_number: 1,
  university: UASZ,
  route_id: id(501),
  direction: "to_campus",
  cities: ["Dakar", "Mbour", "Ziguinchor"],
  departure_at: depart(9, "16:00"),
  boarding_time: "14:00",
  registration_closes_at: depart(9, "15:00"),
  capacity: 60,
  free_seats: 24,
  min_fare: 8000,
};
export const RETOUR = {
  ...ALLER,
  id: id(2),
  bus_label: "Bus 2 · Grand confort",
  direction: "from_campus",
  cities: ["Ziguinchor", "Mbour", "Dakar"],
  departure_at: depart(20, "19:30"),
  boarding_time: "17:30",
  free_seats: 3,
};
/** Autre ligne, même université. */
export const PLEIN = {
  ...ALLER,
  id: id(3),
  bus_label: "Bus 3",
  route_id: id(502),
  cities: ["Saint-Louis", "Louga", "Ziguinchor"],
  free_seats: 0,
};
/** Même jour et même heure que ALLER, vers une autre université. */
export const VERS_KOLDA = {
  ...ALLER,
  id: id(4),
  university: KOLDA,
  route_id: id(511),
  cities: ["Dakar", "Mbour", "Kolda"],
};

/** Points de Dakar et de Mbour ; le premier a son propre tarif. */
const POINTS = [
  { ville: 0, name: "Bountou Pikine / Station Total", fare: 9000 },
  { ville: 0, name: "Sédiment", fare: null },
  { ville: 0, name: "Poste Thiaroye", fare: null },
  { ville: 1, name: "Pamecas", fare: null },
];
const tarif = (i: number) => (i < 9 ? 8500 : 8000);

const DETAILS: Record<string, object> = {
  [ALLER.id]: {
    ...ALLER,
    is_open: true,
    stops: VILLES.map((name, i) => ({ id: id(200 + i), position: i + 1, name, fare: tarif(i) })),
    boarding_points: [
      ...POINTS.map((p, i) => ({
        id: id(30 + i),
        stop_id: id(200 + p.ville),
        name: p.name,
        fare: p.fare,
        position: i + 1,
      })),
      // Sans lieu précis, l'arrêt porte son propre nom.
      ...VILLES.slice(2).map((name, i) => ({
        id: id(40 + i),
        stop_id: id(202 + i),
        name,
        fare: null,
        position: 1,
      })),
    ],
  },
  [RETOUR.id]: {
    ...RETOUR,
    is_open: true,
    stops: [...VILLES]
      .reverse()
      .map((name, i) => ({ id: id(100 + i), position: i + 1, name, fare: tarif(15 - i) })),
    boarding_points: [
      { id: id(21), stop_id: null, name: PAVILLON, fare: null, position: 1 },
      ...POINTS.map((p, i) => ({
        id: id(60 + i),
        stop_id: id(115 - p.ville),
        name: p.name,
        fare: p.fare,
        position: i + 1,
      })),
    ],
  },
};

DETAILS[PLEIN.id] = { ...DETAILS[ALLER.id], ...PLEIN };

export type Statut = "pending" | "confirmed" | "boarded" | "expired" | "refused" | "cancelled";

/** Une réservation de « Mes billets », avec un passager par nom. */
export function fiche(statut: Statut, noms: string[], over: Record<string, unknown> = {}) {
  const valide = statut === "confirmed" || statut === "boarded";
  return {
    id: RESERVATION,
    booker_name: noms[0],
    booker_phone: "771234567",
    created_at: dans(-HEURE),
    payer_phone: "771234567",
    payment_reference: null,
    payment_in_review: false,
    pay_deposit: false,
    passengers: noms.map((full_name, i) => ({
      id: id(300 + i),
      full_name,
      phone: "771234567",
      status: statut,
      expires_at: dans(statut === "expired" ? -HEURE : 3 * HEURE),
      price: 8500,
      deposit: 1500,
      paid_amount: valide ? 8500 : 0,
      remaining: valide ? 0 : 8500,
      refuse_reason: statut === "refused" ? "Paiement non reçu." : null,
      cancel_reason: null,
      boarded_at: null,
      stop: "Dakar",
      boarding_point: PAVILLON,
      dropoff_point: "Bountou Pikine / Station Total",
      trip: { ...RETOUR, deleted: false, payment_url: statut === "pending" ? LIEN : null },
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
  /** Vrai : le compte Wave est relié, les paiements se confirment tout seuls. */
  auto: boolean;
  /** Mode automatique : Wave a reçu l'argent. */
  paye: boolean;
  /** Vrai : les codes partent aussi par WhatsApp. */
  whatsapp: boolean;
  /** Signal en direct de la base : cette réservation a changé. */
  signaler: (bookingId: string) => void;
  /** Appels reçus : [nom de la fonction, paramètres]. */
  appels: [string, Record<string, never>][];
}

/** Branche les fausses réponses. L'objet renvoyé se modifie pendant le test. */
export async function fauxSupabase(page: Page): Promise<Faux> {
  const canaux = new Map<string, WebSocketRoute>();
  const faux: Faux = {
    trips: [ALLER, VERS_KOLDA, PLEIN, RETOUR],
    bookings: [],
    refus: null,
    sessionFinie: false,
    auto: false,
    paye: false,
    whatsapp: false,
    signaler: (id) =>
      canaux
        .get(`realtime:booking:${id}`)
        ?.send(
          JSON.stringify([
            null,
            null,
            `realtime:booking:${id}`,
            "broadcast",
            { type: "broadcast", event: "change", payload: {} },
          ]),
        ),
    appels: [],
  };
  // Messages en direct (Realtime) : chaque message est [_, numéro, canal, événement, données].
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
    ws.onMessage((message) => {
      const [entree, numero, canal, evenement] = JSON.parse(`${message}`) as string[];
      if (evenement === "phx_join") canaux.set(canal!, ws);
      if (evenement === "phx_leave") canaux.delete(canal!);
      ws.send(JSON.stringify([entree, numero, canal, "phx_reply", { status: "ok", response: {} }]));
    });
  });
  await page.route("**/rest/v1/rpc/*", async (route) => {
    const fonction = route.request().url().split("/rpc/")[1]!.split("?")[0]!;
    const p = (route.request().postDataJSON() ?? {}) as Record<string, never>;
    faux.appels.push([fonction, p]);
    const reponses: Record<string, () => unknown> = {
      get_public_settings: () => ({
        contact_phone: "770000001",
        wave_auto: faux.auto,
        whatsapp_enabled: faux.whatsapp,
        manager_first_name: "Prénom",
        manager_last_name: "Nom",
        manager_role: "Responsable",
      }),
      get_public_universities: () => UNIVERSITES,
      get_public_trips: () => faux.trips,
      get_public_trip: () => DETAILS[p.p_trip_ref!] ?? null,
      passenger_reserve: () => {
        if (faux.refus) return { ok: false, details: null, ...faux.refus };
        const { passengers } = p.p_payload as unknown as {
          passengers: { full_name: string; fare: number }[];
        };
        const attente = fiche(
          "pending",
          passengers.map((x) => x.full_name),
        );
        attente.passengers.forEach((x, i) => {
          x.price = passengers[i]!.fare;
          if (faux.auto) x.trip.payment_url = null;
        });
        faux.bookings = [attente];
        return {
          ok: true,
          booking_id: RESERVATION,
          code: CODE,
          session: "jeton-de-test",
          expires_at: dans(4 * HEURE),
          total: passengers.reduce((n, x) => n + x.fare, 0),
          deposit_total: 1500 * passengers.length,
          payment_url: faux.auto ? null : LIEN,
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
      passenger_choose_payment: () => {
        faux.bookings = faux.bookings.map((b) => ({ ...b, pay_deposit: p.p_deposit }));
        return { ok: true };
      },
      passenger_cancel: () => {
        faux.bookings = [fiche("cancelled", ["Awa Diop"])];
        return { ok: true };
      },
      passenger_logout: () => ({ ok: true }),
      passenger_register_device: () => ({ ok: true }),
    };
    await route.fulfill({ json: reponses[fonction]?.() ?? null });
  });
  // La fonction en ligne qui parle à Wave
  await page.route("**/functions/v1/wave-checkout", async (route) => {
    const p = (route.request().postDataJSON() ?? {}) as Record<string, never>;
    faux.appels.push(["wave-checkout", p]);
    if (faux.paye) faux.bookings = [fiche("confirmed", ["Awa Diop"])];
    const reponses: Record<string, object> = {
      payer: { ok: true, url: PAGE_WAVE },
      verifier: { ok: true, paid: faux.paye },
      tester: { ok: true, cle: "ok", webhook: true, site: true },
    };
    await route.fulfill({ json: reponses[p.action!] });
  });
  // La fonction en ligne des notifications et de WhatsApp
  await page.route("**/functions/v1/notifications", async (route) => {
    const p = (route.request().postDataJSON() ?? {}) as Record<string, never>;
    faux.appels.push(["notifications", p]);
    const reponses: Record<string, object> = {
      cle: { ok: true, cle: CLE_PUSH },
      whatsapp: { ok: true, secrets: true, accepte: true },
    };
    await route.fulfill({ json: reponses[p.action!] ?? { ok: true } });
  });
  // La page de paiement est remplacée par une page vide.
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
