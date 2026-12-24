// Cas 34 (tri des bus) et 37 (dates françaises), formats, codes et erreurs.
import { describe, expect, it } from "vitest";

import {
  formatCodeFromBytes,
  generateCode,
  looksLikeCode,
  normalizeCode,
  parseTicketToken,
  ticketToken,
} from "@/lib/domain/codes";
import { errorMessage, parseDbError } from "@/lib/domain/errors";
import { formatMoney } from "@/lib/domain/money";
import {
  dakarToInstant,
  formatClock,
  formatLongDate,
  formatLongDateTime,
  formatShortDateTime,
} from "@/lib/domain/time";
import { busNumber, compareTrips } from "@/lib/domain/trips";

describe("dates et montants", () => {
  it("cas 37 : « Vendredi 1er janvier 2027 »", () => {
    expect(formatLongDateTime("2027-01-01T00:00:00Z")).toMatch(
      /^Vendredi 1er janvier 2027 à 00 h 00$/,
    );
    expect(formatLongDate("2027-01-01T00:00:00Z")).toBe("Vendredi 1er janvier 2027");
    expect(formatLongDate("2027-01-11T00:00:00Z")).toBe("Lundi 11 janvier 2027");
    expect(formatLongDate("pas une date")).toBe("Date à préciser");
  });

  it("formats courts et heures de Dakar", () => {
    expect(formatShortDateTime("2026-12-19T17:30:00Z")).toBe("Sam. 19 déc. · 17 h 30");
    expect(formatClock("17:30:00")).toBe("17 h 30");
    expect(dakarToInstant("2027-01-10", "18:00").toISOString()).toBe("2027-01-10T18:00:00.000Z");
    expect(() => dakarToInstant("10/01/2027", "18:00")).toThrow();
  });

  it("montants en F CFA avec espaces insécables", () => {
    expect(formatMoney(8000).replace(/\s/g, " ")).toBe("8 000 F CFA");
    expect(formatMoney(8000)).not.toContain(" ");
  });
});

describe("cas 34 : tri des bus", () => {
  it("Bus 1, 2, 3, 10, 12", () => {
    const d = new Date("2027-01-10T18:00:00Z");
    const bus = ["Bus 10", "Bus 3", "Bus 12", "Bus 1", "Bus 2"].map((busLabel) => ({
      busLabel,
      departureAt: d,
    }));
    expect(bus.sort(compareTrips).map((b) => b.busLabel)).toEqual([
      "Bus 1",
      "Bus 2",
      "Bus 3",
      "Bus 10",
      "Bus 12",
    ]);
    expect(busNumber("Retour")).toBeNull();
  });

  it("à numéro égal, le départ le plus proche d'abord ; sans numéro, à la fin", () => {
    const a = { busLabel: "Bus 1", departureAt: new Date("2027-01-11T18:00:00Z") };
    const b = { busLabel: "Bus 1", departureAt: new Date("2027-01-10T18:00:00Z") };
    const c = { busLabel: "Navette", departureAt: new Date("2027-01-09T18:00:00Z") };
    expect([a, c, b].sort(compareTrips)).toEqual([b, a, c]);
  });
});

describe("code confidentiel", () => {
  it("format XXXX-XXXX, alphabet sans I, L, O, U", () => {
    expect(formatCodeFromBytes(new Uint8Array([0, 0, 0, 0, 0]))).toBe("0000-0000");
    expect(formatCodeFromBytes(new Uint8Array([255, 255, 255, 255, 255]))).toBe("ZZZZ-ZZZZ");
    for (let i = 0; i < 50; i++)
      expect(generateCode()).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  });

  it("saisie tolérante : minuscules, espaces, O→0, I/L→1 ; anciens codes UUID acceptés", () => {
    expect(normalizeCode("ab1o-il23")).toBe("AB10-1123".replace("-", ""));
    expect(normalizeCode(" 7k2m 9p4q ")).toBe("7K2M9P4Q");
    expect(looksLikeCode("7k2m-9p4q")).toBe(true);
    expect(looksLikeCode("2f1c4e9a-3b7d-4c2e-9f1a-0b2c3d4e5f60")).toBe(true);
    expect(looksLikeCode("123")).toBe(false);
  });

  it("jeton du billet QR", () => {
    expect(ticketToken("abc")).toBe("BDT:abc");
    expect(parseTicketToken(" BDT:2f1c4e9a-3b7d-4c2e-9f1a-0b2c3d4e5f60 ")).toBe(
      "2f1c4e9a-3b7d-4c2e-9f1a-0b2c3d4e5f60",
    );
    expect(parseTicketToken("https://exemple.com")).toBeNull();
  });
});

describe("messages d'erreur", () => {
  it("traduit les codes, avec les détails utiles", () => {
    expect(errorMessage("BDT_SEAT_TAKEN")).toMatch(/vient d'être prise/);
    expect(
      errorMessage("BDT_FARE_CHANGED", { stop: "Kaolack", old_fare: 8000, new_fare: 8500 }),
    ).toMatch(/Kaolack.*8.500.*8.000/);
    expect(errorMessage("INCONNU")).toMatch(/erreur est survenue/);
    expect(
      parseDbError({ message: "BDT_INVALID_AMOUNT", details: '{"expected":[1500,8000]}' }),
    ).toEqual({
      code: "BDT_INVALID_AMOUNT",
      details: { expected: [1500, 8000] },
    });
  });
});
