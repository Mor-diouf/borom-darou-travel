/**
 * Règles garanties par les tables elles-mêmes, quelles que soient les fonctions
 * qui écrivent, et données de départ (ARCHITECTURE V1.4).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { expectCheck, expectDuplicate, TestDb } from "./harness";

let db: TestDb;
beforeAll(async () => {
  db = await TestDb.create();
});
afterAll(() => db.close());

describe("lien de paiement d'une caravane", () => {
  it("obligatoire pour publier, facultatif pour un brouillon", async () => {
    await expectCheck(db.trip({ paymentUrl: null }), "trips_published_needs_payment_url");
    const brouillon = await db.trip({ paymentUrl: null, published: false });
    await expectCheck(
      db.query(`update public.trips set is_published = true where id = $1`, [brouillon]),
      "trips_published_needs_payment_url",
    );
  });

  it("une adresse https, rien d'autre", async () => {
    for (const url of ["", "http://pay.wave.com/m/x", "javascript:alert(1)", "77 123 45 67"]) {
      await expectCheck(db.trip({ paymentUrl: url }), "payment_url");
    }
  });

  it("chaque caravane a le sien", async () => {
    const a = await db.trip({ paymentUrl: "https://example.com/a" });
    const b = await db.trip({ paymentUrl: "https://example.com/b" });
    const liens = await db.query<{ payment_url: string }>(
      `select payment_url from public.trips where id = any($1) order by payment_url`,
      [[a, b]],
    );
    expect(liens.map((l) => l.payment_url)).toEqual([
      "https://example.com/a",
      "https://example.com/b",
    ]);
  });
});

describe("voyages", () => {
  it("un même bus ne part pas deux fois à la même heure, sauf si l'autre est à la corbeille", async () => {
    const id = await db.trip({ bus: "Bus 7" });
    const copier = () =>
      db.query(
        `insert into public.trips (bus_label, origin, departure_at, boarding_time,
           registration_closes_at, capacity)
         select ' BUS 7 ', origin, departure_at, boarding_time, registration_closes_at, 10
         from public.trips where id = $1`,
        [id],
      );
    await expectDuplicate(copier());
    await db.query(`update public.trips set deleted_at = now() where id = $1`, [id]);
    await copier();
  });

  it("les inscriptions ferment avant le départ", async () => {
    await expectCheck(db.trip({ closesHoursBefore: 0 }), "trips_closes_before_departure");
  });
});

describe("passagers", () => {
  const modifier = (id: string, colonnes: string) =>
    db.query(`update public.passengers set ${colonnes} where id = $1`, [id]);

  it("validé = acompte versé et date connue ; embarqué = validé", async () => {
    const { passenger } = await db.passenger(await db.trip());
    await expectCheck(modifier(passenger, `state = 'confirmed'`), "passengers_confirmed_is_paid");
    await expectCheck(modifier(passenger, `boarded_at = now()`), "passengers_boarded_is_confirmed");
    await expectCheck(modifier(passenger, `state = 'cancelled'`), "passengers_cancelled_has_date");
    await modifier(passenger, `state = 'confirmed', paid_amount = 1500, confirmed_at = now()`);
    await modifier(passenger, `boarded_at = now()`);
  });

  it("un arrêt appartient forcément au voyage du passager", async () => {
    const { passenger } = await db.passenger(await db.trip());
    const autre = await db.trip();
    await expect(modifier(passenger, `trip_id = '${autre}'`)).rejects.toThrow(/passengers_/);
  });

  it("deux passagers validés n'ont pas le même numéro de place", async () => {
    const trip = await db.trip();
    await db.passenger(trip, { state: "confirmed", seat: 12 });
    await db.passenger(trip, { state: "refused", seat: 12 });
    await expectDuplicate(db.passenger(trip, { state: "confirmed", seat: 12 }));
    await db.passenger(await db.trip(), { state: "confirmed", seat: 12 });
  });
});

describe("réservations", () => {
  it("référence de paiement facultative et jamais unique ; request_id unique", async () => {
    const trip = await db.trip();
    const a = (await db.passenger(trip)).booking;
    const b = (await db.passenger(trip)).booking;
    await db.query(`update public.bookings set payment_reference = 'T123' where id = any($1)`, [
      [a, b],
    ]);
    const memeDemande = (id: string) =>
      db.query(
        `update public.bookings set request_id = '00000000-0000-4000-8000-000000000001' where id = $1`,
        [id],
      );
    await memeDemande(a);
    await expectDuplicate(memeDemande(b));
  });
});

describe("messages et appareils", () => {
  it("une nouvelle réservation s'adresse aux admins, le reste à l'étudiant", async () => {
    const { booking } = await db.passenger(await db.trip());
    const r = await db.query(
      `insert into public.outbound_messages (channel, kind, booking_id, body)
       values ('push', 'new_booking', $1, 'x'), ('push', 'booking_validated', $1, 'x')
       returning kind, to_admins, status`,
      [booking],
    );
    expect(r).toEqual([
      { kind: "new_booking", to_admins: true, status: "queued" },
      { kind: "booking_validated", to_admins: false, status: "queued" },
    ]);
  });

  it("un appareil est lié à une réservation ou à un admin, jamais aux deux ni à aucun", async () => {
    const { booking } = await db.passenger(await db.trip());
    const { uid } = await db.account("owner");
    const lier = (b: string | null, a: string | null) =>
      db.query(
        `insert into private.device_tokens (token, platform, booking_id, admin_id)
         values ('jeton-de-test', 'android', $1, $2)`,
        [b, a],
      );
    await lier(booking, null);
    await lier(null, uid);
    await expectCheck(lier(booking, uid), "device_tokens_one_owner");
    await expectCheck(lier(null, null), "device_tokens_one_owner");
    await expectDuplicate(lier(booking, null));
  });
});

describe("journal", () => {
  it("garde l'avant et l'après, le libellé et l'acteur, sans l'empreinte du code", async () => {
    const { booking, passenger } = await db.passenger(await db.trip());
    await db.pg.transaction(async (tx) => {
      await tx.query(`select private.begin_action('Réservation refusée', 'admin')`);
      await tx.query(`update public.passengers set state = 'refused' where id = $1`, [passenger]);
    });
    const ligne = await db.one(
      `select action, actor_kind, op, old_row ->> 'state' as avant, new_row ->> 'state' as apres
       from audit.log where table_name = 'passengers' and row_pk = $1 and op = 'UPDATE'`,
      [passenger],
    );
    expect(ligne).toEqual({
      action: "Réservation refusée",
      actor_kind: "admin",
      op: "UPDATE",
      avant: "pending",
      apres: "refused",
    });
    const { copie } = await db.one<{ copie: string }>(
      `select new_row::text as copie from audit.log where table_name = 'bookings' and row_pk = $1`,
      [booking],
    );
    expect(copie).toContain("Awa Diop");
    expect(copie).not.toMatch(/code_hash|empreinte-secrete/);
  });

  it("n'enregistre pas une mise à jour qui ne change rien", async () => {
    const compter = () =>
      db.one(`select count(*)::int as n from audit.log where table_name = 'route_templates'`);
    const avant = await compter();
    await db.query(
      `update public.route_templates set default_boarding_time = default_boarding_time`,
    );
    expect(await compter()).toEqual(avant);
  });
});

describe("itinéraires de départ", () => {
  const arrets = (origin: string) =>
    db.query<{ name: string; fare: number }>(
      `select name, fare from public.route_template_stops where origin = $1 order by position`,
      [origin],
    );

  it("16 arrêts par sens, le retour étant l'aller à l'envers, aux mêmes tarifs", async () => {
    const aller = await arrets("Ziguinchor");
    expect(aller).toHaveLength(16);
    expect(await arrets("Dakar")).toEqual([...aller].reverse());
    expect(aller.map((s) => s.fare)).toEqual([...Array(7).fill(8000), ...Array(9).fill(8500)]);
    expect([aller[0]!.name, aller[15]!.name]).toEqual(["Poste Keur Ayib", "Dakar"]);
  });

  it("heures d'embarquement par défaut", async () => {
    const r = await db.query(
      `select origin, to_char(default_boarding_time, 'HH24:MI') as heure
       from public.route_templates order by origin`,
    );
    expect(r).toEqual([
      { origin: "Ziguinchor", heure: "17:30" },
      { origin: "Dakar", heure: "15:30" },
    ]);
  });
});
