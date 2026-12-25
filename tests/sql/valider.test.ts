/** Valider, refuser, annuler, rembourser, retirer une validation. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { groupe } from "../payload";
import { ANON, expectRefused, TestDb, type Actor } from "./harness";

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
const tel = () => String(780000000 + ++n);

const valider = (booking: string, passagers: string[] | null = null) =>
  db.rpc(agent, "admin_validate", { p_booking_id: booking, p_passenger_ids: passagers });
const refuser = (bookings: string[], motif: string | null = null) =>
  db.rpc(agent, "admin_refuse", { p_booking_ids: bookings, p_reason: motif });

/** Prévenir l'étudiant sur son téléphone : sans appareil, aucun message n'est mis en file. */
const inscrireAppareil = (session: string) =>
  db.rpc(ANON, "passenger_register_device", {
    p_session: session,
    p_device_token: "telephone-etudiant",
    p_platform: "android",
  });

describe("valider", () => {
  it("en attente : tarif entier enregistré, étudiant prévenu une seule fois", async () => {
    const r = await db.reserveOk(await db.trip(), groupe(2, tel()));
    await inscrireAppareil(r.session);
    expect(await valider(r.booking_id)).toEqual({ validated: 2, already: false });
    expect(await valider(r.booking_id)).toEqual({ validated: 0, already: true });
    expect(await db.statuses(r.booking_id)).toEqual(["confirmed", "confirmed"]);
    const p = await db.query(
      `select paid_amount, confirmed_by from public.passengers where booking_id = $1`,
      [r.booking_id],
    );
    expect(p).toEqual(Array(2).fill({ paid_amount: 8000, confirmed_by: agent.uid }));
    expect(await db.messages(r.booking_id)).toEqual([
      {
        channel: "push",
        kind: "booking_validated",
        body: "Votre réservation est validée ! Votre billet est prêt.",
      },
    ]);
  });

  it("acompte : le choix de l'étudiant par défaut, corrigé par ce qui est vraiment reçu", async () => {
    const t = await db.trip();
    const verse = async (choix: boolean, recu: boolean | null) => {
      const r = await db.reserveOk(t, groupe(2, tel()));
      await db.rpc(ANON, "passenger_choose_payment", {
        p_session: r.session,
        p_booking_id: r.booking_id,
        p_deposit: choix,
      });
      await db.rpc(agent, "admin_validate", { p_booking_id: r.booking_id, p_deposit: recu });
      const lignes = await db.query<{ paid_amount: number }>(
        `select paid_amount from public.passengers where booking_id = $1`,
        [r.booking_id],
      );
      return lignes.map((l) => l.paid_amount);
    };
    expect(await verse(true, null)).toEqual([1500, 1500]);
    expect(await verse(true, false)).toEqual([8000, 8000]);
    expect(await verse(false, true)).toEqual([1500, 1500]);
  });

  it("expirée, s'il reste des places (4)", async () => {
    const t = await db.trip({ capacity: 2 });
    const r = await db.reserveOk(t, groupe(2, tel()));
    await db.expire(r.booking_id);
    expect(await db.freeSeats(t)).toBe(2);
    await valider(r.booking_id);
    expect(await db.statuses(r.booking_id)).toEqual(["confirmed", "confirmed"]);
    expect(await db.freeSeats(t)).toBe(0);
  });

  it("expirée, bus rempli entre-temps : refus, elle reste expirée (5)", async () => {
    const t = await db.trip({ capacity: 2 });
    const r = await db.reserveOk(t, groupe(2, tel()));
    await db.expire(r.booking_id);
    await db.reserveOk(t, groupe(2, tel()));
    await expectRefused(valider(r.booking_id), "BDT_BUS_FULL", { free_seats: 0 });
    expect(await db.statuses(r.booking_id)).toEqual(["expired", "expired"]);
  });

  it("groupe de 3 expiré, 2 places : tout est refusé, puis une partie passe (6)", async () => {
    const t = await db.trip({ capacity: 3 });
    const r = await db.reserveOk(t, groupe(3, tel()));
    await db.expire(r.booking_id);
    await db.reserveOk(t, groupe(1, tel()));
    await expectRefused(valider(r.booking_id), "BDT_BUS_FULL", { free_seats: 2 });
    expect(await valider(r.booking_id, r.ids.slice(0, 2))).toEqual({
      validated: 2,
      already: false,
    });
    expect(await db.statuses(r.booking_id)).toEqual(["confirmed", "confirmed", "expired"]);
    expect(await db.freeSeats(t)).toBe(0);
  });

  it("expirée, mais l'étudiant a réservé de nouveau : pas deux places pour lui (7)", async () => {
    const t = await db.trip();
    const g = groupe(1, tel());
    const ancienne = await db.reserveOk(t, g);
    await db.expire(ancienne.booking_id);
    const nouvelle = await db.reserveOk(t, g);
    await expectRefused(valider(ancienne.booking_id), "BDT_DUPLICATE_PASSENGER");
    await valider(nouvelle.booking_id);
  });

  it("expirée : le quota de 5 est revérifié", async () => {
    const t = await db.trip();
    const num = tel();
    const ancienne = await db.reserveOk(t, groupe(3, num, "Un"));
    await db.expire(ancienne.booking_id);
    await db.reserveOk(t, groupe(3, num, "Deux"));
    await expectRefused(valider(ancienne.booking_id), "BDT_BOOKER_QUOTA");
  });

  it("annulée ou refusée : jamais (10)", async () => {
    const t = await db.trip();
    const [a, b] = [
      await db.reserveOk(t, groupe(1, tel())),
      await db.reserveOk(t, groupe(1, tel())),
    ];
    await db.rpc(ANON, "passenger_cancel", { p_session: a.session, p_booking_id: a.booking_id });
    await refuser([b.booking_id]);
    await expectRefused(valider(a.booking_id), "BDT_NOT_VALIDABLE");
    await expectRefused(valider(b.booking_id), "BDT_NOT_VALIDABLE");
  });

  it("réservation inconnue, passager d'une autre réservation, voyage à la corbeille", async () => {
    const t = await db.trip();
    const [a, b] = [
      await db.reserveOk(t, groupe(1, tel())),
      await db.reserveOk(t, groupe(1, tel())),
    ];
    await expectRefused(valider(crypto.randomUUID()), "BDT_NOT_FOUND");
    await expectRefused(valider(a.booking_id, [a.ids[0]!, b.ids[0]!]), "BDT_NOT_FOUND");
    await db.query(`update public.trips set deleted_at = now() where id = $1`, [t]);
    await expectRefused(valider(a.booking_id), "BDT_TRIP_DELETED");
  });

  it("WhatsApp : seulement pour la validation, et seulement s'il est activé", async () => {
    const t = await db.trip();
    await db.query(`update public.public_settings set whatsapp_enabled = true`);
    const [a, b] = [
      await db.reserveOk(t, groupe(1, tel())),
      await db.reserveOk(t, groupe(1, tel())),
    ];
    await valider(a.booking_id);
    await refuser([b.booking_id]);
    await db.query(`update public.public_settings set whatsapp_enabled = false`);
    expect((await db.messages(a.booking_id)).map((m) => m.channel)).toEqual(["whatsapp"]);
    expect(await db.messages(b.booking_id)).toEqual([]);
  });
});

describe("refuser", () => {
  it("plusieurs réservations d'un coup : places libérées, motif visible, étudiants prévenus", async () => {
    const t = await db.trip({ capacity: 4 });
    const [a, b, validee] = [
      await db.reserveOk(t, groupe(2, tel())),
      await db.reserveOk(t, groupe(1, tel())),
      await db.reserveOk(t, groupe(1, tel())),
    ];
    await inscrireAppareil(a.session);
    await valider(validee.booking_id);
    expect(await refuser([a.booking_id, b.booking_id, validee.booking_id], " Abus ")).toEqual({
      refused: 2,
    });
    expect(await db.freeSeats(t)).toBe(3);
    expect(await db.statuses(validee.booking_id)).toEqual(["confirmed"]);
    expect(
      await db.query(`select refuse_reason from public.passengers where booking_id = $1`, [
        a.booking_id,
      ]),
    ).toEqual(Array(2).fill({ refuse_reason: "Abus" }));
    expect(await db.messages(a.booking_id)).toEqual([
      { channel: "push", kind: "booking_refused", body: "Votre réservation a été refusée." },
    ]);
    await expectRefused(refuser([validee.booking_id]), "BDT_NOT_EDITABLE");
  });
});

describe("annuler et rembourser (owner)", () => {
  it("la place se libère, le paiement reste enregistré, puis le remboursement est plafonné", async () => {
    const t = await db.trip({ capacity: 1 });
    const r = await db.reserveOk(t, groupe(1, tel()));
    const id = r.ids[0]!;
    const annuler = () =>
      db.rpc(owner, "admin_cancel_passenger", { p_passenger_id: id, p_reason: "Désistement" });
    const rembourser = (montant: number, date = new Date()) =>
      db.rpc(owner, "admin_record_refund", {
        p_passenger_id: id,
        p_amount: montant,
        p_refunded_at: date.toISOString(),
      });
    await expectRefused(annuler(), "BDT_NOT_CONFIRMED"); // en attente : on refuse, on n'annule pas
    await expectRefused(rembourser(500), "BDT_REFUND_TOO_HIGH"); // rien n'a été versé
    await valider(r.booking_id);
    await annuler();
    expect(await db.freeSeats(t)).toBe(1);
    await rembourser(6500);
    await expectRefused(rembourser(1501), "BDT_REFUND_TOO_HIGH");
    await expectRefused(rembourser(0), "BDT_INVALID_INPUT");
    await expectRefused(rembourser(1, new Date(Date.now() + 86_400_000)), "BDT_INVALID_INPUT");
    await rembourser(1500);
    expect(
      await db.one(
        `select status, paid_amount, refunded, cancel_reason from public.admin_passengers where id = $1`,
        [id],
      ),
    ).toEqual({
      status: "cancelled",
      paid_amount: 8000,
      refunded: 8000,
      cancel_reason: "Désistement",
    });
  });
});

describe("retirer une validation faite par erreur (owner)", () => {
  it("retour en attente avec un nouveau délai ; le motif est au journal", async () => {
    const t = await db.trip({ capacity: 1 });
    const r = await db.reserveOk(t, groupe(1, tel()));
    const retirer = () =>
      db.rpc(owner, "admin_void_validation", {
        p_booking_id: r.booking_id,
        p_reason: "mauvaise personne",
      });
    await expectRefused(retirer(), "BDT_NOT_CONFIRMED");
    await db.expire(r.booking_id);
    await valider(r.booking_id);
    expect(await retirer()).toEqual({ voided: 1 });
    expect(await db.statuses(r.booking_id)).toEqual(["pending"]);
    expect(await db.freeSeats(t)).toBe(0);
    const [ligne] = await db.query<{ action: string; actor_id: string }>(
      `select action, actor_id from audit.log where table_name = 'passengers' and row_pk = $1
       order by id desc limit 1`,
      [r.ids[0]],
    );
    expect(ligne).toEqual({
      action: "Validation retirée : mauvaise personne",
      actor_id: owner.uid,
    });
  });
});
