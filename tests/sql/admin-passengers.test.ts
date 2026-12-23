/**
 * Actions de l'équipe sur les passagers : ajout manuel, modification, transfert,
 * annulation, remboursement, annulation d'un versement, pointage, échéance du
 * solde, liste d'attente, contrôle des billets, codes, notifications.
 * Cas 18, 19, 20, 28, 31 de §14.3.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { expectBdt, SERVICE, TestDb, type Actor } from "./harness";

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
const phone = () => `70${String(1000000 + ++n).slice(-7)}`;

describe("ajout manuel et modification", () => {
  it("ajout avec versement : siège attribué, code renvoyé une fois", async () => {
    const trip = await db.trip(owner, { capacity: 3 });
    const res = await db.rpc<{ passenger_id: string; code: string; payment: { ok: boolean } }>(
      agent,
      "admin_add_passenger",
      {
        p_trip_id: trip.id,
        p_payload: {
          full_name: "Ajouté",
          phone: phone(),
          stop_id: trip.stop("Fatick").id,
          boarding_point_id: trip.pointFor("Fatick").id,
          requested_seat: 2,
          method: "orange_money",
          payment: { reference: "OM-ADD-1", paid_at: new Date().toISOString(), amount: 8000 },
        },
      },
    );
    expect(res.code).toMatch(/^.{4}-.{4}$/);
    expect(res.payment.ok).toBe(true);
    expect(await db.passenger(res.passenger_id)).toMatchObject({
      seat_no: 2,
      status: "paid_confirmed",
    });
    const b = await db.one<{ consent_mode: string; created_by: string }>(
      `select consent_mode, created_by from public.bookings b join public.passengers p on p.booking_id = b.id where p.id = $1`,
      [res.passenger_id],
    );
    expect(b).toEqual({ consent_mode: "admin", created_by: agent.uid });
  });

  it("modification : le tarif suit l'arrêt tant que rien n'est versé, puis il est figé", async () => {
    const trip = await db.trip(owner);
    const r = await db.reserve(trip, [db.row(trip, "Modif", phone())]);
    const pid = r.passengers[0]!.id;
    await db.rpc(agent, "admin_update_passenger", {
      p_passenger_id: pid,
      p_payload: { stop_id: trip.stop("Mbour").id, full_name: "Modifié" },
    });
    expect(await db.passenger(pid)).toMatchObject({ price: 8500, full_name: "Modifié" });
    await db.pay(agent, r.booking_id, [{ passenger_id: pid, amount: 1500 }]);
    await db.rpc(agent, "admin_update_passenger", {
      p_passenger_id: pid,
      p_payload: { stop_id: trip.stop("Kaolack").id },
    });
    expect((await db.passenger(pid)).price).toBe(8500);
  });
});

describe("transfert (cas 18)", () => {
  it("places libres mises à jour dans les deux bus, versé conservé, solde → Payé · Confirmé", async () => {
    const dep = new Date(Date.now() + 3 * 86_400_000);
    const a = await db.trip(owner, { capacity: 3, departureAt: dep });
    const b = await db.trip(owner, {
      capacity: 3,
      departureAt: new Date(dep.getTime() + 86_400_000),
    });
    const r = await db.reserve(a, [db.row(a, "Transféré", phone(), { stop: "Mbour" })], {
      plan: "deposit",
    });
    const pid = r.passengers[0]!.id;
    await db.pay(agent, r.booking_id, [{ passenger_id: pid, amount: 1500 }]);
    expect([await db.freeSeats(a.id), await db.freeSeats(b.id)]).toEqual([2, 3]);
    const move = await db.rpc<{ seat_no: number; credit: number }>(agent, "admin_move_passenger", {
      p_passenger_id: pid,
      p_to_trip_id: b.id,
    });
    expect(move).toMatchObject({ seat_no: 1, credit: 0 });
    expect([await db.freeSeats(a.id), await db.freeSeats(b.id)]).toEqual([3, 2]);
    let p = await db.passenger(pid);
    expect(p).toMatchObject({ trip_id: b.id, paid_amount: 1500, status: "deposit_confirmed" });
    await db.pay(agent, r.booking_id, [{ passenger_id: pid, amount: 7000 }]);
    p = await db.passenger(pid);
    expect(p.status).toBe("paid_confirmed");
    const moves = await db.query(`select * from public.passenger_moves where passenger_id = $1`, [
      pid,
    ]);
    expect(moves).toHaveLength(1);
  });

  it("refusé vers l'autre sens, vers un bus plein ou pour un passager annulé", async () => {
    const a = await db.trip(owner);
    const other = await db.trip(owner, { origin: "Dakar" });
    const full = await db.trip(owner, { capacity: 1 });
    const x = await db.reserve(full, [db.row(full, "Plein", phone())]);
    await db.pay(agent, x.booking_id, [{ passenger_id: x.passengers[0]!.id, amount: 8000 }]);
    const r = await db.reserve(a, [db.row(a, "Refus", phone())]);
    const pid = r.passengers[0]!.id;
    for (const to of [other.id, full.id, a.id]) {
      await expectBdt(
        db.rpc(agent, "admin_move_passenger", { p_passenger_id: pid, p_to_trip_id: to }),
        "BDT_MOVE_IMPOSSIBLE",
      );
    }
  });

  it("trop-perçu vers un tarif inférieur : crédit", async () => {
    const a = await db.trip(owner);
    const b = await db.trip(owner);
    await db.rpc(owner, "admin_save_stops", {
      p_trip_id: b.id,
      p_version: 0,
      p_stops: b.stops.map((s) => ({
        id: s.id,
        name: s.name,
        fare: s.name === "Mbour" ? 7000 : s.fare,
      })) as unknown as object,
    });
    const r = await db.reserve(a, [db.row(a, "Crédit", phone(), { stop: "Mbour" })]);
    await db.pay(agent, r.booking_id, [{ passenger_id: r.passengers[0]!.id, amount: 8500 }]);
    const m = await db.rpc<{ price: number; credit: number }>(agent, "admin_move_passenger", {
      p_passenger_id: r.passengers[0]!.id,
      p_to_trip_id: b.id,
    });
    expect(m).toMatchObject({ price: 7000, credit: 1500 });
    expect((await db.passenger(r.passengers[0]!.id)).status).toBe("paid_confirmed");
  });
});

describe("annulation, remboursement, annulation d'un versement (cas 20)", () => {
  it("annulation par l'owner : siège libéré, remboursement proposé, agent refusé", async () => {
    const trip = await db.trip(owner, { capacity: 2 });
    const r = await db.reserve(trip, [db.row(trip, "Annulé", phone())]);
    const pid = r.passengers[0]!.id;
    await db.pay(agent, r.booking_id, [{ passenger_id: pid, amount: 8000 }]);
    expect(await db.freeSeats(trip.id)).toBe(1);
    await expectBdt(
      db.rpc(agent, "admin_cancel_passenger", { p_passenger_id: pid, p_reason: "x" }),
      "BDT_OWNER_ONLY",
    );
    const c = await db.rpc<{ suggested_refund: number }>(owner, "admin_cancel_passenger", {
      p_passenger_id: pid,
      p_reason: "Désistement",
    });
    expect(c.suggested_refund).toBe(6500);
    expect(await db.freeSeats(trip.id)).toBe(2);
    expect((await db.passenger(pid)).status).toBe("cancelled");

    const refund = (amount: number) =>
      db.rpc(owner, "admin_record_refund", {
        p_passenger_id: pid,
        p_amount: amount,
        p_method: "wave",
        p_reference: "RB-1",
        p_refunded_at: new Date().toISOString(),
        p_reason: "Désistement",
      });
    await expectBdt(refund(9000), "BDT_REFUND_TOO_HIGH");
    await refund(6500);
    expect((await db.passenger(pid)).status).toBe("refunded");
    await expectBdt(refund(2000), "BDT_REFUND_TOO_HIGH");
    const summary = await db.rpc<{ collected: number }>(agent, "admin_trip_summary", {
      p_trip_id: trip.id,
    });
    expect(summary.collected).toBe(1500);
  });

  it("remboursement d'un passager « sans place » : il est annulé", async () => {
    const trip = await db.trip(owner, { capacity: 1 });
    const a = await db.reserve(trip, [db.row(trip, "Assis", phone())]);
    const b = await db.reserve(trip, [db.row(trip, "Sans place", phone())]);
    await db.pay(agent, a.booking_id, [{ passenger_id: a.passengers[0]!.id, amount: 8000 }]);
    await db.pay(agent, b.booking_id, [{ passenger_id: b.passengers[0]!.id, amount: 8000 }]);
    await db.rpc(owner, "admin_record_refund", {
      p_passenger_id: b.passengers[0]!.id,
      p_amount: 8000,
      p_method: "wave",
      p_reference: null,
      p_refunded_at: new Date().toISOString(),
      p_reason: null,
    });
    expect((await db.passenger(b.passengers[0]!.id)).status).toBe("refunded");
  });

  it("annulation d'un versement réservée à l'owner ; le solde seul n'enlève pas la place", async () => {
    const trip = await db.trip(owner);
    const r = await db.reserve(trip, [db.row(trip, "Void", phone())], { plan: "deposit" });
    const pid = r.passengers[0]!.id;
    await db.pay(agent, r.booking_id, [{ passenger_id: pid, amount: 1500 }]);
    const bal = await db.pay(agent, r.booking_id, [{ passenger_id: pid, amount: 6500 }]);
    await expectBdt(
      db.rpc(agent, "admin_void_payment", { p_payment_id: bal.payment_id, p_reason: "x" }),
      "BDT_OWNER_ONLY",
    );
    await db.rpc(owner, "admin_void_payment", {
      p_payment_id: bal.payment_id,
      p_reason: "Doublon",
    });
    expect(await db.passenger(pid)).toMatchObject({
      paid_amount: 1500,
      seat_no: 1,
      status: "deposit_confirmed",
    });
    await expectBdt(
      db.rpc(owner, "admin_void_payment", { p_payment_id: bal.payment_id, p_reason: "x" }),
      "BDT_NOT_FOUND",
    );
  });
});

describe("pointage et contrôle des billets (cas 19)", () => {
  it("embarqué irréversible, exige un billet soldé ; QR valide puis déjà utilisé", async () => {
    const trip = await db.trip(owner);
    const other = await db.trip(owner);
    const r = await db.reserve(trip, [db.row(trip, "Billet", phone())], { plan: "deposit" });
    const pid = r.passengers[0]!.id;
    await db.pay(agent, r.booking_id, [{ passenger_id: pid, amount: 1500 }]);
    expect(await db.rpc(agent, "admin_check_ticket", { p_token: `BDT:${pid}` })).toMatchObject({
      result: "not_paid",
    });
    await expectBdt(
      db.rpc(agent, "admin_set_attendance", { p_passenger_id: pid, p_attendance: "boarded" }),
      "BDT_NOT_PAID_IN_FULL",
    );
    await db.pay(agent, r.booking_id, [{ passenger_id: pid, amount: 6500 }]);
    expect(
      await db.rpc(agent, "admin_check_ticket", { p_token: `BDT:${pid}`, p_trip_id: other.id }),
    ).toMatchObject({
      result: "other_bus",
    });
    expect(
      await db.rpc(agent, "admin_check_ticket", { p_token: ` bdt:${pid} `, p_trip_id: trip.id }),
    ).toMatchObject({
      result: "valid",
      seat_no: 1,
      stop: "Kaolack",
    });
    await db.rpc(agent, "admin_set_attendance", { p_passenger_id: pid, p_attendance: "boarded" });
    await expectBdt(
      db.rpc(agent, "admin_set_attendance", { p_passenger_id: pid, p_attendance: "absent" }),
      "BDT_ALREADY_BOARDED",
    );
    expect(await db.rpc(agent, "admin_check_ticket", { p_token: `BDT:${pid}` })).toMatchObject({
      result: "already_used",
    });
    expect(await db.rpc(agent, "admin_check_ticket", { p_token: "BDT:inconnu" })).toEqual({
      result: "unknown",
    });
    await expectBdt(
      db.rpc(owner, "admin_cancel_passenger", { p_passenger_id: pid, p_reason: "x" }),
      "BDT_ALREADY_BOARDED",
    );
  });

  it("ancien QR « BDT:<legacy_id> » accepté", async () => {
    const trip = await db.trip(owner);
    const r = await db.reserve(trip, [db.row(trip, "Ancien", phone())]);
    await db.query(`update public.passengers set legacy_id = 'abc-123' where id = $1`, [
      r.passengers[0]!.id,
    ]);
    expect(await db.rpc(agent, "admin_check_ticket", { p_token: "BDT:abc-123" })).toMatchObject({
      result: "not_paid",
      full_name: "Ancien",
    });
  });
});

describe("échéance du solde (cas 31)", () => {
  it("départ à 01:00 : à l'échéance, suspendu / à vérifier / payé ; réouverture ; suspension manuelle", async () => {
    const dep = new Date(Date.now() + 5 * 86_400_000);
    dep.setUTCHours(1, 0, 0, 0);
    const trip = await db.trip(owner, { departureAt: dep });
    const t = await db.one<{ balance_deadline: Date }>(
      `select balance_deadline from public.trips where id = $1`,
      [trip.id],
    );
    expect(t.balance_deadline.toISOString()).toBe(
      new Date(dep.getTime() - 3_600_000).toISOString(),
    );

    const r = await db.reserve(
      trip,
      [
        db.row(trip, "Suspendu", phone(), { stop: "Kaolack" }),
        db.row(trip, "Déclarant", phone(), { stop: "Mbour" }),
        db.row(trip, "Payé", phone(), { stop: "Thiadiaye" }),
      ],
      { plan: "deposit" },
    );
    const [s, d, p] = r.passengers.map((x) => x.id) as [string, string, string];
    await db.pay(
      agent,
      r.booking_id,
      [s, d, p].map((id) => ({ passenger_id: id, amount: 1500 })),
    );
    const summary = await db.rpc<{ balance_due: number }>(agent, "admin_trip_summary", {
      p_trip_id: trip.id,
    });
    expect(summary.balance_due).toBe(6500 + 7000 + 7000);
    await db.pay(agent, r.booking_id, [{ passenger_id: p, amount: 7000 }]);
    await db.rpc(SERVICE, "passenger_declare_payment", {
      p_booking_id: r.booking_id,
      p_passenger_ids: [d],
      p_method: "wave",
      p_reference: "BAL-D",
    });
    // Échéance dépassée
    await db.query(
      `update public.trips set balance_deadline = now() - interval '1 minute',
      deposit_deadline = now() - interval '1 minute' where id = $1`,
      [trip.id],
    );
    expect((await db.passenger(s)).status).toBe("balance_suspended");
    // Comme l'ancienne version : la déclaration reste à vérifier, mais le solde est suspendu.
    expect((await db.passenger(d)).status).toBe("balance_suspended");
    expect(
      (
        await db.one<{ pending: boolean }>(
          `select private.has_pending_declaration($1) as pending`,
          [d],
        )
      ).pending,
    ).toBe(true);
    expect((await db.passenger(p)).status).toBe("paid_confirmed");
    const declare = () =>
      db.rpc(SERVICE, "passenger_declare_payment", {
        p_booking_id: r.booking_id,
        p_passenger_ids: [s],
        p_method: "wave",
        p_reference: `BAL-S-${Math.random()}`,
      });
    await expectBdt(declare(), "BDT_BALANCE_SUSPENDED");
    await expectBdt(
      db.pay(agent, r.booking_id, [{ passenger_id: s, amount: 6500 }]),
      "BDT_BALANCE_SUSPENDED",
    );

    // Notification de suspension, une seule fois.
    expect(await db.rpc(SERVICE, "system_collect_due_notifications")).toBe(2);
    expect(await db.rpc(SERVICE, "system_collect_due_notifications")).toBe(0);

    // Réouverture individuelle
    await expectBdt(
      db.rpc(agent, "admin_set_balance_deadline", {
        p_passenger_id: s,
        p_until: new Date(Date.now() - 1000).toISOString(),
        p_hold: false,
      }),
      "BDT_DEADLINE_IN_PAST",
    );
    await db.rpc(agent, "admin_set_balance_deadline", {
      p_passenger_id: s,
      p_until: new Date(Date.now() + 3_600_000).toISOString(),
      p_hold: false,
    });
    expect((await db.passenger(s)).status).toBe("deposit_confirmed");
    await declare();
    expect((await db.passenger(s)).status).toBe("payment_to_verify");

    // Suspension manuelle d'un passager encore dans les temps
    const trip2 = await db.trip(owner);
    const r2 = await db.reserve(trip2, [db.row(trip2, "Manuel", phone())], { plan: "deposit" });
    await db.pay(agent, r2.booking_id, [{ passenger_id: r2.passengers[0]!.id, amount: 1500 }]);
    await db.rpc(agent, "admin_set_balance_deadline", {
      p_passenger_id: r2.passengers[0]!.id,
      p_until: null,
      p_hold: true,
    });
    expect((await db.passenger(r2.passengers[0]!.id)).status).toBe("balance_suspended");
  });
});

describe("liste d'attente, codes, notifications (cas 28)", () => {
  it("sortie de liste d'attente avec un nouveau délai", async () => {
    const trip = await db.trip(owner, { capacity: 1 });
    const a = await db.reserve(trip, [db.row(trip, "A", phone())]);
    await db.pay(agent, a.booking_id, [{ passenger_id: a.passengers[0]!.id, amount: 8000 }]);
    const w = await db.reserve(trip, [db.row(trip, "W", phone())], { expectWaitlist: true });
    const wid = w.passengers[0]!.id;
    await expectBdt(
      db.rpc(agent, "admin_offer_waitlist_seat", { p_passenger_id: wid }),
      "BDT_SEAT_UNAVAILABLE",
    );
    await db.rpc(owner, "admin_cancel_passenger", {
      p_passenger_id: a.passengers[0]!.id,
      p_reason: "Place libérée",
    });
    const o = await db.rpc<{ pay_until: string }>(agent, "admin_offer_waitlist_seat", {
      p_passenger_id: wid,
    });
    expect(new Date(o.pay_until).getTime()).toBeGreaterThan(Date.now());
    expect((await db.passenger(wid)).status).toBe("awaiting_payment");
  });

  it("régénérer un code : l'ancien cesse de fonctionner", async () => {
    const trip = await db.trip(owner);
    const p = phone();
    const r = await db.reserve(trip, [db.row(trip, "Code", p)]);
    const c = await db.rpc<{ code: string }>(agent, "admin_rotate_booking_code", {
      p_booking_id: r.booking_id,
    });
    expect(await db.rpc(SERVICE, "passenger_login", { p_phone: p, p_code: r.code })).toEqual([]);
    expect(await db.rpc(SERVICE, "passenger_login", { p_phone: p, p_code: c.code })).toEqual([
      r.booking_id,
    ]);
  });

  it("notifications non lues, « tout lire », aucune ne contient de code", async () => {
    const { unread } = await db.one<{ unread: number }>(
      `select count(*)::int as unread from public.notifications where read_at is null`,
    );
    expect(unread).toBeGreaterThan(0);
    const { max } = await db.one<{ max: number }>(
      `select max(id)::int as max from public.notifications`,
    );
    expect(await db.rpc(agent, "admin_mark_notifications_read", { p_through_id: max })).toBe(
      unread,
    );
    const { left } = await db.one<{ left: number }>(
      `select count(*)::int as left from public.notifications where read_at is null`,
    );
    expect(left).toBe(0);
    const { leaks } = await db.one<{ leaks: number }>(
      `select count(*)::int as leaks from public.notifications where body ~ '[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}'`,
    );
    expect(leaks).toBe(0);
  });

  it("relance d'un message en échec", async () => {
    const { id } = await db.one<{ id: number }>(
      `insert into public.outbound_messages (purpose, to_phone, template, status, attempts)
       values ('admin_alert', '771112233', 'admin_alert', 'failed', 3) returning id`,
    );
    await db.rpc(agent, "admin_retry_message", { p_message_id: id });
    expect(
      await db.one(`select status, attempts from public.outbound_messages where id = $1`, [id]),
    ).toEqual({
      status: "queued",
      attempts: 0,
    });
    await expectBdt(db.rpc(agent, "admin_retry_message", { p_message_id: id }), "BDT_NOT_FOUND");
    await db.query(`delete from public.outbound_messages where id = $1`, [id]);
  });
});
