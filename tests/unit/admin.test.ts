/** Calculs de l'administration : files, états, formulaires, journal. */
import { describe, expect, it } from "vitest";

import type { AdminPassenger, AdminTrip, JournalEntry, Route } from "@/lib/domain/admin-types";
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
import { routeDraft, routeError, routePayload, type RouteDraft } from "@/lib/domain/route-draft";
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
      pay_deposit: true, // seul l'acompte est attendu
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

describe("formulaire d'une caravane", () => {
  const saisie = draftOf(voyage());

  it("lire puis renvoyer un voyage ne change rien", () => {
    expect(tripPayload(saisie)).toEqual({
      bus_label: "Bus 1",
      route_id: "r1",
      direction: "from_campus",
      departure_at: "2027-01-02T19:30:00.000Z",
      boarding_time: "17:30",
      registration_closes_at: "2027-01-02T17:30:00.000Z",
      capacity: 60,
    });
    expect(draftErrors(saisie, NOW)).toEqual({});
  });

  it("refuse une date passée, une capacité impossible, un trajet absent", () => {
    const e = draftErrors({ ...saisie, date: "2026-12-31", capacity: "0", routeId: "" }, NOW);
    expect(Object.keys(e).sort()).toEqual(["capacity", "date", "routeId"]);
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

describe("arrêts et tarifs d'une ligne", () => {
  const ligne: Pick<Route, "cities" | "stops"> = {
    cities: ["Dakar", "Mbour"],
    stops: [
      { name: "Dakar", fare: 8500, points: [{ name: "Bountou Pikine", fare: 9000 }] },
      { name: "Mbour", fare: 0, points: [{ name: "Pamecas", fare: null }] },
    ],
  };
  /** La ligne, avec une correction. */
  const avec = (corriger: (d: RouteDraft) => void) => {
    const d = routeDraft(ligne);
    corriger(d);
    return d;
  };

  it("lire puis enregistrer ne change rien ; un point renommé garde son ancien nom", () => {
    expect(routePayload(routeDraft(ligne))).toEqual({
      cities: ["Dakar", "Mbour"],
      stops: [
        {
          name: "Dakar",
          fare: 8500,
          points: [{ name: "Bountou Pikine", fare: 9000, was: "Bountou Pikine" }],
        },
        { name: "Mbour", fare: 0, points: [{ name: "Pamecas", fare: null, was: "Pamecas" }] },
      ],
    });
    const renomme = routePayload(avec((d) => (d.stops[0]!.points[0]!.name = " Pikine ")));
    expect(renomme.stops[0]!.points[0]).toMatchObject({ name: "Pikine", was: "Bountou Pikine" });
  });

  it("signale les noms vides, les doublons et les tarifs impossibles", () => {
    expect(routeError(routeDraft(ligne))).toBeNull();
    expect(routeError(avec((d) => (d.cities = " , ")))).toMatch(/villes/);
    expect(routeError(avec((d) => (d.stops = [])))).toMatch(/au moins un arrêt/);
    expect(routeError(avec((d) => (d.stops[1]!.name = "dakar")))).toMatch(/Deux arrêts/);
    expect(routeError(avec((d) => (d.stops[1]!.points[0]!.name = "")))).toMatch(/^Mbour/);
    expect(routeError(avec((d) => (d.stops[0]!.fare = "8,5")))).toMatch(/^Dakar : le tarif/);
    expect(routeError(avec((d) => (d.stops[1]!.points[0]!.fare = "8000")))).toMatch(
      /aussi le tarif de l'arrêt/,
    );
  });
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
