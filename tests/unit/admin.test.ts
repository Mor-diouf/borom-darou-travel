/** Calculs de l'administration : files, états, formulaires, journal. */
import { describe, expect, it } from "vitest";

import type { AdminPassenger, AdminTrip, JournalEntry } from "@/lib/domain/admin-types";
import {
  initials,
  isUpcoming,
  nextBusLabel,
  sansAccents,
  toValidate,
  tripState,
  waveProblem,
} from "@/lib/domain/admin-view";
import { journalDetails, journalSubject } from "@/lib/domain/journal";
import {
  newPoint,
  newStop,
  reversed,
  routeError,
  routeOf,
  routePayload,
  type RouteDraft,
} from "@/lib/domain/route-draft";
import { SECTIONS, settingError, settingValue } from "@/lib/domain/settings-form";
import { draftErrors, draftOf, tripPayload } from "@/lib/domain/trip-draft";
import { listColumns, listRows } from "@/lib/export-passagers";

const NOW = new Date("2027-01-01T12:00:00Z");
const passager = (o: Partial<AdminPassenger>) =>
  ({
    booking_id: "b1",
    booker_name: "Awa Diop",
    booker_phone: "771234567",
    payer_phone: null,
    expires_at: "2027-01-01T15:00:00Z",
    full_name: "Awa Diop",
    phone: "771234567",
    stop: "Kaolack",
    stop_position: 4,
    boarding_point: "ABC",
    dropoff_point: null,
    price: 8000,
    deposit: 1500,
    pay_deposit: false,
    paid_amount: 8000,
    remaining: 0,
    status: "confirmed",
    ...o,
  }) as AdminPassenger;
const voyage = (o: Partial<AdminTrip> = {}) =>
  ({
    university_id: "ziguinchor",
    route_id: "r1",
    direction: "from_campus",
    bus_label: "Bus 1",
    bus_number: 1,
    departure_at: "2027-01-02T19:30:00Z",
    boarding_time: "17:30:00",
    registration_closes_at: "2027-01-02T17:30:00Z",
    capacity: 60,
    free_seats: 10,
    is_published: true,
    deleted_at: null,
    ...o,
  }) as AdminTrip;

it("à valider : une carte par réservation, la plus urgente d'abord", () => {
  const r = toValidate([
    passager({}),
    passager({
      booking_id: "b2",
      expires_at: "2027-01-01T13:00:00Z",
      payer_phone: "780000000",
      pay_deposit: true, // ancien acompte : lui seul est attendu
    }),
    passager({ full_name: "Fatou" }),
  ]);
  expect(r.map((b) => [b.id, b.amount, b.payer, b.passengers.length])).toEqual([
    ["b2", 1500, "780000000", 1],
    ["b1", 16000, "771234567", 2],
  ]);
});

it("état d'une caravane", () => {
  expect(tripState(voyage(), NOW)).toBe("open");
  expect(tripState(voyage({ free_seats: 0 }), NOW)).toBe("full");
  expect(tripState(voyage({ is_published: false }), NOW)).toBe("draft");
  expect(tripState(voyage(), new Date("2027-01-02T18:00:00Z"))).toBe("closed");
  expect(tripState(voyage(), new Date("2027-01-03T00:00:00Z"))).toBe("past");
  expect(tripState(voyage({ deleted_at: "2027-01-01T00:00:00Z" }), NOW)).toBe("deleted");
  expect(isUpcoming(voyage(), new Date("2027-01-03T10:00:00Z"))).toBe(true);
  expect(isUpcoming(voyage(), new Date("2027-01-04T10:00:00Z"))).toBe(false);
});

it("petits textes", () => {
  expect(nextBusLabel([{ bus_number: 2 }, { bus_number: null }])).toBe("Bus 3");
  expect(nextBusLabel([])).toBe("Bus 1");
  expect(sansAccents("Ndèye Aïssatou")).toBe("ndeye aissatou");
  expect(initials(" Mouhamadou Moustapha Sarr ")).toBe("MS");
});

it("un paiement Wave sans billet dit toujours quoi faire", () => {
  expect(waveProblem("BDT_BUS_FULL")).toMatch(/bus s'est rempli.*remboursez/);
  expect(waveProblem("BDT_STOP_CLOSED")).toMatch(/remboursez dans Wave/);
});

describe("trajet d'une caravane", () => {
  /** Tel que la base l'enregistre, au retour : le rendez-vous, puis les arrêts. */
  const arrets = [
    { id: "s2", position: 2, name: "Dakar", fare: 8500 },
    { id: "s1", position: 1, name: "Mbour", fare: 8000 },
    { id: "s3", position: 3, name: "Retiré", fare: 0 }, // figure encore sur un billet
  ];
  const point = (stop_id: string | null, position: number, name: string, fare: number | null) => ({
    id: `${stop_id}-${position}`,
    stop_id,
    position,
    name,
    fare,
    is_active: name !== "Fermé",
  });
  const points = [
    point(null, 1, "Pavillon ABC", null),
    point("s2", 2, "Sédiment", 9000),
    point("s2", 1, "Bountou Pikine", null),
    point("s2", 3, "Fermé", null),
    point("s1", 1, "Mbour", null), // ajouté par la base, faute de lieu précis
  ];
  const saisie = draftOf(voyage(), routeOf(arrets, points, "from_campus"));
  const erreurs = (corriger: (d: RouteDraft) => void) => {
    const d = structuredClone(saisie);
    corriger(d);
    return routeError(d, "Ziguinchor");
  };

  it("lire puis renvoyer un voyage ne change rien", () => {
    expect(tripPayload(saisie)).toEqual({
      bus_label: "Bus 1",
      university_id: "ziguinchor",
      direction: "from_campus",
      stops: [
        { name: "Mbour", fare: 8000, was: "Mbour", points: [] },
        {
          name: "Dakar",
          fare: 8500,
          was: "Dakar",
          points: [
            { name: "Bountou Pikine", fare: null, was: "Bountou Pikine" },
            { name: "Sédiment", fare: 9000, was: "Sédiment" },
          ],
        },
      ],
      campus_points: [{ name: "Pavillon ABC", was: "Pavillon ABC" }],
      departure_at: "2027-01-02T19:30:00.000Z",
      boarding_time: "17:30",
      registration_closes_at: "2027-01-02T17:30:00.000Z",
      capacity: 60,
    });
    expect(draftErrors(saisie, "Ziguinchor", NOW)).toEqual({});
  });

  it("changer de sens retourne le trajet", () => {
    const trois = {
      ...saisie,
      stops: [...saisie.stops, { ...newStop(), name: "Thiès", fare: "1" }],
    };
    const p = routePayload(reversed(trois, "to_campus"));
    expect(p.stops.map((x) => x.name)).toEqual(["Dakar", "Thiès", "Mbour"]);
    expect(p).not.toHaveProperty("campus_points");
    expect(reversed(trois, "from_campus")).toBe(trois);
  });

  it("dit ce qui manque dans le trajet, en nommant le lieu", () => {
    expect(erreurs(() => undefined)).toBeNull();
    expect(erreurs((d) => (d.end = newStop()))).toMatch(/lieu d'arrivée/);
    expect(erreurs((d) => (d.stops[0]!.name = " "))).toMatch(/pas de nom/);
    expect(erreurs((d) => (d.stops[0]!.name = "dakar"))).toMatch(/« dakar » est écrit deux fois/i);
    expect(erreurs((d) => (d.stops[0]!.name = "Ziguinchor"))).toMatch(/deux fois/);
    expect(erreurs((d) => (d.stops[0]!.fare = "0"))).toBe("Mbour : indiquez le prix.");
    expect(erreurs((d) => (d.end.points[1]!.name = "bountou pikine"))).toMatch(/^Dakar : /);
    expect(erreurs((d) => (d.end.points[1]!.name = ""))).toMatch(/^Dakar : .*pas de nom/);
    expect(erreurs((d) => d.campus.push(newPoint("Pavillon ABC")))).toMatch(/^Ziguinchor : /);
  });

  it("refuse une date passée, une capacité impossible, un trajet absent", () => {
    const faux = { ...saisie, date: "2026-12-31", capacity: "0", end: newStop() };
    expect(Object.keys(draftErrors(faux, "Ziguinchor", NOW)).sort()).toEqual([
      "capacity",
      "date",
      "route",
    ]);
  });
});

it("lien Wave : accepté avec ou sans montant, enregistré sans", () => {
  const champ = SECTIONS.paiement!.fields.find((f) => f.key === "wave_link")!;
  const lien = "https://pay.wave.com/m/M_sn_TEST/c/sn/";
  for (const saisie of [lien, ` ${lien}?amount= `, `${lien}?amount=8000`]) {
    expect(settingError(champ, saisie)).toBeNull();
    expect(settingValue(champ, saisie)).toBe(lien);
  }
  expect(settingValue(champ, " ")).toBeNull();
  for (const faux of ["pay.wave.com/m/x", "https://wave.com/x", "https://pay.wave.com.sn/m/x"]) {
    expect(settingError(champ, faux)).toMatch("https://pay.wave.com/");
  }
});

it("réglages : contrôle et valeur envoyée", () => {
  const champ = (cle: string) =>
    Object.values(SECTIONS)
      .flatMap((s) => s.fields)
      .find((f) => f.key === cle)!;
  expect(settingError(champ("contact_phone"), "77 123")).not.toBeNull();
  expect(settingValue(champ("contact_phone"), "+221 77 123 45 67")).toBe("771234567");
  expect(settingValue(champ("contact_phone"), " ")).toBeNull();
  expect(settingValue(champ("tagline"), " ")).toBe("");
  expect(settingError(champ("booking_expiry_hours"), "73")).toBe("Entre 1 et 72.");
  expect(settingError(champ("brand_name"), "")).not.toBeNull();
});

it("journal : le sujet et ce qui a changé", () => {
  const e: JournalEntry = {
    txid: 1,
    at: "2027-01-01T10:00:00Z",
    action: "Fiche passager modifiée",
    actor_kind: "admin",
    actor: "Awa",
    changes: [
      {
        table: "passengers",
        op: "UPDATE",
        name: "Awa Diop",
        bus: "Bus 1",
        fields: { phone: ["771234567", "780000000"], stop_id: ["x", "y"], price: [8000, 8500] },
      },
      { table: "trip_stops", op: "INSERT", name: "Kaolack", bus: "Bus 1", fields: {} },
    ],
  };
  expect(journalSubject(e)).toBe("Awa Diop · Bus 1");
  expect(journalDetails(e)).toEqual([
    "Téléphone : 77 123 45 67 → 78 000 00 00",
    expect.stringMatching(/^Tarif : 8\s000\sF → 8\s500\sF$/),
  ]);
});

it("liste : validés seulement, dans l'ordre de la route ; sans montant pour le chauffeur", () => {
  const p = [
    passager({ full_name: "Zeynab", stop_position: 1 }),
    passager({ full_name: "Awa" }),
    passager({ full_name: "Attend", status: "pending" }),
  ];
  expect(listRows(p, true).map((l) => [l[0], l[1], l[8]])).toEqual([
    [1, "Zeynab", 0],
    [2, "Awa", 0],
  ]);
  expect(listRows(p, false)[0]).toHaveLength(listColumns(false).length);
  expect(listColumns(false).join()).not.toMatch(/Tarif|Payé|encaisser/);
});
