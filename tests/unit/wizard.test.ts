import { describe, expect, it } from "vitest";

import { TRIP } from "./fixtures/trip";
import type { PublicTripDetail } from "@/lib/domain/public-types";
import {
  emptyRow,
  fareOf,
  pointsForStop,
  rowErrors,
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
  ...TRIP,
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
  ...over,
});

describe("pointsForStop / withStop", () => {
  it("au départ de Ziguinchor, les points du campus valent pour tous les arrêts", () => {
    expect(pointsForStop(TRIP, KAOLACK).map((p) => p.id)).toEqual([PAVILLON]);
    expect(pointsForStop(TRIP, DAKAR).map((p) => p.id)).toEqual([PAVILLON]);
  });

  it("au départ de Dakar, seuls les points de l'arrêt choisi, dans l'ordre", () => {
    expect(pointsForStop(DEPUIS_DAKAR, id(32)).map((p) => p.name)).toEqual([
      "Patte d'Oie",
      "Colobane",
    ]);
    expect(pointsForStop(DEPUIS_DAKAR, id(31)).map((p) => p.name)).toEqual(["Rufisque"]);
  });

  it("un point unique est choisi d'office, un point devenu invalide est effacé", () => {
    expect(withStop(TRIP, emptyRow(), KAOLACK).boardingPointId).toBe(PAVILLON);
    const r = withStop(DEPUIS_DAKAR, { ...emptyRow(), boardingPointId: id(43) }, id(32));
    expect(r.boardingPointId).toBe("");
    const garde = withStop(DEPUIS_DAKAR, { ...emptyRow(), boardingPointId: id(41) }, id(32));
    expect(garde.boardingPointId).toBe(id(41));
  });
});

describe("montants", () => {
  it("tarif par arrêt, 0 si l'arrêt est inconnu", () => {
    expect(fareOf(TRIP, KAOLACK)).toBe(8000);
    expect(fareOf(TRIP, "inconnu")).toBe(0);
  });

  it("acompte à payer maintenant, reste à payer le jour du départ", () => {
    const rows = [fiche(), fiche({ stopId: DAKAR })];
    expect(totals(TRIP, rows, 1500)).toEqual({ total: 16500, payNow: 3000, later: 13500 });
  });
});

describe("rowErrors", () => {
  it("fiche complète : aucune erreur", () => {
    expect(rowErrors(TRIP, [fiche()])).toEqual([{}]);
  });

  it("signale chaque champ manquant, sous le bon champ", () => {
    expect(
      rowErrors(TRIP, [
        fiche({ fullName: " A " }),
        fiche({ phone: "77 12" }),
        fiche({ stopId: "" }),
        fiche({ fullName: "Fatou Sarr", boardingPointId: "" }),
        emptyRow(),
      ]),
    ).toEqual([
      { fullName: "Saisissez le prénom et le nom." },
      { phone: "Saisissez un numéro à 9 chiffres." },
      { stopId: "Choisissez votre arrêt." },
      { boardingPointId: "Choisissez le point d'embarquement." },
      {
        fullName: "Saisissez le prénom et le nom.",
        phone: "Saisissez un numéro à 9 chiffres.",
        stopId: "Choisissez votre arrêt.",
      },
    ]);
  });

  it("repère un passager saisi deux fois (casse et espaces ignorés, comme en SQL)", () => {
    const errs = rowErrors(TRIP, [
      fiche({ fullName: "Aïssatou Ndiaye" }),
      fiche({ fullName: "  AÏSSATOU   ndiaye", phone: "771234567" }),
    ]);
    expect(errs).toEqual([{}, { fullName: "Ce passager figure deux fois dans le groupe." }]);
  });
});
