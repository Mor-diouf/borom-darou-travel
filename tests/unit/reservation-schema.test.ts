import { describe, expect, it } from "vitest";

import {
  firstIssue,
  reservationInputSchema,
  toReservePayload,
  type ReservationInput,
} from "@/lib/domain/schemas/reservation";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const passager = (over: Partial<ReservationInput["passengers"][number]> = {}) => ({
  fullName: "Awa  Diop ",
  phone: "77 123 45 67",
  stopId: id(11),
  boardingPointId: id(21),
  fare: 8000,
  ...over,
});

const saisie = (over: Partial<ReservationInput> = {}): ReservationInput => ({
  tripId: id(1),
  bookerName: "Awa Diop",
  bookerPhone: "771234567",
  accept: true,
  collectiveConsent: false,
  passengers: [passager()],
  requestId: id(99),
  ...over,
});

const erreur = (v: ReservationInput) => {
  const r = reservationInputSchema.safeParse(v);
  return r.success ? null : firstIssue(r.error);
};

describe("reservationInputSchema", () => {
  it("accepte une saisie correcte et normalise nom et téléphone", () => {
    const r = reservationInputSchema.parse(saisie());
    expect(r.passengers[0]).toMatchObject({ fullName: "Awa Diop", phone: "771234567" });
    expect(r.website).toBe("");
  });

  it("exige l'acceptation des conditions", () => {
    expect(erreur(saisie({ accept: false as true }))).toMatch(/accepter les conditions/);
  });

  it("le premier passager doit être le réservataire", () => {
    expect(erreur(saisie({ bookerPhone: "781234567" }))).toMatch(/premier passager/);
    expect(erreur(saisie({ bookerName: "Awa Sow" }))).toMatch(/premier passager/);
  });

  it("un groupe demande l'accord collectif", () => {
    const groupe = [passager(), passager({ fullName: "Modou Fall" })];
    expect(erreur(saisie({ passengers: groupe }))).toMatch(/chaque passager accepte/);
    expect(erreur(saisie({ passengers: groupe, collectiveConsent: true }))).toBeNull();
  });

  it("refuse un passager saisi deux fois", () => {
    const doublon = [passager(), passager({ fullName: "AWA DIOP" })];
    expect(erreur(saisie({ passengers: doublon, collectiveConsent: true }))).toMatch(/deux fois/);
  });

  it("limite le groupe à 5 passagers et refuse les identifiants invalides", () => {
    const six = Array.from({ length: 6 }, (_, i) =>
      i === 0 ? passager() : passager({ fullName: `Passager ${i}` }),
    );
    expect(erreur(saisie({ passengers: six, collectiveConsent: true }))).toMatch(/cinq/);
    expect(erreur(saisie({ tripId: "1 OR 1=1" }))).toBe("Identifiant invalide.");
    expect(erreur(saisie({ requestId: "" }))).toBe("Identifiant invalide.");
  });
});

it("toReservePayload transmet la saisie au format SQL", () => {
  const p = toReservePayload(reservationInputSchema.parse(saisie()), {
    policyVersion: "BDT-13-v5",
    termsText: "Conditions…",
  });
  expect(p).toEqual({
    request_id: id(99),
    trip_id: id(1),
    booker_name: "Awa Diop",
    booker_phone: "771234567",
    policy_version: "BDT-13-v5",
    terms_text: "Conditions…",
    accept: true,
    collective_consent: false,
    website: "",
    passengers: [
      {
        full_name: "Awa Diop",
        phone: "771234567",
        stop_id: id(11),
        boarding_point_id: id(21),
        dropoff_point_id: null,
        fare: 8000,
      },
    ],
  });
});
