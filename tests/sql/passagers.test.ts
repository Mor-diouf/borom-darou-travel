/** Transfert, correction d'une fiche, scan et embarquement. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { TicketCheck } from "@/lib/domain/admin-types";

import { groupe } from "../payload";
import { expectRefused, TestDb, type Actor } from "./harness";

let db: TestDb;
let owner: Actor;
let agent: Actor;
beforeAll(async () => {
  db = await TestDb.create();
  owner = await db.account("owner");
  agent = await db.account("agent");
});
afterAll(() => db.close());

let n = 0;
const tel = () => String(750000000 + ++n);

const valider = (booking: string) => db.rpc(agent, "admin_validate", { p_booking_id: booking });
const deplacer = (id: string, vers: string) =>
  db.rpc(agent, "admin_move_passenger", { p_passenger_id: id, p_to_trip_id: vers });
const corriger = (id: string, p_payload: object) =>
  db.rpc(agent, "admin_update_passenger", { p_passenger_id: id, p_payload });
const embarquer = (id: string) => db.rpc(agent, "admin_board_passenger", { p_passenger_id: id });
const fiche = (id: string) =>
  db.one<Record<string, unknown>>(`select * from public.admin_passengers where id = $1`, [id]);

describe("transférer", () => {
  it("le paiement suit, le tarif est celui du nouveau bus, les places changent des deux côtés", async () => {
    const [a, b] = [await db.trip({ capacity: 2 }), await db.trip({ capacity: 2 })];
    await db.query(`update public.trip_stops set fare = 9000 where trip_id = $1`, [b]);
    const r = await db.reserveOk(a, groupe(1, tel()));
    await valider(r.booking_id);
    expect(await deplacer(r.ids[0]!, b)).toEqual({
      trip_id: b,
      old_price: 8000,
      new_price: 9000,
      remaining: 1000,
    });
    expect([await db.freeSeats(a), await db.freeSeats(b)]).toEqual([2, 1]);
    expect(await fiche(r.ids[0]!)).toMatchObject({
      trip_id: b,
      stop: "Kaolack",
      status: "confirmed",
      paid_amount: 8000,
      remaining: 1000,
    });
    expect(
      await db.query(
        `select from_trip_id, to_trip_id, old_price, new_price, moved_by from public.passenger_moves`,
      ),
    ).toEqual([
      { from_trip_id: a, to_trip_id: b, old_price: 8000, new_price: 9000, moved_by: agent.uid },
    ]);
  });

  it("à l'aller : garde le même point s'il existe, sinon le premier de l'arrêt", async () => {
    const [a, b, c] = [
      await db.trip({ direction: "to_campus" }),
      await db.trip({ direction: "to_campus" }),
      await db.trip({ direction: "to_campus" }),
    ];
    await db.query(
      `update public.boarding_points set is_active = false where trip_id = $1 and name = 'Sédiment'`,
      [c],
    );
    const r = await db.reserveOk(a, [
      { nom: "Awa Diop", tel: tel(), arret: "Dakar", point: "Sédiment" },
    ]);
    await deplacer(r.ids[0]!, b);
    expect((await fiche(r.ids[0]!)).boarding_point).toBe("Sédiment");
    await deplacer(r.ids[0]!, c);
    expect((await fiche(r.ids[0]!)).boarding_point).toBe("Bountou Pikine / Station Total");
  });

  it("refusé : bus plein, autre sens ou université, même bus, bus parti ou à la corbeille", async () => {
    const t = await db.trip();
    const id = (await db.reserveOk(t, groupe(1, tel()))).ids[0]!;
    const plein = await db.trip({ capacity: 1 });
    await db.reserveOk(plein, groupe(1, tel()));
    await expectRefused(deplacer(id, plein), "BDT_BUS_FULL", { free_seats: 0 });
    const corbeille = await db.trip();
    await db.query(`update public.trips set deleted_at = now() where id = $1`, [corbeille]);
    for (const vers of [
      t,
      corbeille,
      await db.trip({ direction: "to_campus" }),
      await db.trip({ university: "kolda" }),
      await db.trip({ inHours: -1 }),
      crypto.randomUUID(),
    ]) {
      await expectRefused(deplacer(id, vers), "BDT_MOVE_IMPOSSIBLE");
    }
    expect((await fiche(id)).trip_id).toBe(t);
  });

  it("vers une autre ligne de la même université, si elle dessert le même arrêt", async () => {
    const [stLouis, louga] = [
      await db.trip({ route: await db.route("ziguinchor", "Saint-Louis") }),
      await db.trip({ route: await db.route("ziguinchor", "Louga") }),
    ];
    await db.query(`update public.trip_stops set fare = 9000 where trip_id = any($1)`, [
      [stLouis, louga],
    ]);
    const inscrire = async (arret: string) =>
      (await db.reserveOk(stLouis, [{ nom: "Awa Diop", tel: tel(), arret }])).ids[0]!;
    expect(await deplacer(await inscrire("Louga"), louga)).toMatchObject({ trip_id: louga });
    await expectRefused(deplacer(await inscrire("Saint-Louis"), louga), "BDT_MOVE_IMPOSSIBLE");
  });

  it("refusé si la personne est déjà inscrite sur ce départ", async () => {
    const g = groupe(1, tel());
    const [a, b] = [await db.trip(), await db.trip()];
    const r = await db.reserveOk(a, g);
    await db.reserveOk(b, g);
    await expectRefused(deplacer(r.ids[0]!, b), "BDT_DUPLICATE_PASSENGER");
  });

  it("payée, expirée, bus plein : transférée dans un autre bus puis validée", async () => {
    const [a, b] = [await db.trip({ capacity: 1 }), await db.trip({ capacity: 1 })];
    const r = await db.reserveOk(a, groupe(1, tel()));
    await db.expire(r.booking_id);
    await db.reserveOk(a, groupe(1, tel()));
    await expectRefused(valider(r.booking_id), "BDT_BUS_FULL");
    await deplacer(r.ids[0]!, b);
    expect(await db.statuses(r.booking_id)).toEqual(["expired"]);
    await valider(r.booking_id);
    expect(await db.statuses(r.booking_id)).toEqual(["confirmed"]);
    expect(await db.freeSeats(b)).toBe(0);
  });
});

describe("corriger une fiche", () => {
  it("nom et téléphone : le réservataire suit, et se connecte avec le nouveau numéro", async () => {
    const [faux, juste] = [tel(), tel()];
    const r = await db.reserveOk(await db.trip(), groupe(2, faux));
    await corriger(r.ids[0]!, { full_name: "  Awa   Ndiaye ", phone: juste });
    expect(
      await db.one(`select booker_name, booker_phone from public.bookings where id = $1`, [
        r.booking_id,
      ]),
    ).toEqual({ booker_name: "Awa Ndiaye", booker_phone: juste });
    // Corriger un autre passager du groupe ne change pas le réservataire.
    await corriger(r.ids[1]!, { phone: tel() });
    expect((await fiche(r.ids[1]!)).booker_phone).toBe(juste);
  });

  it("changer d'arrêt change le tarif ; rien d'autre ne peut être modifié", async () => {
    const r = await db.reserveOk(await db.trip(), groupe(1, tel()));
    const id = r.ids[0]!;
    const mbour = await db.one<{ id: string; point: string }>(
      `select s.id, b.id as point
       from public.trip_stops s
       join public.passengers p on p.trip_id = s.trip_id
       join public.boarding_points b on b.stop_id = s.id
       where p.id = $1 and s.name = 'Mbour'`,
      [id],
    );
    await expectRefused(corriger(id, { stop_id: mbour.id }), "BDT_INVALID_BOARDING_POINT");
    await corriger(id, {
      stop_id: mbour.id,
      dropoff_point_id: mbour.point,
      price: 1,
      paid_amount: 8000,
      state: "confirmed",
    });
    expect(await fiche(id)).toMatchObject({
      stop: "Mbour",
      dropoff_point: "Pamecas",
      price: 8500,
      remaining: 8500,
      paid_amount: 0,
      status: "pending",
    });
    await corriger(id, { price: 1 });
    expect((await fiche(id)).price).toBe(8500);
  });

  it("valeurs refusées", async () => {
    const t = await db.trip({ direction: "to_campus" });
    const r = await db.reserveOk(t, groupe(2, tel()));
    const id = r.ids[0]!;
    const { id: point } = await db.one<{ id: string }>(
      `select id from public.boarding_points where trip_id = $1 and name = 'Pamecas'`,
      [t],
    );
    await expectRefused(corriger(id, { full_name: "x" }), "BDT_INVALID_NAME");
    await expectRefused(corriger(id, { phone: "123" }), "BDT_INVALID_PHONE");
    await expectRefused(corriger(id, { stop_id: crypto.randomUUID() }), "BDT_STOP_UNAVAILABLE");
    await expectRefused(corriger(id, { stop_id: "abc" }), "BDT_INVALID_INPUT");
    await expectRefused(corriger(id, { boarding_point_id: point }), "BDT_INVALID_BOARDING_POINT");
    await expectRefused(corriger(id, { full_name: "Passager B" }), "BDT_DUPLICATE_PASSENGER");
    await db.rpc(agent, "admin_refuse", { p_booking_ids: [r.booking_id] });
    await expectRefused(corriger(id, { full_name: "Awa Fall" }), "BDT_NOT_EDITABLE");
  });
});

describe("scan et embarquement", () => {
  const scanner = (qr: string, bus: string | null = null) =>
    db.rpc<TicketCheck>(agent, "admin_check_ticket", { p_token: qr, p_trip_id: bus });

  it("un billet valide embarque une seule fois ; le reste à payer ne bloque pas", async () => {
    const t = await db.trip();
    const r = await db.reserveOk(t, groupe(1, tel()));
    const id = r.ids[0]!;
    const qr = `BDT:${id}`;
    expect((await scanner(qr, t)).result).toBe("not_confirmed");
    await expectRefused(embarquer(id), "BDT_NOT_CONFIRMED");
    await valider(r.booking_id);
    expect(await scanner(qr, t)).toMatchObject({
      result: "valid",
      full_name: "Passager A",
      remaining: 0,
      cities: ["Ziguinchor", "Mbour", "Dakar"],
      stop: "Kaolack",
      trip_id: t,
    });
    expect((await scanner(qr, await db.trip())).result).toBe("other_bus");
    expect((await scanner(` bdt:${id.toUpperCase()} `)).result).toBe("valid");

    await embarquer(id);
    expect((await scanner(qr, t)).result).toBe("already_boarded");
    await expectRefused(embarquer(id), "BDT_ALREADY_BOARDED");
    expect(await db.statuses(r.booking_id)).toEqual(["boarded"]);
    expect(await db.freeSeats(t)).toBe(59);
  });

  it("embarqué : ni transfert, ni annulation, ni retrait de la validation", async () => {
    const r = await db.reserveOk(await db.trip(), groupe(1, tel()));
    const id = r.ids[0]!;
    await valider(r.booking_id);
    await embarquer(id);
    await expectRefused(deplacer(id, await db.trip()), "BDT_ALREADY_BOARDED");
    await expectRefused(
      db.rpc(owner, "admin_cancel_passenger", { p_passenger_id: id }),
      "BDT_ALREADY_BOARDED",
    );
    await expectRefused(
      db.rpc(owner, "admin_void_validation", { p_booking_id: r.booking_id }),
      "BDT_ALREADY_BOARDED",
    );
  });

  it("QR inconnu, refusé, ou repris de l'ancienne version", async () => {
    for (const qr of ["", "BDT:", "https://example.com", `BDT:${crypto.randomUUID()}`]) {
      expect(await scanner(qr)).toEqual({ result: "unknown" });
    }
    const r = await db.reserveOk(await db.trip(), groupe(1, tel()));
    await db.query(`update public.passengers set legacy_id = 'ancien-42' where id = $1`, [
      r.ids[0],
    ]);
    await db.rpc(agent, "admin_refuse", { p_booking_ids: [r.booking_id] });
    expect((await scanner("BDT:ancien-42")).result).toBe("cancelled");
    await expectRefused(embarquer(crypto.randomUUID()), "BDT_NOT_FOUND");
  });
});

describe("vue des listes", () => {
  it("reste à encaisser : zéro une fois tout payé, le solde après un acompte", async () => {
    const t = await db.trip();
    const [a, b] = [
      await db.reserveOk(t, groupe(2, tel())),
      await db.reserveOk(t, groupe(1, tel())),
    ];
    // Dans ce groupe, l'un a versé l'acompte, l'autre tout le tarif.
    for (const [i, p_deposit] of [true, false].entries()) {
      await db.rpc(agent, "admin_validate", {
        p_booking_id: a.booking_id,
        p_passenger_ids: [a.ids[i]],
        p_deposit,
      });
    }
    const lignes = await db.as<{ status: string; remaining: number }>(
      agent,
      `select status, remaining from public.admin_passengers where trip_id = $1 order by created_at`,
      [t],
    );
    expect(lignes).toEqual([
      { status: "confirmed", remaining: 6500 },
      { status: "confirmed", remaining: 0 },
      { status: "pending", remaining: 8000 },
    ]);
    const voyage = await db.one(
      `select received, to_collect from public.admin_trips where id = $1`,
      [t],
    );
    expect(voyage).toEqual({ received: 9500, to_collect: 6500 });
    expect(b.ids).toHaveLength(1);
  });

  it("invisible pour un compte qui n'est pas de l'équipe", async () => {
    const inconnu = await db.account();
    expect(await db.as(inconnu, `select id from public.admin_passengers`)).toEqual([]);
  });
});
