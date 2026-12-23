// Cas 6 (doublons, quota) de ARCHITECTURE §14.3.
import { describe, expect, it } from "vitest";

import {
  checkReservationLimits,
  identityKey,
  isValidPhone,
  normalizeName,
  normalizePhone,
  type ExistingPassenger,
} from "@/lib/domain/identity";

const existant = (o: Partial<ExistingPassenger> = {}): ExistingPassenger => ({
  phone: "700000000",
  name: "Test",
  bookerPhone: "700000000",
  active: true,
  noSeat: false,
  ...o,
});

describe("identité", () => {
  it("normalise téléphone et nom (accents conservés)", () => {
    expect(normalizePhone("+221 70 000 00 00")).toBe("700000000");
    expect(isValidPhone("700000000")).toBe(true);
    expect(isValidPhone("70000000")).toBe(false);
    expect(normalizeName("  Awa   NDIAYE ")).toBe("awa ndiaye");
    expect(normalizeName("Aïssatou")).toBe("aïssatou");
    expect(identityKey("700000000", "Awa Ndiaye")).toBe(
      identityKey("+221700000000", " awa  ndiaye"),
    );
  });
});

describe("cas 6 : contrôles d'une réservation", () => {
  it("refuse la même personne déjà inscrite sur le départ", () => {
    expect(
      checkReservationLimits({
        bookerPhone: "711111111",
        rows: [{ phone: "700000000", name: "TEST" }],
        existing: [existant()],
        max: 5,
      }),
    ).toBe("BDT_DUPLICATE_PASSENGER");
  });

  it("refuse un doublon dans le groupe lui-même", () => {
    expect(
      checkReservationLimits({
        bookerPhone: "700000000",
        rows: [
          { phone: "700000000", name: "Test" },
          { phone: "700000000", name: "test" },
        ],
        existing: [],
        max: 5,
      }),
    ).toBe("BDT_DUPLICATE_PASSENGER");
  });

  it("même téléphone, autre nom : accepté (frères et sœurs)", () => {
    expect(
      checkReservationLimits({
        bookerPhone: "700000000",
        rows: [{ phone: "700000000", name: "Autre" }],
        existing: [existant()],
        max: 5,
      }),
    ).toBeNull();
  });

  it("ignore les annulés, expirés et « sans place » pour les doublons", () => {
    for (const e of [existant({ active: false }), existant({ noSeat: true })]) {
      expect(
        checkReservationLimits({
          bookerPhone: "799999999",
          rows: [{ phone: "700000000", name: "Test" }],
          existing: [e],
          max: 5,
        }),
      ).toBeNull();
    }
  });

  it("au plus 5 passagers actifs par réservataire sur un départ", () => {
    const cinq = Array.from({ length: 4 }, (_, i) =>
      existant({ name: `P${i}`, phone: `70000000${i}` }),
    );
    const ligne = { phone: "701111111", name: "Nouveau" };
    expect(
      checkReservationLimits({ bookerPhone: "700000000", rows: [ligne], existing: cinq, max: 5 }),
    ).toBeNull();
    expect(
      checkReservationLimits({
        bookerPhone: "700000000",
        rows: [ligne, { phone: "702222222", name: "Encore" }],
        existing: cinq,
        max: 5,
      }),
    ).toBe("BDT_BOOKER_QUOTA");
  });
});
