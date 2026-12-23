// Statuts dérivés (§5) — cas 3, 29 et 31 (partie pure).
import { describe, expect, it } from "vitest";

import { isActive, passengerStatus, STATUS_LABELS, type StatusInput } from "@/lib/domain/status";

const now = new Date("2027-01-10T12:00:00Z");
const base: StatusInput = {
  state: "awaiting_payment",
  paid: 0,
  price: 8000,
  payUntil: new Date(now.getTime() + 60_000),
  balanceManualHold: false,
  balanceDeadlineOverride: null,
  tripBalanceDeadline: new Date("2027-01-10T19:00:00Z"),
  hasRefund: false,
  hasPendingDeclaration: false,
};
const s = (o: Partial<StatusInput>, at = now) => passengerStatus({ ...base, ...o }, at);

describe("statut d'un passager", () => {
  it("suit l'ordre de la table de décision", () => {
    expect(s({ state: "cancelled", hasRefund: true })).toBe("refunded");
    expect(s({ state: "cancelled" })).toBe("cancelled");
    expect(s({ state: "paid_no_seat", paid: 8000 })).toBe("paid_no_seat");
    expect(s({ state: "waitlisted", payUntil: null })).toBe("waitlisted");
    expect(s({ state: "seated", paid: 8000 })).toBe("paid_confirmed");
    expect(s({ state: "seated", paid: 1500 })).toBe("deposit_confirmed");
    expect(s({})).toBe("awaiting_payment");
    expect(s({ payUntil: null })).toBe("unpaid");
  });

  it("cas 3 : un passager non payé n'est ni confirmé ni sous acompte", () => {
    expect(["paid_confirmed", "deposit_confirmed"]).not.toContain(s({}));
  });

  it("cas 29 : expiration exactement à pay_until ; une déclaration en attente l'empêche", () => {
    const until = new Date(now.getTime());
    expect(s({ payUntil: until }, new Date(until.getTime() - 1))).toBe("awaiting_payment");
    expect(s({ payUntil: until }, until)).toBe("expired");
    expect(STATUS_LABELS[s({ payUntil: until }, until)]).toBe("Réservation expirée");
    expect(s({ payUntil: until, hasPendingDeclaration: true }, until)).toBe("payment_to_verify");
    expect(isActive({ ...base, payUntil: until }, until)).toBe(false);
    expect(isActive({ ...base, payUntil: until, hasPendingDeclaration: true }, until)).toBe(true);
  });

  it("cas 31 : à l'échéance du solde, l'acompte est suspendu ; payé et à vérifier conservés", () => {
    const echeance = base.tripBalanceDeadline;
    const juste = new Date(echeance.getTime() - 1);
    expect(s({ state: "seated", paid: 1500 }, juste)).toBe("deposit_confirmed");
    expect(s({ state: "seated", paid: 1500 }, echeance)).toBe("balance_suspended");
    expect(s({ state: "seated", paid: 8500, price: 8500 }, echeance)).toBe("paid_confirmed");
    expect(s({ state: "seated", paid: 1500, hasPendingDeclaration: true }, juste)).toBe(
      "payment_to_verify",
    );
  });

  it("cas 31 : réouverture individuelle puis suspension manuelle", () => {
    const echeance = base.tripBalanceDeadline;
    const reouvert = {
      state: "seated" as const,
      paid: 1500,
      balanceDeadlineOverride: new Date(echeance.getTime() + 600_000),
    };
    expect(s(reouvert, echeance)).toBe("deposit_confirmed");
    expect(s({ ...reouvert, balanceManualHold: true }, echeance)).toBe("balance_suspended");
    expect(s({ state: "seated", paid: 1500, balanceManualHold: true }, juste(echeance))).toBe(
      "balance_suspended",
    );
  });
});

function juste(d: Date) {
  return new Date(d.getTime() - 3_600_000);
}
