// Cas 23, 29 et 31 (échéances) de ARCHITECTURE §14.3.
import { describe, expect, it } from "vitest";

import {
  countdown,
  COUNTDOWN_COLORS,
  defaultDeadlines,
  gatheringAt,
  noticeAt,
  payUntil,
  registrationOpen,
} from "@/lib/domain/deadlines";

describe("compte à rebours", () => {
  it("cas 23 : affichage et couleurs aux seuils", () => {
    const now = new Date("2027-01-10T12:00:00Z");
    const cas: [number, string, string][] = [
      [300, "05:00", "#00734b"],
      [121, "02:01", "#00734b"],
      [120, "02:00", "#b25204"],
      [61, "01:01", "#b25204"],
      [60, "01:00", "#b6232c"],
      [1, "00:01", "#b6232c"],
      [0, "00:00", "#121212"],
    ];
    for (const [n, time, color] of cas) {
      const c = countdown(new Date(now.getTime() + n * 1000), now);
      expect({ time: c.time, color: COUNTDOWN_COLORS[c.tone] }).toEqual({ time, color });
    }
  });

  it("ne dépasse jamais la durée du délai et ne devient jamais négatif", () => {
    const now = new Date("2027-01-10T12:00:00Z");
    expect(countdown(new Date(now.getTime() + 3_600_000), now).time).toBe("05:00");
    expect(countdown(new Date(now.getTime() - 10_000), now).time).toBe("00:00");
    expect(countdown(new Date(now.getTime() + 999), now).time).toBe("00:01");
  });

  it("cas 14 et 29 : délai de paiement de 5 minutes", () => {
    const created = new Date("2027-01-10T12:00:00Z");
    expect(payUntil(created, 5).getTime() - created.getTime()).toBe(300_000);
  });
});

describe("échéances d'un voyage", () => {
  it("cas 31 : passage de minuit, départ 01:00 → préavis 12 h et échéances 1 h exactes", () => {
    const depart = new Date("2036-01-01T01:00:00Z");
    expect(noticeAt(depart).toISOString()).toBe("2035-12-31T13:00:00.000Z");
    expect(defaultDeadlines(depart)).toEqual({
      depositDeadline: new Date("2036-01-01T00:00:00Z"),
      balanceDeadline: new Date("2036-01-01T00:00:00Z"),
    });
    expect(gatheringAt(depart).toISOString()).toBe("2035-12-31T23:00:00.000Z");
  });

  it("inscriptions ouvertes seulement avant la clôture, le départ, publiées et hors corbeille", () => {
    const now = new Date("2027-01-10T12:00:00Z");
    const t = {
      registrationClosesAt: new Date("2027-01-10T16:00:00Z"),
      departureAt: new Date("2027-01-10T18:00:00Z"),
      isPublished: true,
      deletedAt: null,
    };
    expect(registrationOpen(t, now)).toBe(true);
    expect(registrationOpen({ ...t, isPublished: false }, now)).toBe(false);
    expect(registrationOpen({ ...t, deletedAt: now }, now)).toBe(false);
    expect(registrationOpen(t, new Date("2027-01-10T16:00:00Z"))).toBe(false);
  });
});
