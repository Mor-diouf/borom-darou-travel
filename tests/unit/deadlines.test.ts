// Heures limites (ARCHITECTURE V1.5).
import { describe, expect, it } from "vitest";

import {
  bookingExpiresAt,
  gatheringAt,
  holdHours,
  holdLabel,
  timeLeft,
} from "@/lib/domain/deadlines";

const depart = new Date("2027-01-10T18:00:00Z");

describe("heure limite de validation", () => {
  it("4 h après la réservation", () => {
    const cree = new Date("2027-01-08T10:00:00Z");
    expect(bookingExpiresAt(cree, depart, 4).toISOString()).toBe("2027-01-08T14:00:00.000Z");
  });

  it("jamais après le départ", () => {
    const cree = new Date("2027-01-10T16:00:00Z");
    expect(bookingExpiresAt(cree, depart, 4)).toEqual(depart);
  });
});

it("durée de garde : 30 minutes avec Wave, sinon le délai réglé", () => {
  const manuel = { wave_auto: false, booking_expiry_hours: 4 };
  expect([holdHours(manuel), holdLabel(manuel)]).toEqual([4, "4 heures"]);
  expect(holdLabel({ ...manuel, booking_expiry_hours: 1 })).toBe("1 heure");
  const auto = { ...manuel, wave_auto: true };
  expect([holdHours(auto), holdLabel(auto)]).toEqual([0.5, "30 minutes"]);
});

describe("temps restant", () => {
  const now = new Date("2027-01-10T12:00:00Z");
  const dans = (secondes: number) => timeLeft(new Date(now.getTime() + secondes * 1000), now);

  it("en heures et minutes, arrondi à la minute supérieure", () => {
    expect(dans(4 * 3600)).toBe("4 h 00");
    expect(dans(3 * 3600 + 5 * 60)).toBe("3 h 05");
    expect(dans(12 * 60 - 20)).toBe("12 min");
    expect(dans(1)).toBe("1 min");
  });

  it("null une fois l'heure passée", () => {
    expect(dans(0)).toBeNull();
    expect(dans(-10)).toBeNull();
  });
});

it("rassemblement 2 h avant le départ, même au passage de minuit", () => {
  expect(gatheringAt(new Date("2036-01-01T01:00:00Z")).toISOString()).toBe(
    "2035-12-31T23:00:00.000Z",
  );
});
