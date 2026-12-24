// Statuts affichés (ARCHITECTURE V1.5).
import { describe, expect, it } from "vitest";

import { isActive, passengerStatus, STATUS_LABELS, type StatusInput } from "@/lib/domain/status";

const now = new Date("2027-01-10T12:00:00Z");
const base: StatusInput = {
  state: "pending",
  expiresAt: new Date("2027-01-10T16:00:00Z"),
  boardedAt: null,
};
const s = (o: Partial<StatusInput>, at = now) => passengerStatus({ ...base, ...o }, at);

describe("statut d'un passager", () => {
  it("en attente, validé, embarqué, refusé, annulé", () => {
    expect(s({})).toBe("pending");
    expect(s({ state: "confirmed" })).toBe("confirmed");
    expect(s({ state: "confirmed", boardedAt: now })).toBe("boarded");
    expect(s({ state: "refused" })).toBe("refused");
    expect(s({ state: "cancelled" })).toBe("cancelled");
    expect(STATUS_LABELS[s({ state: "confirmed" })]).toBe("Acompte validé · billet émis");
  });

  it("expire exactement à l'heure limite", () => {
    const limite = base.expiresAt;
    expect(s({}, new Date(limite.getTime() - 1))).toBe("pending");
    expect(s({}, limite)).toBe("expired");
  });

  it("une réservation validée, refusée ou annulée n'expire jamais", () => {
    const apres = new Date("2027-01-12T00:00:00Z");
    expect(s({ state: "confirmed" }, apres)).toBe("confirmed");
    expect(s({ state: "refused" }, apres)).toBe("refused");
    expect(s({ state: "cancelled" }, apres)).toBe("cancelled");
  });

  it("seuls les passagers en attente, validés ou embarqués occupent une place", () => {
    expect(isActive(base, now)).toBe(true);
    expect(isActive({ ...base, state: "confirmed", boardedAt: now }, now)).toBe(true);
    expect(isActive(base, base.expiresAt)).toBe(false);
    expect(isActive({ ...base, state: "refused" }, now)).toBe(false);
    expect(isActive({ ...base, state: "cancelled" }, now)).toBe(false);
  });
});
