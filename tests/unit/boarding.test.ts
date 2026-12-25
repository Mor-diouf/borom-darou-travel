/** Contrôle des billets : bus proposé, réponses, contenu du billet. */
import { describe, expect, it } from "vitest";

import type { AdminTrip } from "@/lib/domain/admin-types";
import {
  boardingTrips,
  isTicketCode,
  nearestTrip,
  ticketVerdict,
  type TicketCheck,
} from "@/lib/domain/boarding";
import {
  ticketBalance,
  ticketFacts,
  ticketFileName,
  ticketRoute,
  type TicketData,
} from "@/lib/domain/ticket";

const NOW = new Date("2027-01-02T12:00:00Z");
const bus = (id: string, departure_at: string, o: Partial<AdminTrip> = {}) =>
  ({ id, departure_at, is_published: true, deleted_at: null, ...o }) as AdminTrip;

describe("bus à contrôler", () => {
  const trips = [
    bus("avant-hier", "2026-12-31T16:00:00Z"),
    bus("ce matin", "2027-01-02T08:00:00Z"),
    bus("brouillon", "2027-01-02T13:00:00Z", { is_published: false }),
    bus("corbeille", "2027-01-02T13:00:00Z", { deleted_at: "2027-01-01T00:00:00Z" }),
    bus("cet après-midi", "2027-01-02T15:00:00Z"),
    bus("demain", "2027-01-03T16:00:00Z"),
  ];

  it("les départs passés depuis moins d'un jour restent proposés", () => {
    expect(boardingTrips(trips, NOW).map((t) => t.id)).toEqual([
      "ce matin",
      "cet après-midi",
      "demain",
    ]);
  });

  it("le plus proche d'abord, avant ou après l'heure", () => {
    const choix = boardingTrips(trips, NOW);
    expect(nearestTrip(choix, NOW)?.id).toBe("cet après-midi");
    expect(nearestTrip(choix, new Date("2027-01-02T09:00:00Z"))?.id).toBe("ce matin");
    expect(nearestTrip([], NOW)).toBeUndefined();
  });
});

it("seuls les QR codes de billet sont envoyés à la base", () => {
  expect(isTicketCode("BDT:0b9d")).toBe(true);
  expect(isTicketCode(" bdt:0b9d")).toBe(true);
  expect(isTicketCode("https://exemple.sn")).toBe(false);
});

it("chaque réponse a un titre et une couleur", () => {
  const base = {
    full_name: "Awa Diop",
    boarded_at: "2027-01-02T15:42:00Z",
    bus_label: "Bus 2",
    cities: ["Dakar", "Mbour", "Kolda"],
    departure_at: "2027-01-03T16:00:00Z",
  };
  const verdict = (result: string) => ticketVerdict({ ...base, result } as TicketCheck);
  expect(verdict("valid")).toMatchObject({ tone: "ok", text: null });
  expect(verdict("already_boarded").text).toMatch(/15\sh\s42/);
  expect(verdict("other_bus").text).toMatch(/Bus 2, Dakar → Mbour → Kolda, Dim\. 3 janv\./);
  for (const r of ["not_confirmed", "cancelled", "unknown"]) {
    expect(verdict(r).tone).toBe("refus");
  }
});

describe("contenu du billet", () => {
  const billet: TicketData = {
    id: "p1",
    full_name: "Ndèye Fatou N'Diaye-Sarr",
    phone: "771234567",
    paid_amount: 1500,
    remaining: 7000,
    stop: "Mbour",
    boarding_point: "Pamecas",
    dropoff_point: null,
    trip: {
      direction: "to_campus",
      cities: ["Dakar", "Mbour", "Ziguinchor"],
      departure_at: "2027-01-10T16:00:00Z",
      boarding_time: "14:00:00",
      bus_label: "Bus 1",
    },
  };

  it("à l'aller on part de son arrêt, au retour on y descend", () => {
    expect(ticketRoute(billet)).toEqual({ from: "Mbour", to: "Ziguinchor" });
    const retour: TicketData = {
      ...billet,
      trip: { ...billet.trip, direction: "from_campus", cities: ["Ziguinchor", "Mbour", "Dakar"] },
    };
    expect(ticketRoute(retour)).toEqual({ from: "Ziguinchor", to: "Mbour" });
  });

  it("le point de descente n'apparaît que s'il existe", () => {
    const noms = (t: TicketData) => ticketFacts(t).map((f) => f.label);
    expect(noms(billet)).not.toContain("Point de descente");
    expect(noms({ ...billet, dropoff_point: "Pamecas" })).toContain("Point de descente");
  });

  it("le reste à payer est écrit en toutes lettres", () => {
    expect(ticketBalance(billet)).toMatch(/Reste à payer .* 7\s000\sF/);
    expect(ticketBalance({ ...billet, remaining: 0 })).toMatch(/Rien d'autre/);
  });

  it("nom de fichier sans accent ni espace", () => {
    expect(ticketFileName(billet)).toBe("billet-ndeye-fatou-ndiaye-sarr-2027-01-10.png");
    expect(ticketFileName({ ...billet, full_name: "وا" })).toBe("billet-passager-2027-01-10.png");
  });
});
