// Cas 4, 5 et 31 (montants) de ARCHITECTURE §14.3.
import { describe, expect, it } from "vitest";

import {
  acceptedAmounts,
  amountDue,
  amountToPayNow,
  checkAllocation,
  depositAvailable,
  normalizeReference,
  suggestedRefund,
} from "@/lib/domain/payments";

describe("versements acceptés", () => {
  it("cas 4 : versement non vérifié refusé ; 2 000 refusé (ni acompte ni solde)", () => {
    const p = { price: 8500, paid: 0 };
    expect(checkAllocation(p, 1500, 1500, false)).toMatchObject({
      ok: false,
      error: "BDT_NOT_VERIFIED",
    });
    expect(checkAllocation(p, 2000, 1500, true)).toEqual({
      ok: false,
      error: "BDT_INVALID_AMOUNT",
      expected: [1500, 8500],
    });
  });

  it("cas 5 : acompte de 1 500 accepté, reste 7 000 ; puis seul le solde exact", () => {
    const p = { price: 8500, paid: 0 };
    expect(checkAllocation(p, 1500, 1500, true)).toEqual({ ok: true, kind: "deposit" });
    const apres = { price: 8500, paid: 1500 };
    expect(amountDue(apres)).toBe(7000);
    expect(acceptedAmounts(apres, 1500)).toEqual([{ kind: "balance", amount: 7000 }]);
    expect(checkAllocation(apres, 1500, 1500, true)).toMatchObject({
      ok: false,
      error: "BDT_INVALID_AMOUNT",
    });
    expect(checkAllocation(apres, 7000, 1500, true)).toEqual({ ok: true, kind: "balance" });
  });

  it("paiement intégral direct et billet déjà soldé", () => {
    expect(checkAllocation({ price: 8000, paid: 0 }, 8000, 1500, true)).toEqual({
      ok: true,
      kind: "full",
    });
    expect(checkAllocation({ price: 8000, paid: 8000 }, 1, 1500, true)).toMatchObject({
      ok: false,
      error: "BDT_ALREADY_PAID",
    });
  });

  it("pas d'acompte si le tarif ne dépasse pas l'acompte", () => {
    expect(acceptedAmounts({ price: 1500, paid: 0 }, 1500)).toEqual([
      { kind: "full", amount: 1500 },
    ]);
  });

  it("trop-perçu après transfert : rien n'est dû", () => {
    expect(amountDue({ price: 8000, paid: 8500 })).toBe(0);
  });

  it("cas 31 : groupe 8 000 / 8 500 / 8 500 avec acompte → soldes 20 500", () => {
    const groupe = [8000, 8500, 8500].map((price) => ({ price, paid: 0 }));
    const acomptes = groupe.map((p) => amountToPayNow(p, "deposit", 1500));
    expect(acomptes).toEqual([1500, 1500, 1500]);
    expect(groupe.reduce((n, p, i) => n + p.price - (acomptes[i] ?? 0), 0)).toBe(20500);
  });

  it("cas 32 : retour depuis Dakar, 4 × 8 500 + 1 × 8 000 avec acompte → soldes 34 500", () => {
    const tarifs = [8500, 8500, 8500, 8000, 8500];
    expect(
      tarifs.reduce((n, t) => n + t - amountToPayNow({ price: t, paid: 0 }, "deposit", 1500), 0),
    ).toBe(34500);
  });

  it("acompte proposé seulement avant l'échéance, hors liste d'attente, si chaque tarif le dépasse", () => {
    const base = {
      now: new Date("2027-01-10T12:00:00Z"),
      depositDeadline: new Date("2027-01-10T17:00:00Z"),
      waitlisted: false,
      fares: [8000, 8500],
      depositAmount: 1500,
    };
    expect(depositAvailable(base)).toBe(true);
    expect(depositAvailable({ ...base, now: base.depositDeadline })).toBe(false);
    expect(depositAvailable({ ...base, waitlisted: true })).toBe(false);
    expect(depositAvailable({ ...base, fares: [8000, 1500] })).toBe(false);
  });

  it("référence normalisée comme en base et remboursement proposé", () => {
    expect(normalizeReference("  ab12cd ")).toBe("AB12CD");
    expect(suggestedRefund(8000, 1500)).toBe(6500);
    expect(suggestedRefund(1000, 1500)).toBe(0);
  });
});
