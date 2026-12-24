/**
 * Ce que voit un visiteur : réglages, départs, fiche d'un départ, places
 * disponibles (ARCHITECTURE V1.5 et V1.6).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  DEFAULT_SETTINGS,
  type PublicTrip,
  type PublicTripDetail,
} from "@/lib/domain/public-types";

import { ANON, PAYMENT_URL, TestDb } from "./harness";

let db: TestDb;
beforeAll(async () => {
  db = await TestDb.create();
});
afterAll(() => db.close());

const departs = () => db.rpc<PublicTrip[]>(ANON, "get_public_trips");
const fiche = (ref: string) =>
  db.rpc<PublicTripDetail | null>(ANON, "get_public_trip", { p_trip_ref: ref });

describe("réglages", () => {
  it("mêmes champs et mêmes valeurs par défaut que le site", async () => {
    expect(await db.rpc(ANON, "get_public_settings")).toEqual(DEFAULT_SETTINGS);
  });
});

describe("places disponibles", () => {
  it("les réservations en attente et validées occupent une place, pas les autres", async () => {
    const trip = await db.trip({ capacity: 10 });
    await db.passenger(trip, { state: "pending" });
    await db.passenger(trip, { state: "confirmed" });
    await db.passenger(trip, { state: "refused" });
    await db.passenger(trip, { state: "cancelled" });
    await db.passenger(trip, { state: "pending", expiresInSeconds: -1 });
    expect(await db.freeSeats(trip)).toBe(8);
  });

  it("une réservation expirée libère sa place toute seule, sans aucune écriture", async () => {
    const trip = await db.trip({ capacity: 1 });
    const { passenger } = await db.passenger(trip);
    const places = (moment: string) =>
      db.one<{ n: number }>(
        `select private.free_seats($1, expires_at ${moment}) as n from public.passengers where id = $2`,
        [trip, passenger],
      );
    expect(await places("- interval '1 millisecond'")).toEqual({ n: 0 });
    expect(await places("")).toEqual({ n: 1 });
  });

  it("une réservation validée garde sa place après l'heure limite", async () => {
    const trip = await db.trip({ capacity: 1 });
    await db.passenger(trip, { state: "confirmed", expiresInSeconds: -3600 });
    expect(await db.freeSeats(trip)).toBe(0);
  });

  it("jamais de nombre négatif", async () => {
    const trip = await db.trip({ capacity: 1 });
    await db.passenger(trip, { state: "confirmed" });
    await db.passenger(trip, { state: "confirmed", phone: "772222222" });
    expect(await db.freeSeats(trip)).toBe(0);
  });
});

describe("liste des départs", () => {
  it("un bus complet reste affiché, avec 0 place", async () => {
    const trip = await db.trip({ capacity: 1 });
    await db.passenger(trip);
    expect((await departs()).find((t) => t.id === trip)?.free_seats).toBe(0);
  });

  it("ni brouillon, ni corbeille, ni inscriptions closes, ni départ passé", async () => {
    const caches = [
      await db.trip({ published: false }),
      await db.trip({ inHours: 5, closesHoursBefore: 6 }),
      await db.trip({ inHours: -1 }),
    ];
    const corbeille = await db.trip();
    await db.query(`update public.trips set deleted_at = now() where id = $1`, [corbeille]);
    const visibles = (await departs()).map((t) => t.id);
    for (const id of [...caches, corbeille]) expect(visibles).not.toContain(id);
  });

  it("Bus 1, 2, 3, 10, 12, puis les libellés sans numéro", async () => {
    await db.query(`update public.trips set is_published = false`);
    for (const bus of ["Navette", "Bus 10", "Bus 3", "Bus 12", "Bus 1", "Bus 2"]) {
      await db.trip({ bus });
    }
    expect((await departs()).map((t) => t.bus_label)).toEqual([
      "Bus 1",
      "Bus 2",
      "Bus 3",
      "Bus 10",
      "Bus 12",
      "Navette",
    ]);
  });
});

describe("fiche d'un départ", () => {
  it("depuis Ziguinchor : 16 destinations et un lieu de départ", async () => {
    const t = (await fiche(await db.trip()))!;
    expect(t).toMatchObject({ is_open: true, min_fare: 8000, boarding_time: "17:30" });
    expect(t.stops).toHaveLength(16);
    expect(t.stops[0]).toMatchObject({ position: 1, name: "Poste Keur Ayib", fare: 8000 });
    expect(t.boarding_points).toMatchObject([{ stop_id: null, name: "ENTRE-PAVILLON ABC" }]);
  });

  it("depuis Dakar : chaque point est rattaché à son arrêt", async () => {
    const t = (await fiche(await db.trip({ origin: "Dakar" })))!;
    const points = (arret: string) => {
      const id = t.stops.find((s) => s.name === arret)!.id;
      return t.boarding_points.filter((b) => b.stop_id === id).map((b) => b.name);
    };
    expect(points("Dakar")).toEqual(["Bountou Pikine / Station Total", "Sédiment", "Diamniadio"]);
    expect(points("Mbour")).toEqual(["Pamecas"]);
  });

  it("inscriptions closes : visible, mais fermée", async () => {
    const id = await db.trip({ inHours: 5, closesHoursBefore: 6 });
    expect((await fiche(id))?.is_open).toBe(false);
  });

  it("introuvable, brouillon ou corbeille : null ; ancien identifiant accepté", async () => {
    expect(await fiche("inconnu")).toBeNull();
    expect(await fiche("00000000-0000-4000-8000-000000000000")).toBeNull();
    expect(await fiche(await db.trip({ published: false }))).toBeNull();
    const id = await db.trip();
    await db.query(`update public.trips set legacy_id = 'ancien-42' where id = $1`, [id]);
    expect((await fiche("ancien-42"))?.id).toBe(id);
  });

  it("aucune donnée personnelle, et pas de lien de paiement avant d'avoir réservé", async () => {
    const id = await db.trip();
    const { booking, passenger } = await db.passenger(id, { name: "Aminata Sow" });
    const reponses = JSON.stringify([await fiche(id), await departs()]);
    for (const secret of ["Aminata", "771234567", booking, passenger, PAYMENT_URL, "payment_url"]) {
      expect(reponses).not.toContain(secret);
    }
  });
});
