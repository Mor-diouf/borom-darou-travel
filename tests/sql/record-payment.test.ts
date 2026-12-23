/**
 * private.record_payment via admin_record_payment (ARCHITECTURE §10.2) :
 * montants exacts, priorité au premier paiement vérifié, « sans place »,
 * référence unique, notifications. Cas 4, 5, 7, 12, 25, 27 (séquentiel), 38.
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
const phone = () => `78${String(1000000 + ++n).slice(-7)}`;

async function single(
  capacity = 60,
  seat?: number,
  opts: { plan?: "full" | "deposit"; fare?: string } = {},
) {
  const trip = await db.trip(owner, { capacity });
  const r = await db.reserve(
    trip,
    [db.row(trip, `Passager ${n}`, phone(), { seat, stop: opts.fare })],
    {
      plan: opts.plan,
    },
  );
  return { trip, booking: r.booking_id, pid: r.passengers[0]!.id };
}

describe("montants acceptés (cas 4, 5, 7)", () => {
  it("refuse un montant qui n'est ni l'acompte ni le solde", async () => {
    const { booking, pid } = await single();
    const err = await expectBdt(
      db.pay(agent, booking, [{ passenger_id: pid, amount: 2000 }]),
      "BDT_INVALID_AMOUNT",
    );
    expect(JSON.parse(err.detail!).expected).toEqual([1500, 8000]);
    expect((await db.passenger(pid)).paid_amount).toBe(0);
  });

  it("acompte → « Acompte confirmé », reste 7 000 ; solde → « Payé · Confirmé » ; indicateurs", async () => {
    const { trip, booking, pid } = await single(1, undefined, {
      plan: "deposit",
      fare: "Thiadiaye",
    });
    const dep = await db.pay(agent, booking, [{ passenger_id: pid, amount: 1500 }]);
    expect(dep.results![0]).toMatchObject({ kind: "deposit", seat_no: 1, outcome: "seated" });
    let p = await db.passenger(pid);
    expect(p).toMatchObject({ status: "deposit_confirmed", price: 8500, paid_amount: 1500 });
    expect(await db.freeSeats(trip.id)).toBe(0);
    // Après un acompte, seul le solde exact est accepté.
    const err = await expectBdt(
      db.pay(agent, booking, [{ passenger_id: pid, amount: 1500 }]),
      "BDT_INVALID_AMOUNT",
    );
    expect(JSON.parse(err.detail!).expected).toEqual([7000]);
    const bal = await db.pay(agent, booking, [{ passenger_id: pid, amount: 7000 }]);
    expect(bal.results![0]).toMatchObject({ kind: "balance", seat_no: 1 });
    p = await db.passenger(pid);
    expect(p.status).toBe("paid_confirmed");
    const summary = await db.rpc<Record<string, number>>(agent, "admin_trip_summary", {
      p_trip_id: trip.id,
    });
    expect(summary).toMatchObject({
      confirmed: 1,
      deposit: 0,
      free: 0,
      collected: 8500,
      deposits: 1500,
      balance_due: 0,
    });
    await expectBdt(
      db.pay(agent, booking, [{ passenger_id: pid, amount: 7000 }]),
      "BDT_ALREADY_PAID",
    );
  });

  it("refuse une heure de versement dans le futur", async () => {
    const { booking, pid } = await single();
    await expectBdt(
      db.pay(agent, booking, [{ passenger_id: pid, amount: 8000 }], {
        paidAt: new Date(Date.now() + 3_600_000),
      }),
      "BDT_PAID_AT_IN_FUTURE",
    );
  });
});

describe("référence unique tous moyens confondus", () => {
  it("refuse la même référence (casse et espaces ignorés) et note la tentative", async () => {
    const a = await single();
    const b = await single();
    const ok = await db.pay(agent, a.booking, [{ passenger_id: a.pid, amount: 8000 }], {
      reference: "WV-777",
    });
    expect(ok.ok).toBe(true);
    const dup = await db.pay(agent, b.booking, [{ passenger_id: b.pid, amount: 8000 }], {
      reference: "  wv-777 ",
      method: "orange_money",
    });
    expect(dup).toEqual({ ok: false, error: "BDT_DUPLICATE_REFERENCE" });
    expect((await db.passenger(b.pid)).paid_amount).toBe(0);
    const note = await db.query(
      `select 1 from public.notifications where booking_id = $1 and title = 'Tentative de double paiement'`,
      [b.booking],
    );
    expect(note).toHaveLength(1);
  });

  it("une référence redevient utilisable après annulation du versement", async () => {
    const a = await single();
    const pay = await db.pay(agent, a.booking, [{ passenger_id: a.pid, amount: 8000 }], {
      reference: "REUSE-1",
    });
    await db.rpc(owner, "admin_void_payment", {
      p_payment_id: pay.payment_id,
      p_reason: "Erreur de saisie",
    });
    const p = await db.passenger(a.pid);
    expect(p).toMatchObject({ paid_amount: 0, seat_no: null, state: "awaiting_payment" });
    const again = await db.pay(agent, a.booking, [{ passenger_id: a.pid, amount: 8000 }], {
      reference: "REUSE-1",
    });
    expect(again.ok).toBe(true);
  });
});

describe("sièges : demandes respectées, groupe, bus complet", () => {
  it("choix 4 et 2 respectés après paiement (cas 12)", async () => {
    const trip = await db.trip(owner, { capacity: 5 });
    const r = await db.reserve(
      trip,
      [db.row(trip, "Quatre", phone(), { seat: 4 }), db.row(trip, "Deux", phone(), { seat: 2 })],
      {
        plan: "deposit",
      },
    );
    const res = await db.pay(
      agent,
      r.booking_id,
      r.passengers.map((p) => ({ passenger_id: p.id, amount: 1500 })),
    );
    expect(res.results!.map((x) => x.seat_no)).toEqual([4, 2]);
    expect(await db.freeSeats(trip.id)).toBe(3);
  });

  it("paiement de groupe : une référence, trois passagers assis (cas 25)", async () => {
    const trip = await db.trip(owner);
    const r = await db.reserve(
      trip,
      [1, 2, 3].map((i) => db.row(trip, `G${i}`, phone())),
    );
    const res = await db.pay(
      agent,
      r.booking_id,
      r.passengers.map((p) => ({ passenger_id: p.id, amount: 8000 })),
    );
    expect(res.total).toBe(24000);
    expect(res.results!.map((x) => x.seat_no)).toEqual([1, 2, 3]);
    const titles = await db.query<{ title: string }>(
      `select title from public.notifications where booking_id = $1 and kind = 'payment_verified'`,
      [r.booking_id],
    );
    expect(titles.map((t) => t.title)).toEqual(["Réservation collective confirmée"]);
    const { c } = await db.one<{ c: number }>(
      `select count(*)::int as c from public.payments where booking_id = $1`,
      [r.booking_id],
    );
    expect(c).toBe(1);
  });

  it("dernière place : le second paiement est enregistré sans place, avec alerte (cas 27, séquentiel)", async () => {
    const trip = await db.trip(owner, { capacity: 1 });
    const a = await db.reserve(trip, [db.row(trip, "Rapide", phone())]);
    const b = await db.reserve(trip, [db.row(trip, "Lent", phone())]);
    await db.pay(agent, a.booking_id, [{ passenger_id: a.passengers[0]!.id, amount: 8000 }]);
    const res = await db.pay(agent, b.booking_id, [
      { passenger_id: b.passengers[0]!.id, amount: 8000 },
    ]);
    expect(res.results![0]).toMatchObject({ seat_no: null, outcome: "no_seat" });
    expect(res.warnings![0]).toContain("sans attribution de place");
    expect((await db.passenger(b.passengers[0]!.id)).status).toBe("paid_no_seat");
    expect(await db.freeSeats(trip.id)).toBe(0);
    const titles = (
      await db.query<{ title: string }>(
        `select title from public.notifications where trip_id = $1 order by id`,
        [trip.id],
      )
    ).map((t) => t.title);
    expect(titles).toContain("Bus complet");
    // Une seule notification (donc une seule alerte WhatsApp) par paiement sans place.
    expect(titles.filter((t) => t === "Paiement reçu sans place disponible")).toHaveLength(1);
    // « Sans place » : ne pas payer à nouveau.
    await expectBdt(
      db.rpc(SERVICE, "passenger_declare_payment", {
        p_booking_id: b.booking_id,
        p_passenger_ids: [b.passengers[0]!.id],
        p_method: "wave",
        p_reference: "AGAIN",
      }),
      "BDT_NO_SEAT",
    );
  });

  it("siège demandé pris entre-temps : autre place et avertissement", async () => {
    const trip = await db.trip(owner, { capacity: 4 });
    const a = await db.reserve(trip, [db.row(trip, "Premier", phone(), { seat: 2 })]);
    const b = await db.reserve(trip, [db.row(trip, "Second", phone(), { seat: 2 })]);
    const t0 = Date.now() - 60_000;
    await db.pay(agent, a.booking_id, [{ passenger_id: a.passengers[0]!.id, amount: 8000 }], {
      paidAt: new Date(t0),
    });
    const res = await db.pay(
      agent,
      b.booking_id,
      [{ passenger_id: b.passengers[0]!.id, amount: 8000 }],
      {
        paidAt: new Date(t0 + 1000),
      },
    );
    expect(res.results![0]).toMatchObject({ seat_no: 1, outcome: "seat_changed" });
    expect(res.warnings![0]).toContain("Place 1 au lieu de 2");
  });
});

describe("priorité au premier paiement vérifié (cas 38)", () => {
  it("Beta (12:05) passe devant Alpha (12:10) même vérifié après lui", async () => {
    const trip = await db.trip(owner, { capacity: 4 });
    const alpha = await db.reserve(trip, [db.row(trip, "Alpha", phone(), { seat: 3 })]);
    const beta = await db.reserve(trip, [db.row(trip, "Beta", phone(), { seat: 3 })], {
      plan: "deposit",
    });
    const [A, B] = [alpha.passengers[0]!.id, beta.passengers[0]!.id];
    const base = new Date();
    base.setUTCMinutes(base.getUTCMinutes() - 30, 0, 0);
    const at = (min: number) => new Date(base.getTime() + min * 60_000);

    await db.pay(agent, alpha.booking_id, [{ passenger_id: A, amount: 8000 }], { paidAt: at(10) });
    expect((await db.passenger(A)).seat_no).toBe(3);
    await db.pay(agent, beta.booking_id, [{ passenger_id: B, amount: 1500 }], { paidAt: at(5) });
    expect((await db.passenger(B)).seat_no).toBe(3);
    expect((await db.passenger(A)).seat_no).toBe(1);
    const review = await db.query(
      `select 1 from public.notifications where passenger_id = $1 and title = 'Siège à revoir'`,
      [A],
    );
    expect(review).toHaveLength(1);

    await expectBdt(
      db.rpc(SERVICE, "passenger_choose_seat", {
        p_booking_id: alpha.booking_id,
        p_passenger_id: A,
        p_seat_no: 3,
      }),
      "BDT_SEAT_TAKEN",
    );
    await db.rpc(SERVICE, "passenger_choose_seat", {
      p_booking_id: alpha.booking_id,
      p_passenger_id: A,
      p_seat_no: 4,
    });
    await db.rpc(SERVICE, "passenger_choose_seat", {
      p_booking_id: beta.booking_id,
      p_passenger_id: B,
      p_seat_no: 2,
    });
    expect([(await db.passenger(A)).seat_no, (await db.passenger(B)).seat_no]).toEqual([4, 2]);
  });

  it("un passager embarqué n'est jamais déplacé", async () => {
    const trip = await db.trip(owner, { capacity: 3 });
    const late = await db.reserve(trip, [db.row(trip, "Embarqué", phone(), { seat: 1 })]);
    const early = await db.reserve(trip, [db.row(trip, "Antérieur", phone(), { seat: 1 })]);
    await db.pay(agent, late.booking_id, [{ passenger_id: late.passengers[0]!.id, amount: 8000 }]);
    await db.rpc(agent, "admin_set_attendance", {
      p_passenger_id: late.passengers[0]!.id,
      p_attendance: "boarded",
    });
    const res = await db.pay(
      agent,
      early.booking_id,
      [{ passenger_id: early.passengers[0]!.id, amount: 8000 }],
      {
        paidAt: new Date(Date.now() - 3_600_000),
      },
    );
    expect(res.results![0]).toMatchObject({ seat_no: 2, outcome: "seat_changed" });
    expect((await db.passenger(late.passengers[0]!.id)).seat_no).toBe(1);
  });
});

describe("cas particuliers", () => {
  it("paiement vérifié après expiration : place attribuée et note « après expiration »", async () => {
    const { booking, pid } = await single();
    await db.query(
      `update public.passengers set pay_until = now() - interval '10 minutes' where id = $1`,
      [pid],
    );
    const res = await db.pay(agent, booking, [{ passenger_id: pid, amount: 8000 }]);
    expect(res.results![0]!.seat_no).toBe(1);
    const note = await db.query(
      `select 1 from public.notifications where passenger_id = $1 and title = 'Paiement vérifié après expiration'`,
      [pid],
    );
    expect(note).toHaveLength(1);
  });

  it("réservation expirée payée alors que la personne s'est réinscrite : pas de second siège", async () => {
    const trip = await db.trip(owner);
    const who = phone();
    const old = await db.reserve(trip, [db.row(trip, "Double", who)]);
    await db.query(
      `update public.passengers set pay_until = now() - interval '10 minutes' where booking_id = $1`,
      [old.booking_id],
    );
    const fresh = await db.reserve(trip, [db.row(trip, "Double", who)]);
    await db.pay(agent, fresh.booking_id, [
      { passenger_id: fresh.passengers[0]!.id, amount: 8000 },
    ]);
    const res = await db.pay(agent, old.booking_id, [
      { passenger_id: old.passengers[0]!.id, amount: 8000 },
    ]);
    expect(res.results![0]).toMatchObject({ outcome: "no_seat" });
  });

  it("clôt la déclaration liée et refuse un passager en liste d'attente", async () => {
    const trip = await db.trip(owner, { capacity: 1 });
    const a = await db.reserve(trip, [db.row(trip, "Déclare", phone())]);
    const pid = a.passengers[0]!.id;
    const d = await db.rpc<{ declaration_id: string }>(SERVICE, "passenger_declare_payment", {
      p_booking_id: a.booking_id,
      p_passenger_ids: [pid],
      p_method: "wave",
      p_reference: "DECL-1",
    });
    await db.pay(agent, a.booking_id, [{ passenger_id: pid, amount: 8000 }], {
      reference: "DECL-1",
      declarationId: d.declaration_id,
    });
    const decl = await db.one<{ status: string }>(
      `select status from public.payment_declarations where id = $1`,
      [d.declaration_id],
    );
    expect(decl.status).toBe("accepted");
    expect((await db.passenger(pid)).status).toBe("paid_confirmed");

    const w = await db.reserve(trip, [db.row(trip, "Attente", phone())], { expectWaitlist: true });
    await expectBdt(
      db.pay(agent, w.booking_id, [{ passenger_id: w.passengers[0]!.id, amount: 8000 }]),
      "BDT_PASSENGER_WAITLISTED",
    );
  });

  it("alerte WhatsApp mise en file seulement si activée, sans aucun code", async () => {
    const { booking, pid } = await single();
    await db.pay(agent, booking, [{ passenger_id: pid, amount: 8000 }]);
    expect(await db.query(`select 1 from public.outbound_messages`)).toHaveLength(0);
    await db.rpc(owner, "admin_update_private_settings", {
      p_payload: { admin_whatsapp_phone: "771112233", whatsapp_alerts_enabled: true },
    });
    const b = await single();
    await db.pay(agent, b.booking, [{ passenger_id: b.pid, amount: 8000 }]);
    const msgs = await db.query<{
      to_phone: string;
      params: string[];
      status: string;
      template: string;
    }>(`select to_phone, params, status, template from public.outbound_messages`);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({
      to_phone: "771112233",
      status: "queued",
      template: "admin_alert",
    });
    expect(msgs[0]!.params[0]).toBe("Paiement intégral confirmé");
    expect(msgs[0]!.params[1]).not.toMatch(/\n/);
    expect(await db.rpc(SERVICE, "system_has_due_messages")).toBe(true);
    await db.rpc(owner, "admin_update_private_settings", {
      p_payload: { whatsapp_alerts_enabled: false },
    });
    await db.query(`delete from public.outbound_messages`);
  });
});
