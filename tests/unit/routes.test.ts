// Cas 1, 2 et 32 (partie pure) de ARCHITECTURE §14.3.
import { describe, expect, it } from "vitest";

import {
  boardingOrder,
  destinationOf,
  pointsForStop,
  routeDefaults,
  templatePoints,
  templateStops,
} from "@/lib/domain/routes";

describe("itinéraires par défaut", () => {
  it("cas 1 : valeurs par défaut des deux sens", () => {
    expect(routeDefaults("Ziguinchor")).toEqual({
      boardingTime: "17:30",
      place: "ENTRE-PAVILLON ABC",
    });
    expect(routeDefaults("Dakar")).toEqual({
      boardingTime: "15:30",
      place: "Bountou Pikine / Station Total",
    });
  });

  it("cas 2 : arrêts inversés entre les sens et grilles de tarifs", () => {
    const aller = templateStops("Ziguinchor");
    const retour = templateStops("Dakar");
    expect(aller).toHaveLength(16);
    expect(aller.map((s) => s.name).reverse()).toEqual(retour.map((s) => s.name));
    expect(retour[0]?.fare).toBe(8500);
    expect(aller[6]?.fare).toBe(8000);
    expect(aller[7]?.fare).toBe(8500);
    expect(retour.map((s) => s.fare)).toEqual([...Array(9).fill(8500), ...Array(7).fill(8000)]);
    expect(aller.map((s) => s.position)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
  });

  it("cas 32 : points d'embarquement valides selon l'arrêt (retour depuis Dakar)", () => {
    const pts = templatePoints("Dakar");
    expect(pointsForStop("Dakar", "Dakar", pts)).toEqual([
      "Bountou Pikine / Station Total",
      "Sédiment",
      "Diamniadio",
    ]);
    expect(pointsForStop("Dakar", "Mbour", pts)).toEqual(["Pamecas"]);
    expect(pointsForStop("Dakar", "Mbour", pts)).not.toContain("Keur Balla");
    expect(pointsForStop("Dakar", "Mbour", pts)).not.toContain("Sédiment");
    expect(pointsForStop("Dakar", "Keur Balla", pts)).toEqual(["Keur Balla"]);
    expect(pointsForStop("Ziguinchor", "Kaolack", templatePoints("Ziguinchor"))).toEqual([
      "ENTRE-PAVILLON ABC",
    ]);
  });

  it("cas 32 : destination Ziguinchor au retour, l'arrêt à l'aller", () => {
    expect(destinationOf("Dakar", "Mbour")).toBe("Ziguinchor");
    expect(destinationOf("Ziguinchor", "Mbour")).toBe("Mbour");
  });

  it("cas 32 : ordre de passage Sédiment, Diamniadio, Pamecas, Keur Balla, Kaolack", () => {
    const stops = templateStops("Dakar");
    const pos = (name: string) => stops.find((s) => s.name === name)?.position ?? 0;
    const passagers = [
      { point: "Kaolack", o: boardingOrder(pos("Kaolack"), 1) },
      { point: "Diamniadio", o: boardingOrder(pos("Dakar"), 3) },
      { point: "Keur Balla", o: boardingOrder(pos("Keur Balla"), 1) },
      { point: "Pamecas", o: boardingOrder(pos("Mbour"), 1) },
      { point: "Sédiment", o: boardingOrder(pos("Dakar"), 2) },
    ];
    expect(passagers.sort((a, b) => a.o - b.o).map((p) => p.point)).toEqual([
      "Sédiment",
      "Diamniadio",
      "Pamecas",
      "Keur Balla",
      "Kaolack",
    ]);
  });
});
