// Cas 3, 5, 7, 24, 33 et 38 de ARCHITECTURE §14.3.
import { describe, expect, it } from "vitest";

import {
  allocateSeats,
  emptySeats,
  freeSeatCount,
  seatMap,
  type SeatRow,
} from "@/lib/domain/seats";
import { fillAlert, tripSummary } from "@/lib/domain/trips";

describe("plan du bus", () => {
  it("cas 3 : un passager non payé ne réduit pas les places libres", () => {
    // Le passager inscrit mais non payé n'a AUCUNE ligne de siège : rien à marquer.
    expect(freeSeatCount(emptySeats(1))).toBe(1);
  });

  it("cas 5 : après l'acompte vérifié, capacité 1 → 0 place libre, siège « acompte »", () => {
    const rows: SeatRow[] = [
      { seatNo: 1, blockedReason: null, holder: { paid: 1500, price: 8500 } },
    ];
    expect(freeSeatCount(rows)).toBe(0);
    expect(seatMap(rows, new Set())).toEqual([{ seatNo: 1, state: "deposit" }]);
  });

  it("cas 24 : 60 places, 20 payés + 10 acomptes + 20 non payés (dont 5 à vérifier) → 30 libres", () => {
    const rows = emptySeats(60).map((r, i): SeatRow => {
      if (i < 20) return { ...r, holder: { paid: 8000, price: 8000 } };
      if (i < 30) return { ...r, holder: { paid: 1500, price: 8000 } };
      return r;
    });
    expect(freeSeatCount(rows)).toBe(30);
    expect(seatMap(rows, new Set()).filter((s) => s.state === "free")).toHaveLength(30);
  });

  it("cas 33 : 2 sièges bloqués sur 5 → 3 libres", () => {
    const rows = emptySeats(5, [1, 2]);
    expect(freeSeatCount(rows)).toBe(3);
    expect(seatMap(rows, new Set()).map((s) => s.state)).toEqual([
      "blocked",
      "blocked",
      "free",
      "free",
      "free",
    ]);
  });

  it("un siège demandé reste libre (violet), jamais bloquant", () => {
    const rows = emptySeats(3);
    expect(seatMap(rows, new Set([2])).map((s) => s.state)).toEqual(["free", "requested", "free"]);
    expect(freeSeatCount(rows)).toBe(3);
  });
});

describe("priorité au premier paiement vérifié", () => {
  const departureAt = new Date("2036-10-10T15:00:00Z");
  const now = new Date("2036-10-01T12:00:00Z");
  const at = (h: string) => new Date(`2026-12-21T${h}:00Z`);

  it("cas 38 : Alpha (total 12:10) vérifié avant Beta (acompte 12:05), tous deux sur le 3 → Beta 3, Alpha 1", () => {
    const etape1 = allocateSeats({
      capacity: 4,
      blocked: new Set(),
      holders: [],
      claimants: [{ passengerId: "alpha", claimAt: at("12:10"), requestedSeat: 3 }],
      departureAt,
      now,
    });
    expect(etape1.seats.get("alpha")).toBe(3);

    const etape2 = allocateSeats({
      capacity: 4,
      blocked: new Set(),
      holders: [
        { passengerId: "alpha", seatNo: 3, claimAt: at("12:10"), requestedSeat: 3, boarded: false },
      ],
      claimants: [{ passengerId: "beta", claimAt: at("12:05"), requestedSeat: 3 }],
      departureAt,
      now,
    });
    expect(etape2.seats.get("beta")).toBe(3);
    expect(etape2.displaced).toEqual([{ passengerId: "alpha", from: 3, to: 1 }]);
  });

  it("un titulaire embarqué, ou qui n'avait pas demandé ce siège, n'est jamais déplacé", () => {
    for (const holder of [
      { passengerId: "x", seatNo: 3, claimAt: at("12:10"), requestedSeat: 3, boarded: true },
      { passengerId: "x", seatNo: 3, claimAt: at("12:10"), requestedSeat: null, boarded: false },
    ]) {
      const r = allocateSeats({
        capacity: 4,
        blocked: new Set(),
        holders: [holder],
        claimants: [{ passengerId: "y", claimAt: at("12:05"), requestedSeat: 3 }],
        departureAt,
        now,
      });
      expect(r.seats.get("y")).toBe(1);
      expect(r.displaced).toEqual([]);
    }
  });

  it("après le départ, plus aucun déplacement", () => {
    const r = allocateSeats({
      capacity: 2,
      blocked: new Set(),
      holders: [
        { passengerId: "x", seatNo: 1, claimAt: at("12:10"), requestedSeat: 1, boarded: false },
      ],
      claimants: [{ passengerId: "y", claimAt: at("12:05"), requestedSeat: 1 }],
      departureAt,
      now: departureAt,
    });
    expect(r.seats.get("y")).toBe(2);
  });

  it("cas 27 (version pure) : dernière place, deux paiements → un seul assis, l'autre sans place", () => {
    const r = allocateSeats({
      capacity: 1,
      blocked: new Set(),
      holders: [],
      claimants: [
        { passengerId: "a", claimAt: at("12:01"), requestedSeat: null },
        { passengerId: "b", claimAt: at("12:00"), requestedSeat: null },
      ],
      departureAt,
      now,
    });
    expect(r.seats.get("b")).toBe(1);
    expect(r.seats.get("a")).toBeNull();
  });

  it("sièges bloqués jamais attribués", () => {
    const r = allocateSeats({
      capacity: 3,
      blocked: new Set([1, 3]),
      holders: [],
      claimants: [{ passengerId: "a", claimAt: at("12:00"), requestedSeat: 1 }],
      departureAt,
      now,
    });
    expect(r.seats.get("a")).toBe(2);
  });
});

describe("indicateurs d'un voyage", () => {
  it("cas 7 : solde 7 000 → confirmé ; encaissé 8 500, acomptes 1 500", () => {
    expect(
      tripSummary({
        capacity: 1,
        blockedSeats: 0,
        passengers: [{ state: "seated", paid: 8500, price: 8500, hasPendingDeclaration: false }],
        payments: [1500, 7000],
        refunds: [],
        allocations: [
          { kind: "deposit", amount: 1500 },
          { kind: "balance", amount: 7000 },
        ],
      }),
    ).toMatchObject({
      confirmed: 1,
      deposit: 0,
      free: 0,
      collected: 8500,
      deposits: 1500,
      balanceDue: 0,
    });
  });

  it("alertes de remplissage : la plus critique franchie, une seule fois", () => {
    expect(fillAlert(11, 10)).toBe("Bus bientôt complet");
    expect(fillAlert(3, 2)).toBe("Dernières places");
    expect(fillAlert(6, 0)).toBe("Bus complet");
    expect(fillAlert(2, 2)).toBeNull();
    expect(fillAlert(1, 3)).toBeNull();
  });
});
