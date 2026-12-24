import { describe, expect, it } from "vitest";

import { DEMO_TRIP } from "@/lib/content/demo-trip";
import type { PublicTripDetail } from "@/lib/domain/public-types";
import {
  depositPossible,
  emptyRow,
  fareOf,
  pointsForStop,
  rowErrors,
  staleSeatRequests,
  totals,
  withStop,
  type WizardRow,
} from "@/lib/domain/wizard";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const KAOLACK = id(11);
const DAKAR = id(13);
const PAVILLON = id(21);

/** Voyage au départ de Dakar : chaque arrêt a ses propres points de montée. */
const DEPUIS_DAKAR: PublicTripDetail = {
  ...DEMO_TRIP,
  origin: "Dakar",
  stops: [
    { id: id(31), position: 1, name: "Mbour", fare: 8500 },
    { id: id(32), position: 2, name: "Ziguinchor", fare: 9000 },
  ],
  boarding_points: [
    { id: id(41), stop_id: id(32), name: "Colobane", position: 2 },
    { id: id(42), stop_id: id(32), name: "Patte d'Oie", position: 1 },
    { id: id(43), stop_id: id(31), name: "Rufisque", position: 1 },
  ],
};

const fiche = (over: Partial<WizardRow> = {}): WizardRow => ({
  fullName: "Awa Diop",
  phone: "77 123 45 67",
  stopId: KAOLACK,
  boardingPointId: PAVILLON,
  requestedSeat: null,
  ...over,
});

describe("pointsForStop / withStop", () => {
  it("au départ de Ziguinchor, les points du campus valent pour tous les arrêts", () => {
    expect(pointsForStop(DEMO_TRIP, KAOLACK).map((p) => p.id)).toEqual([PAVILLON]);
    expect(pointsForStop(DEMO_TRIP, DAKAR).map((p) => p.id)).toEqual([PAVILLON]);
  });

  it("au départ de Dakar, seuls les points de l'arrêt choisi, dans l'ordre", () => {
    expect(pointsForStop(DEPUIS_DAKAR, id(32)).map((p) => p.name)).toEqual([
      "Patte d'Oie",
      "Colobane",
    ]);
    expect(pointsForStop(DEPUIS_DAKAR, id(31)).map((p) => p.name)).toEqual(["Rufisque"]);
  });

  it("un point unique est choisi d'office, un point devenu invalide est effacé", () => {
    expect(withStop(DEMO_TRIP, emptyRow(), KAOLACK).boardingPointId).toBe(PAVILLON);
    const r = withStop(DEPUIS_DAKAR, { ...emptyRow(), boardingPointId: id(43) }, id(32));
    expect(r.boardingPointId).toBe("");
    const garde = withStop(DEPUIS_DAKAR, { ...emptyRow(), boardingPointId: id(41) }, id(32));
    expect(garde.boardingPointId).toBe(id(41));
  });
});

describe("montants", () => {
  it("tarif par arrêt, 0 si l'arrêt est inconnu", () => {
    expect(fareOf(DEMO_TRIP, KAOLACK)).toBe(8000);
    expect(fareOf(DEMO_TRIP, "inconnu")).toBe(0);
  });

  it("totaux en paiement complet et avec acompte", () => {
    const rows = [fiche(), fiche({ stopId: DAKAR })];
    expect(totals(DEMO_TRIP, rows, "full")).toEqual({ total: 16500, payNow: 16500, later: 0 });
    expect(totals(DEMO_TRIP, rows, "deposit")).toEqual({
      total: 16500,
      payNow: 3000,
      later: 13500,
    });
  });

  it("acompte proposé seulement avant l'échéance et hors liste d'attente", () => {
    const rows = [fiche()];
    const avant = new Date("2030-03-12T10:00:00Z");
    const apres = new Date("2030-03-12T18:30:00Z");
    expect(depositPossible(DEMO_TRIP, rows, false, avant)).toBe(true);
    expect(depositPossible(DEMO_TRIP, rows, true, avant)).toBe(false);
    expect(depositPossible(DEMO_TRIP, rows, false, apres)).toBe(false);
    expect(depositPossible({ ...DEMO_TRIP, deposit_amount: 8000 }, rows, false, avant)).toBe(false);
  });
});

describe("rowErrors", () => {
  it("fiche complète : aucune erreur", () => {
    expect(rowErrors(DEMO_TRIP, [fiche()])).toEqual([null]);
  });

  it("signale le premier champ manquant de chaque fiche", () => {
    expect(
      rowErrors(DEMO_TRIP, [
        fiche({ fullName: " A " }),
        fiche({ phone: "77 12" }),
        fiche({ stopId: "" }),
        fiche({ boardingPointId: "" }),
      ]),
    ).toEqual([
      "Saisissez le prénom et le nom.",
      "Saisissez un numéro à 9 chiffres.",
      "Choisissez un arrêt.",
      "Choisissez le point d'embarquement.",
    ]);
  });

  it("repère un passager saisi deux fois (casse et espaces ignorés, comme en SQL)", () => {
    const errs = rowErrors(DEMO_TRIP, [
      fiche({ fullName: "Aïssatou Ndiaye" }),
      fiche({ fullName: "  AÏSSATOU   ndiaye", phone: "771234567" }),
    ]);
    expect(errs).toEqual([null, "Ce passager figure deux fois dans le groupe."]);
  });
});

describe("staleSeatRequests", () => {
  it("garde les sièges libres ou seulement demandés, signale les autres", () => {
    const rows = [
      fiche({ requestedSeat: 3 }),
      fiche({ requestedSeat: 6 }),
      fiche({ requestedSeat: 1 }),
      fiche({ requestedSeat: 9 }),
      fiche(),
    ];
    expect(staleSeatRequests(DEMO_TRIP, rows)).toEqual([1, 9]);
  });
});
