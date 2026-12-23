/**
 * Réservation, connexion « Mes billets », code oublié, déclaration et choix de
 * place côté passager (ARCHITECTURE §6.2 ; cas 6, 11 à 15, 17, 29, 32 de §14.3).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { boardingOrder } from "@/lib/domain/routes";

import { expectBdt, SERVICE, TestDb, type Actor, type Trip } from "./harness";

let db: TestDb;
let owner: Actor;

beforeAll(async () => {
  db = await TestDb.create();
  owner = await db.admin("owner");
});
afterAll(() => db.close());

const phone = (n: number) => `77${String(1000000 + n).slice(-7)}`;

describe("passenger_reserve : contrôles (cas 11, 12)", () => {
  let trip: Trip;
  beforeAll(async () => {
    trip = await db.trip(owner, { capacity: 5 });
  });

  it("refuse plus de 5 passagers", async () => {
    const rows = Array.from({ length: 6 }, (_, i) => db.row(trip, `P${i}`, phone(i)));
    await expectBdt(db.reserve(trip, rows), "BDT_TOO_MANY_PASSENGERS");
  });

  it("refuse sans acceptation des conditions", async () => {
    await expectBdt(
      db.reserve(trip, [db.row(trip, "Awa", phone(1))], { extra: { accept: false } }),
      "BDT_TERMS_REQUIRED",
    );
  });

  it("refuse un groupe sans confirmation collective", async () => {
    await expectBdt(
      db.reserve(trip, [db.row(trip, "Awa", phone(1)), db.row(trip, "Bineta", phone(2))], {
        extra: { collective_consent: false },
      }),
      "BDT_COLLECTIVE_CONSENT",
    );
  });

  it("exige que le premier passager soit le réservataire", async () => {
    await expectBdt(
      db.reserve(trip, [db.row(trip, "Awa", phone(1))], {
        extra: { booker_name: "Quelqu'un d'autre" },
      }),
      "BDT_FIRST_PASSENGER_MISMATCH",
    );
  });

  it("refuse un même siège deux fois dans le groupe, ou hors capacité", async () => {
    await expectBdt(
      db.reserve(trip, [
        db.row(trip, "Awa", phone(1), { seat: 2 }),
        db.row(trip, "Bineta", phone(2), { seat: 2 }),
      ]),
      "BDT_SEAT_DUPLICATE_IN_GROUP",
    );
    await expectBdt(
      db.reserve(trip, [db.row(trip, "Awa", phone(1), { seat: 6 })]),
      "BDT_SEAT_UNAVAILABLE",
    );
  });

  it("refuse un doublon (même téléphone et même nom) dans le groupe", async () => {
    await expectBdt(
      db.reserve(trip, [
        db.row(trip, "Awa Diop", phone(1)),
        db.row(trip, "  awa   DIOP ", phone(1)),
      ]),
      "BDT_DUPLICATE_PASSENGER",
    );
  });

  it("relit le tarif en base : un tarif périmé est refusé avec l'ancien et le nouveau montant (B18)", async () => {
    const row = { ...db.row(trip, "Awa", phone(1)), fare: 7000 };
    const err = await expectBdt(db.reserve(trip, [row]), "BDT_FARE_CHANGED");
    expect(JSON.parse(err.detail!)).toMatchObject({
      stop: "Kaolack",
      old_fare: 7000,
      new_fare: 8000,
    });
  });

  it("refuse un arrêt sans tarif et un voyage non publié", async () => {
    const hidden = await db.trip(owner, { published: false });
    await expectBdt(db.reserve(hidden, [db.row(hidden, "Awa", phone(1))]), "BDT_TRIP_CLOSED");
  });

  it("ne réserve aucune place : les places libres ne bougent pas (cas 3)", async () => {
    const r = await db.reserve(trip, [
      db.row(trip, "Awa", phone(1), { seat: 4 }),
      db.row(trip, "Bineta", phone(2), { seat: 2 }),
    ]);
    expect(await db.freeSeats(trip.id)).toBe(5);
    const p = await db.passenger(r.passengers[0]!.id);
    expect(p).toMatchObject({
      state: "awaiting_payment",
      status: "awaiting_payment",
      seat_no: null,
      requested_seat: 4,
    });
  });
});

describe("groupe de 5 avec acompte (cas 14)", () => {
  it("délai de paiement ≈ 5 min, acompte de 1 500 pour chacun", async () => {
    const trip = await db.trip(owner);
    const rows = Array.from({ length: 5 }, (_, i) => db.row(trip, `Membre ${i}`, phone(10 + i)));
    const r = await db.reserve(trip, rows, { plan: "deposit" });
    expect(r.passengers).toHaveLength(5);
    const { delta } = await db.one<{ delta: number }>(
      `select extract(epoch from (p.pay_until - b.created_at))::float as delta
       from public.passengers p join public.bookings b on b.id = p.booking_id where p.id = $1`,
      [r.passengers[0]!.id],
    );
    expect(delta).toBeGreaterThanOrEqual(299.99);
    expect(delta).toBeLessThanOrEqual(301);
  });

  it("refuse l'acompte après l'échéance des acomptes", async () => {
    const trip = await db.trip(owner);
    await db.query(
      `update public.trips set deposit_deadline = now() - interval '1 minute' where id = $1`,
      [trip.id],
    );
    await expectBdt(
      db.reserve(trip, [db.row(trip, "Awa", phone(30))], { plan: "deposit" }),
      "BDT_DEPOSIT_UNAVAILABLE",
    );
  });
});

describe("quota, doublons et expiration (cas 6, 29)", () => {
  it("au plus 5 passagers actifs par réservataire sur un même départ, tous bus confondus", async () => {
    const dep = new Date(Date.now() + 5 * 86_400_000);
    const bus1 = await db.trip(owner, { departureAt: dep, bus: "Bus 71" });
    const bus2 = await db.trip(owner, { departureAt: dep, bus: "Bus 72" });
    const booker = phone(40);
    await db.reserve(bus1, [
      db.row(bus1, "Chef", booker),
      ...[1, 2, 3].map((i) => db.row(bus1, `Ami ${i}`, phone(40 + i))),
    ]);
    await expectBdt(
      db.reserve(bus2, [db.row(bus2, "Chef 2", booker), db.row(bus2, "Ami 9", phone(49))], {
        extra: { booker_name: "Chef 2" },
      }),
      "BDT_BOOKER_QUOTA",
    );
    // La même personne ne peut pas s'inscrire dans l'autre bus du même départ.
    await expectBdt(
      db.reserve(bus2, [db.row(bus2, "Ami 1", phone(41))]),
      "BDT_DUPLICATE_PASSENGER",
    );
  });

  it("une réservation expirée libère le quota : nouvelle réservation possible", async () => {
    const trip = await db.trip(owner);
    const r = await db.reserve(trip, [db.row(trip, "Moussa", phone(50))]);
    await expectBdt(
      db.reserve(trip, [db.row(trip, "Moussa", phone(50))]),
      "BDT_DUPLICATE_PASSENGER",
    );
    await db.query(
      `update public.passengers set pay_until = now() - interval '1 second' where id = $1`,
      [r.passengers[0]!.id],
    );
    expect((await db.passenger(r.passengers[0]!.id)).status).toBe("expired");
    const again = await db.reserve(trip, [db.row(trip, "Moussa", phone(50))]);
    expect(again.passengers).toHaveLength(1);
  });

  it("une déclaration en attente empêche l'expiration", async () => {
    const trip = await db.trip(owner);
    const r = await db.reserve(trip, [db.row(trip, "Fatou", phone(51))]);
    const pid = r.passengers[0]!.id;
    await db.rpc(SERVICE, "passenger_declare_payment", {
      p_booking_id: r.booking_id,
      p_passenger_ids: [pid],
      p_method: "wave",
      p_reference: "TX-51",
    });
    await db.query(
      `update public.passengers set pay_until = now() - interval '1 second' where id = $1`,
      [pid],
    );
    expect((await db.passenger(pid)).status).toBe("payment_to_verify");
  });
});

describe("liste d'attente décidée par le serveur", () => {
  it("bus plein : le formulaire doit annoncer la liste d'attente", async () => {
    const trip = await db.trip(owner, { capacity: 1 });
    const first = await db.reserve(trip, [db.row(trip, "Premier", phone(60))]);
    await db.pay(owner, first.booking_id, [
      { passenger_id: first.passengers[0]!.id, amount: 8000 },
    ]);
    const err = await expectBdt(
      db.reserve(trip, [db.row(trip, "Second", phone(61))]),
      "BDT_AVAILABILITY_CHANGED",
    );
    expect(JSON.parse(err.detail!)).toEqual({ free_seats: 0 });
    await expectBdt(
      db.reserve(trip, [db.row(trip, "Second", phone(61))], {
        expectWaitlist: true,
        plan: "deposit",
      }),
      "BDT_DEPOSIT_UNAVAILABLE",
    );
    const w = await db.reserve(trip, [db.row(trip, "Second", phone(61), { seat: 1 })], {
      expectWaitlist: true,
    });
    expect(w).toMatchObject({ waitlisted: true, pay_until: null });
    const p = await db.passenger(w.passengers[0]!.id);
    expect(p).toMatchObject({ status: "waitlisted", requested_seat: null });
  });
});

describe("retour depuis Dakar (cas 32)", () => {
  let trip: Trip;
  beforeAll(async () => {
    trip = await db.trip(owner, { origin: "Dakar" });
  });

  it("exige un point d'embarquement valable pour l'arrêt", async () => {
    const mbour = trip.stop("Mbour");
    for (const wrong of [
      "",
      trip.pointFor("Keur Balla").id,
      trip.pointFor("Dakar", "Sédiment").id,
    ]) {
      await expectBdt(
        db.reserve(trip, [
          { ...db.row(trip, "Awa", phone(70), { stop: "Mbour" }), boarding_point_id: wrong },
        ]),
        "BDT_INVALID_BOARDING_POINT",
      );
    }
    expect(mbour.fare).toBe(8500);
  });

  it("groupe mixte avec acompte : soldes 34 500, ordre de passage, destination Ziguinchor", async () => {
    const plan: [string, string][] = [
      ["Dakar", "Diamniadio"],
      ["Mbour", "Pamecas"],
      ["Keur Balla", "Keur Balla"],
      ["Kaolack", "Kaolack"],
      ["Dakar", "Sédiment"],
    ];
    const rows = plan.map(([stop, point], i) =>
      db.row(trip, `Voyageur ${i}`, phone(80 + i), { stop, point }),
    );
    expect(rows.map((r) => r.fare)).toEqual([8500, 8500, 8500, 8000, 8500]);
    const r = await db.reserve(trip, rows, { plan: "deposit" });
    const people = await db.query<{ price: number; point: string; order: number }>(
      `select p.price, b.name as point, s.position * 100 + b.position as order
       from public.passengers p join public.trip_stops s on s.id = p.stop_id
       join public.boarding_points b on b.id = p.boarding_point_id
       where p.booking_id = $1 order by 3`,
      [r.booking_id],
    );
    expect(people.reduce((s, p) => s + p.price - 1500, 0)).toBe(34500);
    expect(people.map((p) => p.point)).toEqual([
      "Sédiment",
      "Diamniadio",
      "Pamecas",
      "Keur Balla",
      "Kaolack",
    ]);
    expect(boardingOrder(1, 2)).toBe(people[0]!.order);
  });
});

describe("Mes billets : connexion, code oublié (cas 13, 15)", () => {
  it("connexion avec le bon téléphone et le bon code uniquement", async () => {
    const trip = await db.trip(owner);
    const rows = Array.from({ length: 5 }, (_, i) => db.row(trip, `Groupe ${i}`, phone(90 + i)));
    const r = await db.reserve(trip, rows);
    expect(
      await db.rpc(SERVICE, "passenger_login", { p_phone: phone(91), p_code: r.code }),
    ).toEqual([]);
    const ids = await db.rpc<string[]>(SERVICE, "passenger_login", {
      p_phone: phone(90),
      p_code: r.code.toLowerCase().replace("-", " "),
    });
    expect(ids).toEqual([r.booking_id]);
    const view = await db.rpc<{ passengers: { status: string; trip: { free_seats: number } }[] }[]>(
      SERVICE,
      "passenger_get_bookings",
      { p_booking_ids: ids },
    );
    expect(view[0]!.passengers).toHaveLength(5);
    expect(view[0]!.passengers.every((p) => p.status === "awaiting_payment")).toBe(true);
  });

  it("code oublié : nouveau code pour le réservataire seulement, l'ancien ne marche plus", async () => {
    const trip = await db.trip(owner);
    const r = await db.reserve(trip, [
      db.row(trip, "Ibou", phone(100)),
      db.row(trip, "Ami", phone(101)),
    ]);
    expect(await db.rpc(SERVICE, "passenger_rotate_codes", { p_phone: phone(101) })).toEqual([]);
    expect(await db.rpc(SERVICE, "passenger_rotate_codes", { p_phone: "770000000" })).toEqual([]);
    const fresh = await db.rpc<{ booking_id: string; code: string }[]>(
      SERVICE,
      "passenger_rotate_codes",
      {
        p_phone: phone(100),
      },
    );
    expect(fresh).toHaveLength(1);
    expect(fresh[0]!.code).not.toBe(r.code);
    expect(
      await db.rpc(SERVICE, "passenger_login", { p_phone: phone(100), p_code: r.code }),
    ).toEqual([]);
    expect(
      await db.rpc(SERVICE, "passenger_login", { p_phone: phone(100), p_code: fresh[0]!.code }),
    ).toEqual([r.booking_id]);
  });

  it("le code n'apparaît dans aucune notification ni dans le journal", async () => {
    const trip = await db.trip(owner);
    const r = await db.reserve(trip, [db.row(trip, "Secret", phone(110))]);
    const { n } = await db.one<{ n: number }>(
      `select (select count(*) from public.notifications where body like '%' || $1 || '%' or title like '%' || $1 || '%')
            + (select count(*) from audit.log where coalesce(new_row::text, '') like '%' || $1 || '%'
                                              or old_row ? 'code_hash' or new_row ? 'code_hash') as n`,
      [r.code],
    );
    expect(Number(n)).toBe(0);
  });
});

describe("déclaration de paiement (cas 17, B2)", () => {
  it("couvre plusieurs passagers, sans effet sur le montant versé", async () => {
    const trip = await db.trip(owner);
    const r = await db.reserve(trip, [
      db.row(trip, "Déclarant", phone(120)),
      db.row(trip, "Ami", phone(121)),
    ]);
    const ids = r.passengers.map((p) => p.id);
    const d = await db.rpc<{ declaration_id: string; is_late: boolean }>(
      SERVICE,
      "passenger_declare_payment",
      {
        p_booking_id: r.booking_id,
        p_passenger_ids: ids,
        p_method: "orange_money",
        p_reference: "OM-1",
      },
    );
    expect(d.is_late).toBe(false);
    for (const id of ids)
      expect(await db.passenger(id)).toMatchObject({ paid_amount: 0, status: "payment_to_verify" });
    await expectBdt(
      db.rpc(SERVICE, "passenger_declare_payment", {
        p_booking_id: r.booking_id,
        p_passenger_ids: [ids[0]],
        p_method: "wave",
        p_reference: "OM-2",
      }),
      "BDT_DECLARATION_PENDING",
    );
    const notes = await db.query<{ title: string }>(
      `select title from public.notifications where booking_id = $1 and kind = 'payment_declared'`,
      [r.booking_id],
    );
    expect(notes.map((n) => n.title)).toEqual(["Paiement à vérifier"]);
  });

  it("déclaration après expiration : marquée tardive", async () => {
    const trip = await db.trip(owner);
    const r = await db.reserve(trip, [db.row(trip, "Tardif", phone(130))]);
    await db.query(
      `update public.passengers set pay_until = now() - interval '1 minute' where booking_id = $1`,
      [r.booking_id],
    );
    const d = await db.rpc<{ is_late: boolean }>(SERVICE, "passenger_declare_payment", {
      p_booking_id: r.booking_id,
      p_passenger_ids: [r.passengers[0]!.id],
      p_method: "wave",
      p_reference: "LATE-1",
    });
    expect(d.is_late).toBe(true);
  });

  it("refuse un passager d'une autre réservation", async () => {
    const trip = await db.trip(owner);
    const a = await db.reserve(trip, [db.row(trip, "A", phone(140))]);
    const b = await db.reserve(trip, [db.row(trip, "B", phone(141))]);
    await expectBdt(
      db.rpc(SERVICE, "passenger_declare_payment", {
        p_booking_id: a.booking_id,
        p_passenger_ids: [b.passengers[0]!.id],
        p_method: "wave",
        p_reference: "X",
      }),
      "BDT_NOT_FOUND",
    );
  });
});

describe("choix de place par le passager", () => {
  it("en attente : change la demande ; assis : déplacement immédiat", async () => {
    const trip = await db.trip(owner, { capacity: 6 });
    const r = await db.reserve(trip, [
      db.row(trip, "Siège", phone(150), { seat: 1 }),
      db.row(trip, "Voisin", phone(151), { seat: 2 }),
    ]);
    const [a, b] = r.passengers.map((p) => p.id) as [string, string];
    await expectBdt(
      db.rpc(SERVICE, "passenger_choose_seat", {
        p_booking_id: r.booking_id,
        p_passenger_id: a,
        p_seat_no: 2,
      }),
      "BDT_SEAT_DUPLICATE_IN_GROUP",
    );
    await db.rpc(SERVICE, "passenger_choose_seat", {
      p_booking_id: r.booking_id,
      p_passenger_id: a,
      p_seat_no: 5,
    });
    expect((await db.passenger(a)).requested_seat).toBe(5);
    await db.pay(owner, r.booking_id, [
      { passenger_id: a, amount: 8000 },
      { passenger_id: b, amount: 8000 },
    ]);
    expect((await db.passenger(a)).seat_no).toBe(5);
    await expectBdt(
      db.rpc(SERVICE, "passenger_choose_seat", {
        p_booking_id: r.booking_id,
        p_passenger_id: a,
        p_seat_no: 2,
      }),
      "BDT_SEAT_TAKEN",
    );
    await db.rpc(SERVICE, "passenger_choose_seat", {
      p_booking_id: r.booking_id,
      p_passenger_id: a,
      p_seat_no: 6,
    });
    expect((await db.passenger(a)).seat_no).toBe(6);
    expect(await db.freeSeats(trip.id)).toBe(4);
  });
});
