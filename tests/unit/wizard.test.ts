// Assistant de réservation : points possibles, tarifs, contrôle des fiches.
import { describe, expect, it } from "vitest";

import { ALLER, TRIP } from "./fixtures/trip";
import {
  boardingPoints,
  dropoffPoints,
  emptyRow,
  fareOf,
  rowErrors,
  stopFares,
  totalOf,
  withStop,
  type WizardRow,
} from "@/lib/domain/wizard";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
// Retour (TRIP)
const KAOLACK = id(11);
const DAKAR = id(13);
const PAVILLON = id(21);
const SEDIMENT = id(22);
const PIKINE = id(23);
// Aller
const DEPUIS_DAKAR = id(31);
const DEPUIS_MBOUR = id(32);

const fiche = (over: Partial<WizardRow> = {}): WizardRow => ({
  fullName: "Awa Diop",
  phone: "77 123 45 67",
  stopId: KAOLACK,
  boardingPointId: PAVILLON,
  dropoffPointId: "",
  ...over,
});

describe("points possibles pour un arrêt", () => {
  it("à l'aller, on monte à un point de l'arrêt choisi, dans l'ordre", () => {
    expect(boardingPoints(ALLER, DEPUIS_DAKAR).map((p) => p.name)).toEqual([
      "Bountou Pikine",
      "Sédiment",
    ]);
    expect(boardingPoints(ALLER, DEPUIS_MBOUR).map((p) => p.name)).toEqual(["Pamecas"]);
    expect(dropoffPoints(ALLER, DEPUIS_DAKAR)).toEqual([]);
  });

  it("au retour, on monte à l'université et on descend à un point de l'arrêt", () => {
    expect(boardingPoints(TRIP, DAKAR).map((p) => p.id)).toEqual([PAVILLON]);
    expect(dropoffPoints(TRIP, DAKAR).map((p) => p.id)).toEqual([SEDIMENT, PIKINE]);
    expect(dropoffPoints(TRIP, KAOLACK)).toEqual([]);
  });

  it("un point unique est choisi d'office, un point devenu invalide est effacé", () => {
    expect(withStop(ALLER, emptyRow(), DEPUIS_MBOUR).boardingPointId).toBe(id(43));
    const change = withStop(ALLER, { ...emptyRow(), boardingPointId: id(43) }, DEPUIS_DAKAR);
    expect(change.boardingPointId).toBe("");
    const garde = withStop(TRIP, { ...emptyRow(), dropoffPointId: PIKINE }, DAKAR);
    expect(garde).toMatchObject({ boardingPointId: PAVILLON, dropoffPointId: PIKINE });
  });
});

describe("tarifs", () => {
  it("celui du point choisi, sinon celui de l'arrêt, 0 si l'arrêt est inconnu", () => {
    expect(fareOf(TRIP, fiche())).toBe(8000);
    expect(fareOf(TRIP, fiche({ stopId: DAKAR, dropoffPointId: SEDIMENT }))).toBe(8500);
    expect(fareOf(TRIP, fiche({ stopId: DAKAR, dropoffPointId: PIKINE }))).toBe(9000);
    expect(fareOf(ALLER, fiche({ stopId: DEPUIS_DAKAR, boardingPointId: id(42) }))).toBe(9000);
    expect(fareOf(TRIP, fiche({ stopId: "inconnu" }))).toBe(0);
  });

  it("un arrêt annonce son plus petit et son plus grand tarif", () => {
    const [kaolack, , dakar] = TRIP.stops;
    expect(stopFares(TRIP, dakar!)).toEqual({ min: 8500, max: 9000 });
    expect(stopFares(TRIP, kaolack!)).toEqual({ min: 8000, max: 8000 });
  });

  it("le groupe paie la totalité de ses tarifs", () => {
    const rows = [fiche(), fiche({ stopId: DAKAR, dropoffPointId: PIKINE })];
    expect(totalOf(TRIP, rows)).toBe(17000);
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
      { stopId: "Choisissez votre destination." },
      { boardingPointId: "Choisissez le point d'embarquement." },
      {
        fullName: "Saisissez le prénom et le nom.",
        phone: "Saisissez un numéro à 9 chiffres.",
        stopId: "Choisissez votre destination.",
      },
    ]);
  });

  it("demande le point de descente seulement si l'arrêt en a", () => {
    expect(rowErrors(TRIP, [fiche({ stopId: DAKAR })])).toEqual([
      { dropoffPointId: "Choisissez le point de descente." },
    ]);
    expect(rowErrors(ALLER, [fiche({ stopId: "" })])).toEqual([
      { stopId: "Choisissez votre lieu d'embarquement." },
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
