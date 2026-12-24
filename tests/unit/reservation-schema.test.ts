import { describe, expect, it } from "vitest";

import {
  firstIssue,
  looksLikeBot,
  MIN_FILL_MS,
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
  requestedSeat: 3,
  ...over,
});

const saisie = (over: Partial<ReservationInput> = {}): ReservationInput => ({
  tripId: id(1),
  bookerName: "Awa Diop",
  bookerPhone: "771234567",
  method: "wave",
  plan: "deposit",
  accept: true,
  understood: true,
  collectiveConsent: false,
  wantsCodeByWhatsapp: false,
  expectWaitlist: false,
  passengers: [passager()],
  startedAt: 1_000,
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

  it("exige l'acceptation des conditions et la règle des 5 minutes", () => {
    expect(erreur(saisie({ accept: false as true }))).toMatch(/accepter les conditions/);
    expect(erreur(saisie({ understood: false as true }))).toMatch(/J'ai compris/);
  });

  it("le premier passager doit être le réservataire", () => {
    expect(erreur(saisie({ bookerPhone: "781234567" }))).toMatch(/premier passager/);
    expect(erreur(saisie({ bookerName: "Awa Sow" }))).toMatch(/premier passager/);
  });

  it("un groupe demande l'accord collectif", () => {
    const groupe = [passager(), passager({ fullName: "Modou Fall", requestedSeat: 4 })];
    expect(erreur(saisie({ passengers: groupe }))).toMatch(/chaque passager accepte/);
    expect(erreur(saisie({ passengers: groupe, collectiveConsent: true }))).toBeNull();
  });

  it("refuse un doublon de passager ou de siège", () => {
    const doublon = [passager(), passager({ fullName: "AWA DIOP", requestedSeat: 4 })];
    expect(erreur(saisie({ passengers: doublon, collectiveConsent: true }))).toMatch(/deux fois/);
    const memeSiege = [passager(), passager({ fullName: "Modou Fall" })];
    expect(erreur(saisie({ passengers: memeSiege, collectiveConsent: true }))).toMatch(
      /déjà choisi/,
    );
  });

  it("limite le groupe à 5 passagers et refuse les identifiants invalides", () => {
    const six = Array.from({ length: 6 }, (_, i) =>
      i === 0 ? passager() : passager({ fullName: `Passager ${i}`, requestedSeat: null }),
    );
    expect(erreur(saisie({ passengers: six, collectiveConsent: true }))).toMatch(/cinq/);
    expect(erreur(saisie({ tripId: "1 OR 1=1" }))).toBe("Identifiant invalide.");
    expect(erreur(saisie({ method: "paypal" as "wave" }))).toMatch(/moyen de paiement/);
  });
});

describe("looksLikeBot", () => {
  it("champ piège rempli ou envoi trop rapide", () => {
    expect(looksLikeBot({ website: "", startedAt: 0 }, MIN_FILL_MS)).toBe(false);
    expect(looksLikeBot({ website: "", startedAt: 0 }, MIN_FILL_MS - 1)).toBe(true);
    expect(looksLikeBot({ website: "http://spam", startedAt: 0 }, 60_000)).toBe(true);
  });
});

describe("toReservePayload", () => {
  const consent = { policyVersion: "BDT-13-v3", termsText: "Conditions…" };

  it("transmet la saisie au format SQL", () => {
    const p = toReservePayload(reservationInputSchema.parse(saisie()), consent);
    expect(p).toMatchObject({
      trip_id: id(1),
      plan: "deposit",
      accept: true,
      collective_consent: false,
      policy_version: "BDT-13-v3",
      passengers: [{ full_name: "Awa Diop", phone: "771234567", requested_seat: 3, fare: 8000 }],
    });
  });

  it("liste d'attente : paiement complet et aucun siège demandé", () => {
    const p = toReservePayload(
      reservationInputSchema.parse(saisie({ expectWaitlist: true })),
      consent,
    );
    expect(p.plan).toBe("full");
    expect(p.passengers[0]?.requested_seat).toBeNull();
  });
});
