// Cas 9 de ARCHITECTURE §14.3 : lecture des anciennes fiches, comme l'ancien site.
import { describe, expect, it } from "vitest";

import { legacyRoute, legacyUpgrade, type LegacyTrip } from "./upgrade";

describe("legacyUpgrade (copie de model.upgrade)", () => {
  it("format 1 : le tarif de l'ancien arrêt est conservé", () => {
    const a = legacyRoute(
      { origin: "Ziguinchor", stops: [{ name: "Mbour", fare: 8500 }], people: [] },
      "Ziguinchor",
    );
    const t: LegacyTrip = { ...a, stops: [{ id: "1", name: "Mbour", fare: 8500 }], people: [{ stop: "1", paid: 8500 }] };
    const up = legacyUpgrade(t);
    expect(up.people[0]?.price).toBe(8500);
    expect(up.people[0]?.history).toEqual([{ amount: 8500, method: "Wave", ref: undefined, date: "", legacy: true }]);
    expect(up.format).toBe(2);
  });

  it("format 2 : 8585 → 8500, 8080 → 8000 dans toutes les grilles ; prix figé AVANT conversion", () => {
    const up = legacyUpgrade({
      format: 2,
      routeV2: true,
      origin: "Ziguinchor",
      stops: [
        { id: "A", fare: 8585 },
        { id: "B", fare: 8080 },
        { id: "C", fare: 9000 },
      ],
      grids: { Dakar: [{ fare: 8585 }] },
      people: [{ stop: "B", paid: 1500 }],
    });
    expect(up.stops.map((s) => s.fare)).toEqual([8500, 8000, 9000]);
    expect(up.grids?.Dakar?.[0]?.fare).toBe(8500);
    expect(up.people[0]?.price).toBe(8080);
  });

  it("format 2 : acompte minimum par défaut et siège retiré si rien n'est payé", () => {
    const up = legacyUpgrade({
      format: 2,
      routeV2: true,
      origin: "Dakar",
      stops: [{ id: "Dakar", fare: 8500 }],
      people: [{ stop: "Dakar", paid: 0, price: 8500, seat: 4 }],
    });
    expect(up.people[0]?.minimum).toBe(1500);
    expect(up.people[0]?.seat).toBeNull();
  });

  it("route : grilles par sens conservées quand on change de sens", () => {
    const a = legacyRoute({ origin: "Ziguinchor", stops: [], people: [] }, "Ziguinchor");
    const b = legacyRoute(a, "Dakar");
    expect([a.board, a.place, b.board, b.place]).toEqual([
      "17:30",
      "ENTRE-PAVILLON ABC",
      "15:30",
      "Bountou Pikine / Station Total",
    ]);
    expect(legacyRoute(b, "Ziguinchor").stops[6]?.fare).toBe(8000);
  });
});
