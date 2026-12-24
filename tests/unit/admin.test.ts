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
} from "@/lib/domain/admin-view";
import { journalDetails, journalSubject } from "@/lib/domain/journal";
import { SECTIONS, settingError, settingValue } from "@/lib/domain/settings-form";
import {
  draftErrors,
  draftOf,
  routePayload,
  tripPayload,
  type TripDraft,
} from "@/lib/domain/trip-draft";
import { listColumns, listRows } from "@/lib/export-passagers";

const NOW = new Date("2027-01-01T12:00:00Z");
const passager = (o: Partial<AdminPassenger>) =>
  ({
    booking_id: "b1",
    booker_name: "Awa Diop",
    booker_phone: "771234567",
    payer_phone: null,
    deposit_amount: 1500,
    expires_at: "2027-01-01T15:00:00Z",
    full_name: "Awa Diop",
    phone: "771234567",
    stop: "Kaolack",
    stop_position: 4,
    boarding_point: "ABC",
    seat_no: null,
    price: 8000,
    paid_amount: 1500,
    remaining: 6500,
    status: "confirmed",
    ...o,
  }) as AdminPassenger;
const voyage = (o: Partial<AdminTrip> = {}) =>
  ({
    origin: "Ziguinchor",
    bus_label: "Bus 1",
    bus_number: 1,
    departure_at: "2027-01-02T19:30:00Z",
    boarding_time: "17:30:00",
    registration_closes_at: "2027-01-02T17:30:00Z",
    capacity: 60,
    free_seats: 10,
    payment_url: "https://pay.test/1",
    is_published: true,
    deleted_at: null,
    ...o,
  }) as AdminTrip;

it("à valider : une carte par réservation, la plus urgente d'abord", () => {
  const r = toValidate([
    passager({}),
    passager({ booking_id: "b2", expires_at: "2027-01-01T13:00:00Z", payer_phone: "780000000" }),
    passager({ full_name: "Fatou" }),
  ]);
  expect(r.map((b) => [b.id, b.amount, b.payer, b.passengers.length])).toEqual([
    ["b2", 1500, "780000000", 1],
    ["b1", 3000, "771234567", 2],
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

describe("formulaire d'une caravane", () => {
  const saisie: TripDraft = {
    ...draftOf(voyage()),
    stops: [
      { key: "a", name: "Dakar", fare: "8500" },
      { key: "b", name: "Mbour", fare: "8000" },
    ],
    points: [{ key: "p", stopKey: "a", name: " Sédiment ", is_active: true }],
  };

  it("lire puis renvoyer un voyage ne change rien", () => {
    expect(tripPayload(saisie)).toEqual({
      bus_label: "Bus 1",
      origin: "Ziguinchor",
      departure_at: "2027-01-02T19:30:00.000Z",
      boarding_time: "17:30",
      registration_closes_at: "2027-01-02T17:30:00.000Z",
      capacity: 60,
      payment_url: "https://pay.test/1",
    });
    expect(routePayload(saisie).points).toEqual([{ stop: "Dakar", name: "Sédiment" }]);
  });

  it("le lien de paiement est obligatoire pour publier, pas pour un brouillon", () => {
    const sansLien = { ...saisie, paymentUrl: " " };
    expect(draftErrors(saisie, true, NOW)).toEqual({});
    expect(draftErrors(sansLien, false, NOW)).toEqual({});
    expect(Object.keys(draftErrors(sansLien, true, NOW))).toEqual(["paymentUrl"]);
    expect(draftErrors({ ...saisie, paymentUrl: "http://x.sn" }, false, NOW).paymentUrl).toMatch(
      "https://",
    );
  });

  it("refuse une date passée, une capacité et des arrêts impossibles", () => {
    const e = draftErrors(
      { ...saisie, date: "2026-12-31", capacity: "0", stops: [saisie.stops[0]!, saisie.stops[0]!] },
      true,
      NOW,
    );
    expect(Object.keys(e).sort()).toEqual(["capacity", "date", "stops"]);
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
        fields: { phone: ["771234567", "780000000"], stop_id: ["x", "y"], seat_no: [null, 4] },
      },
      { table: "trip_stops", op: "INSERT", name: "Kaolack", bus: "Bus 1", fields: {} },
    ],
  };
  expect(journalSubject(e)).toBe("Awa Diop · Bus 1");
  expect(journalDetails(e)).toEqual([
    "Téléphone : 77 123 45 67 → 78 000 00 00",
    "Place : vide → 4",
  ]);
});

it("liste : validés seulement, dans l'ordre de la route ; sans montant pour le chauffeur", () => {
  const p = [
    passager({ full_name: "Zeynab", stop_position: 1 }),
    passager({ full_name: "Awa" }),
    passager({ full_name: "Attend", status: "pending" }),
  ];
  expect(listRows(p, true).map((l) => [l[0], l[1], l[8]])).toEqual([
    [1, "Zeynab", 6500],
    [2, "Awa", 6500],
  ]);
  expect(listRows(p, false)[0]).toHaveLength(listColumns(false).length);
  expect(listColumns(false).join()).not.toMatch(/Tarif|Acompte|encaisser/);
});
