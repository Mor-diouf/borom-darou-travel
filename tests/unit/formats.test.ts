// Dates françaises, montants, codes et messages d'erreur.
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
  formatDay,
  formatLongDate,
  formatLongDateTime,
  formatShortDateTime,
} from "@/lib/domain/time";

describe("dates et montants", () => {
  it("« Vendredi 1er janvier 2027 »", () => {
    expect(formatLongDateTime("2027-01-01T00:00:00Z")).toMatch(
      /^Vendredi 1er janvier 2027 à\u00a000\u00a0h\u00a000$/,
    );
    expect(formatLongDate("2027-01-01T00:00:00Z")).toBe("Vendredi 1er janvier 2027");
    expect(formatLongDate("2027-01-11T00:00:00Z")).toBe("Lundi 11 janvier 2027");
    expect(formatDay("2026-12-31T19:30:00Z")).toBe("Jeudi 31 décembre");
    expect(formatLongDate("pas une date")).toBe("Date à préciser");
  });

  it("formats courts et heures de Dakar", () => {
    expect(formatShortDateTime("2026-12-19T17:30:00Z")).toBe("Sam. 19 déc. · 17\u00a0h\u00a030");
    expect(formatClock("17:30:00")).toBe("17\u00a0h\u00a030");
    expect(dakarToInstant("2027-01-10", "18:00").toISOString()).toBe("2027-01-10T18:00:00.000Z");
    expect(() => dakarToInstant("10/01/2027", "18:00")).toThrow();
  });

  it("montants en F CFA avec espaces insécables", () => {
    expect(formatMoney(8000).replace(/\s/g, " ")).toBe("8 000 F CFA");
    expect(formatMoney(8000)).not.toContain(" ");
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
    expect(errorMessage("BDT_BUS_FULL", { free_seats: 0 })).toBe("Ce bus est complet.");
    expect(errorMessage("BDT_BUS_FULL", { free_seats: 1 })).toMatch(/qu'une place/);
    expect(errorMessage("BDT_BUS_FULL", { free_seats: 2 })).toMatch(/que 2 places/);
    expect(
      errorMessage("BDT_FARE_CHANGED", { stop: "Kaolack", old_fare: 8000, new_fare: 8500 }),
    ).toMatch(/Kaolack.*8.500.*8.000/);
    expect(errorMessage("INCONNU")).toMatch(/erreur est survenue/);
    expect(parseDbError({ message: "BDT_BUS_FULL", details: '{"free_seats":1}' })).toEqual({
      code: "BDT_BUS_FULL",
      details: { free_seats: 1 },
    });
  });
});
