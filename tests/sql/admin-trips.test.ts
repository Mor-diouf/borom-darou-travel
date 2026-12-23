/**
 * Gestion des voyages par l'owner : création, échéances, arrêts et tarifs,
 * points d'embarquement, capacité, sièges bloqués, corbeille.
 * Cas 1, 2, 8, 26, 33, 35 de §14.3.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { templateStops } from "@/lib/domain/routes";

import { ANON, expectBdt, TestDb, type Actor } from "./harness";

let db: TestDb;
let owner: Actor;
let agent: Actor;

beforeAll(async () => {
  db = await TestDb.create();
  owner = await db.admin("owner");
  agent = await db.admin("agent");
});
afterAll(() => db.close());

let n = 0;
const phone = () => `76${String(1000000 + ++n).slice(-7)}`;

describe("création d'un voyage (cas 1, 2)", () => {
  it("copie le modèle Ziguinchor : 16 arrêts, ENTRE-PAVILLON ABC, 17:30, échéances à départ − 1 h", async () => {
    const dep = new Date(Date.now() + 4 * 86_400_000);
    dep.setUTCHours(20, 0, 0, 0);
    const trip = await db.trip(owner, { departureAt: dep, capacity: 30 });
    expect(trip.stops.map((s) => [s.name, s.fare])).toEqual(
      templateStops("Ziguinchor").map((s) => [s.name, s.fare]),
    );
    expect(trip.points.map((p) => [p.stop_id, p.name])).toEqual([[null, "ENTRE-PAVILLON ABC"]]);
    const t = await db.one<Record<string, unknown>>(
      `select to_char(boarding_time, 'HH24:MI') as boarding, registration_closes_at, deposit_deadline, balance_deadline,
              deposit_amount, payment_window_minutes, (select count(*)::int from public.trip_seats s where s.trip_id = t.id) as seats
       from public.trips t where id = $1`,
      [trip.id],
    );
    const minus1h = new Date(dep.getTime() - 3_600_000).getTime();
    expect(t.boarding).toBe("17:30");
    expect((t.deposit_deadline as Date).getTime()).toBe(minus1h);
    expect((t.balance_deadline as Date).getTime()).toBe(minus1h);
    expect((t.registration_closes_at as Date).getTime()).toBe(minus1h);
    expect(t).toMatchObject({ deposit_amount: 1500, payment_window_minutes: 5, seats: 30 });
  });

  it("modèle Dakar : arrêts inversés (8 500 en premier), points de Dakar et de Mbour, 15:30", async () => {
    const trip = await db.trip(owner, { origin: "Dakar" });
    expect(trip.stops[0]).toMatchObject({ name: "Dakar", fare: 8500 });
    expect(trip.stops.map((s) => s.fare)).toEqual([...Array(9).fill(8500), ...Array(7).fill(8000)]);
    expect(
      trip.points.filter((p) => p.stop_id === trip.stop("Dakar").id).map((p) => p.name),
    ).toEqual(["Bountou Pikine / Station Total", "Sédiment", "Diamniadio"]);
    expect(
      trip.points.filter((p) => p.stop_id === trip.stop("Mbour").id).map((p) => p.name),
    ).toEqual(["Pamecas"]);
    expect(
      trip.points.filter((p) => p.stop_id === trip.stop("Kaolack").id).map((p) => p.name),
    ).toEqual(["Kaolack"]);
  });

  it("refuse un départ passé et un bus déjà programmé à la même heure", async () => {
    await expectBdt(
      db.trip(owner, { departureAt: new Date(Date.now() - 1000) }),
      "BDT_DEADLINE_IN_PAST",
    );
    const dep = new Date(Date.now() + 6 * 86_400_000);
    await db.trip(owner, { bus: "Bus 9", departureAt: dep });
    await expectBdt(
      db.trip(owner, { bus: " bus 9 ", departureAt: dep }),
      "BDT_BUS_ALREADY_SCHEDULED",
    );
  });

  it("échéances personnalisées, incohérence refusée", async () => {
    const dep = new Date(Date.now() + 7 * 86_400_000);
    const trip = await db.trip(owner, {
      departureAt: dep,
      extra: { deposit_deadline: new Date(dep.getTime() - 86_400_000).toISOString() },
    });
    await expectBdt(
      db.rpc(owner, "admin_update_trip", {
        p_trip_id: trip.id,
        p_version: trip.version,
        p_payload: { deposit_deadline: new Date(dep.getTime() + 60_000).toISOString() },
      }),
      "BDT_INVALID_INPUT",
    );
  });
});

describe("modification et verrou optimiste", () => {
  it("refuse une version périmée", async () => {
    const trip = await db.trip(owner);
    const r = await db.rpc<{ version: number }>(owner, "admin_update_trip", {
      p_trip_id: trip.id,
      p_version: 0,
      p_payload: { bus_label: "Bus 44" },
    });
    expect(r.version).toBe(1);
    await expectBdt(
      db.rpc(owner, "admin_update_trip", {
        p_trip_id: trip.id,
        p_version: 0,
        p_payload: { bus_label: "Bus 45" },
      }),
      "BDT_VERSION_CONFLICT",
    );
  });

  it("le sens ne change plus dès qu'un passager est inscrit", async () => {
    const trip = await db.trip(owner);
    const r = await db.rpc<{ version: number }>(owner, "admin_update_trip", {
      p_trip_id: trip.id,
      p_version: 0,
      p_payload: { origin: "Dakar" },
    });
    const dakar = await db.loadTrip(trip.id);
    expect(dakar.stops[0]!.name).toBe("Dakar");
    await db.reserve(dakar, [db.row(dakar, "Inscrit", phone())]);
    await expectBdt(
      db.rpc(owner, "admin_update_trip", {
        p_trip_id: trip.id,
        p_version: r.version,
        p_payload: { origin: "Ziguinchor" },
      }),
      "BDT_ORIGIN_LOCKED",
    );
  });
});

describe("capacité (cas 26) et sièges bloqués (cas 33)", () => {
  it("réduction acceptée si les passagers assis tiennent, refusée sinon", async () => {
    const trip = await db.trip(owner, { capacity: 6 });
    const r = await db.reserve(
      trip,
      [1, 2, 3].map((i) => db.row(trip, `C${i}`, phone(), { seat: i + 3 })),
    );
    await db.pay(
      agent,
      r.booking_id,
      r.passengers.map((p) => ({ passenger_id: p.id, amount: 8000 })),
    );
    const v = await db.rpc<{ version: number }>(owner, "admin_update_trip", {
      p_trip_id: trip.id,
      p_version: 0,
      p_payload: { capacity: 4 },
    });
    const seats = await db.query<{ seat_no: number }>(
      `select seat_no from public.trip_seats where trip_id = $1 and passenger_id is not null order by 1`,
      [trip.id],
    );
    expect(seats.map((s) => s.seat_no)).toEqual([1, 2, 4]);
    expect(await db.freeSeats(trip.id)).toBe(1);
    await expectBdt(
      db.rpc(owner, "admin_update_trip", {
        p_trip_id: trip.id,
        p_version: v.version,
        p_payload: { capacity: 2 },
      }),
      "BDT_CAPACITY_TOO_SMALL",
    );
    await db.rpc(owner, "admin_update_trip", {
      p_trip_id: trip.id,
      p_version: v.version,
      p_payload: { capacity: 8 },
    });
    expect(await db.freeSeats(trip.id)).toBe(5);
  });

  it("2 sièges bloqués sur 5 → 3 libres ; un siège occupé ne se bloque pas", async () => {
    const trip = await db.trip(owner, { capacity: 5 });
    await db.rpc(owner, "admin_set_seat_blocked", {
      p_trip_id: trip.id,
      p_seat_no: 1,
      p_reason: "Chauffeur",
    });
    await db.rpc(owner, "admin_set_seat_blocked", {
      p_trip_id: trip.id,
      p_seat_no: 2,
      p_reason: "Bagages",
    });
    expect(await db.freeSeats(trip.id)).toBe(3);
    const pub = await db.rpc<{ free_seats: number; seats: { seat_no: number; state: string }[] }>(
      ANON,
      "get_public_trip",
      {
        p_trip_ref: trip.id,
      },
    );
    expect(pub.free_seats).toBe(3);
    expect(pub.seats.filter((s) => s.state === "blocked").map((s) => s.seat_no)).toEqual([1, 2]);
    // Un siège demandé mais bloqué entre-temps : place libre suivante.
    const r = await db.reserve(trip, [db.row(trip, "Bloqué", phone(), { seat: 3 })]);
    await db.rpc(owner, "admin_set_seat_blocked", {
      p_trip_id: trip.id,
      p_seat_no: 3,
      p_reason: "Cassé",
    });
    const res = await db.pay(agent, r.booking_id, [
      { passenger_id: r.passengers[0]!.id, amount: 8000 },
    ]);
    expect(res.results![0]!.seat_no).toBe(4);
    await expectBdt(
      db.rpc(owner, "admin_set_seat_blocked", { p_trip_id: trip.id, p_seat_no: 4, p_reason: "X" }),
      "BDT_SEAT_UNAVAILABLE",
    );
    await db.rpc(owner, "admin_set_seat_blocked", {
      p_trip_id: trip.id,
      p_seat_no: 1,
      p_reason: null,
    });
    expect(await db.freeSeats(trip.id)).toBe(2);
    await expectBdt(
      db.rpc(agent, "admin_set_seat_blocked", { p_trip_id: trip.id, p_seat_no: 5, p_reason: "X" }),
      "BDT_OWNER_ONLY",
    );
  });
});

describe("arrêts et tarifs (cas 8)", () => {
  it("un changement de tarif n'affecte pas les inscrits ; arrêt utilisé non supprimable ni renommable", async () => {
    const trip = await db.trip(owner);
    const r = await db.reserve(trip, [db.row(trip, "Tarif", phone())]);
    const stops = trip.stops.map((s) => ({
      id: s.id,
      name: s.name,
      fare: s.name === "Kaolack" ? 9000 : s.fare,
    }));
    const v1 = await db.rpc<{ version: number }>(owner, "admin_save_stops", {
      p_trip_id: trip.id,
      p_version: 0,
      p_stops: stops as unknown as object,
    });
    expect((await db.passenger(r.passengers[0]!.id)).price).toBe(8000);
    expect((await db.loadTrip(trip.id)).stop("Kaolack").fare).toBe(9000);

    const withoutKaolack = stops.filter((s) => s.name !== "Kaolack");
    const err = await expectBdt(
      db.rpc(owner, "admin_save_stops", {
        p_trip_id: trip.id,
        p_version: v1.version,
        p_stops: withoutKaolack as unknown as object,
      }),
      "BDT_STOP_IN_USE",
    );
    expect(JSON.parse(err.detail!)).toEqual({ stop: "Kaolack" });
    const renamed = stops.map((s) => (s.name === "Kaolack" ? { ...s, name: "Kaolack Ville" } : s));
    await expectBdt(
      db.rpc(owner, "admin_save_stops", {
        p_trip_id: trip.id,
        p_version: v1.version,
        p_stops: renamed as unknown as object,
      }),
      "BDT_STOP_IN_USE",
    );
  });

  it("ajout, suppression et nouvel ordre ; tarif 0 = non réservable", async () => {
    const trip = await db.trip(owner, { origin: "Dakar" });
    const stops = [
      { name: "Rufisque", fare: 9000 },
      ...trip.stops
        .filter((s) => s.name !== "Louly")
        .map((s) => ({ id: s.id, name: s.name, fare: s.name === "Fatick" ? 0 : s.fare })),
    ];
    await db.rpc(owner, "admin_save_stops", {
      p_trip_id: trip.id,
      p_version: 0,
      p_stops: stops as unknown as object,
    });
    const t = await db.loadTrip(trip.id);
    expect(t.stops).toHaveLength(16);
    expect(t.stops[0]).toMatchObject({ name: "Rufisque", position: 1 });
    expect(t.stops.some((s) => s.name === "Louly")).toBe(false);
    expect(t.pointFor("Rufisque").name).toBe("Rufisque");
    await expectBdt(
      db.reserve(t, [db.row(t, "Fatick", phone(), { stop: "Fatick" })]),
      "BDT_STOP_UNAVAILABLE",
    );
  });
});

describe("points d'embarquement (B5)", () => {
  it("ajout, désactivation ; un point utilisé ne se supprime pas", async () => {
    const trip = await db.trip(owner);
    const abc = trip.points[0]!;
    await db.rpc(owner, "admin_save_boarding_points", {
      p_trip_id: trip.id,
      p_version: 0,
      p_points: [
        { id: abc.id, stop_id: null, name: abc.name },
        { stop_id: null, name: "Rond-point Jean-Paul II" },
      ] as unknown as object,
    });
    let t = await db.loadTrip(trip.id);
    expect(t.points.map((p) => p.name)).toEqual(["ENTRE-PAVILLON ABC", "Rond-point Jean-Paul II"]);
    const r = await db.reserve(t, [
      db.row(t, "Point", phone(), { point: "Rond-point Jean-Paul II" }),
    ]);
    expect(r.passengers).toHaveLength(1);
    const used = t.points[1]!;
    await expectBdt(
      db.rpc(owner, "admin_save_boarding_points", {
        p_trip_id: trip.id,
        p_version: 1,
        p_points: [{ id: abc.id, stop_id: null, name: abc.name }] as unknown as object,
      }),
      "BDT_POINT_IN_USE",
    );
    await db.rpc(owner, "admin_save_boarding_points", {
      p_trip_id: trip.id,
      p_version: 1,
      p_points: [
        { id: abc.id, stop_id: null, name: abc.name },
        { id: used.id, stop_id: null, name: used.name, is_active: false },
      ] as unknown as object,
    });
    t = await db.loadTrip(trip.id);
    await expectBdt(
      db.reserve(t, [db.row(t, "Autre", phone(), { point: "Rond-point Jean-Paul II" })]),
      "BDT_INVALID_BOARDING_POINT",
    );
  });
});

describe("corbeille (cas 35)", () => {
  it("suppression, double suppression, invisibilité publique, restauration en privé", async () => {
    const trip = await db.trip(owner, { bus: "Bus 35" });
    const r = await db.reserve(trip, [db.row(trip, "Corbeille", phone())]);
    await expectBdt(
      db.rpc(agent, "admin_delete_trip", { p_trip_id: trip.id, p_version: 0 }),
      "BDT_OWNER_ONLY",
    );
    await db.rpc(owner, "admin_delete_trip", { p_trip_id: trip.id, p_version: 0 });
    await expectBdt(
      db.rpc(owner, "admin_delete_trip", { p_trip_id: trip.id, p_version: 1 }),
      "BDT_VERSION_CONFLICT",
    );
    expect(await db.rpc(ANON, "get_public_trip", { p_trip_ref: trip.id })).toBeNull();
    const list = await db.rpc<{ id: string }[]>(ANON, "get_public_trips");
    expect(list.some((t) => t.id === trip.id)).toBe(false);
    await expectBdt(db.reserve(trip, [db.row(trip, "Après", phone())]), "BDT_TRIP_DELETED");

    await db.rpc(owner, "admin_restore_trip", { p_trip_id: trip.id });
    const t = await db.one<{ is_published: boolean; deleted_at: Date | null }>(
      `select is_published, deleted_at from public.trips where id = $1`,
      [trip.id],
    );
    expect(t).toEqual({ is_published: false, deleted_at: null });
    expect((await db.passenger(r.passengers[0]!.id)).full_name).toBe("Corbeille");
  });

  it("un voyage passé peut être mis à la corbeille", async () => {
    const trip = await db.trip(owner);
    await db.query(
      `update public.trips set departure_at = now() - interval '1 day', registration_closes_at = now() - interval '2 days',
              deposit_deadline = now() - interval '2 days', balance_deadline = now() - interval '2 days' where id = $1`,
      [trip.id],
    );
    await db.rpc(owner, "admin_delete_trip", { p_trip_id: trip.id, p_version: 0 });
  });
});

describe("lecture publique : tri des bus (cas 34)", () => {
  it("Bus 1, 2, 3, 10, 12 pour un même départ", async () => {
    const dep = new Date(Date.now() + 9 * 86_400_000);
    for (const b of ["Bus 12", "Bus 2", "Bus 10", "Bus 1", "Bus 3"])
      await db.trip(owner, { bus: b, departureAt: dep });
    const list = await db.rpc<{ bus_label: string; departure_at: string }[]>(
      ANON,
      "get_public_trips",
    );
    const same = list
      .filter((t) => new Date(t.departure_at).getTime() === dep.getTime())
      .map((t) => t.bus_label);
    expect(same).toEqual(["Bus 1", "Bus 2", "Bus 3", "Bus 10", "Bus 12"]);
  });
});
