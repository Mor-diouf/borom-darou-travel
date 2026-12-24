// Reste à payer le jour du départ (ARCHITECTURE V1.5).
import { describe, expect, it } from "vitest";

import { remainingToPay } from "@/lib/domain/deposit";

describe("reste à payer", () => {
  it("tarif − acompte, avant comme après la validation", () => {
    expect(remainingToPay({ price: 8500, deposit: 1500, paid: 0 })).toBe(7000);
    expect(remainingToPay({ price: 8500, deposit: 1500, paid: 1500 })).toBe(7000);
  });

  it("passager repris de l'ancienne version, déjà soldé : rien à payer", () => {
    expect(remainingToPay({ price: 8000, deposit: 1500, paid: 8000 })).toBe(0);
  });

  it("jamais négatif", () => {
    expect(remainingToPay({ price: 8000, deposit: 1500, paid: 8500 })).toBe(0);
    expect(remainingToPay({ price: 1000, deposit: 1500, paid: 0 })).toBe(0);
  });
});
