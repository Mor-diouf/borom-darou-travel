/**
 * passenger_reserve : places, contrôles, expiration, message à l'organisateur.
 * Les numéros entre parenthèses renvoient au tableau d'ARCHITECTURE V1.12.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { PublicTripDetail } from "@/lib/domain/public-types";

import { groupe, reservePayload } from "../payload";
import { ANON, PAYMENT_URL, TestDb } from "./harness";

let db: TestDb;
beforeAll(async () => {
  db = await TestDb.create();
});
afterAll(() => db.close());

let n = 0;
/** Un nouveau numéro à chaque appel. */
const tel = () => String(770000000 + ++n);

const refus = (code: string, details: Record<string, unknown> | null = null) => ({
  ok: false,
  code,
  details,
});

describe("places", () => {
  it("groupe plus grand que les places restantes : refusé en entier, rien n'est créé (1)", async () => {
    const t = await db.trip({ capacity: 3 });
    await db.reserveOk(t, groupe(2, tel()));
    expect(await db.reserve(t, groupe(2, tel()))).toEqual(refus("BDT_BUS_FULL", { free_seats: 1 }));
    expect(await db.query(`select id from public.bookings where trip_id = $1`, [t])).toHaveLength(
      1,
    );
    expect(await db.freeSeats(t)).toBe(1);
  });

  it("bus complet (2)", async () => {
    const t = await db.trip({ capacity: 3 });
    await db.reserveOk(t, groupe(3, tel()));
    expect(await db.reserve(t, groupe(1, tel()))).toEqual(refus("BDT_BUS_FULL", { free_seats: 0 }));
  });

  it("à l'expiration, les places se libèrent sans aucune écriture (3)", async () => {
    const t = await db.trip({ capacity: 2 });
    const a = await db.reserveOk(t, groupe(2, tel()));
    expect(await db.freeSeats(t)).toBe(0);
    await db.expire(a.booking_id);
    expect(await db.freeSeats(t)).toBe(2);
    await db.reserveOk(t, groupe(2, tel()));
    expect(await db.freeSeats(t)).toBe(0);
  });
});

describe("heure limite", () => {
  const heures = async (booking: string) =>
    (
      await db.one<{ h: number }>(
        `select round(extract(epoch from min(expires_at) - now()) / 3600, 1)::float as h
         from public.passengers where booking_id = $1`,
        [booking],
      )
    ).h;

  it("4 heures, sans jamais dépasser l'heure du départ (14)", async () => {
    const loin = await db.reserveOk(await db.trip(), groupe(1, tel()));
    expect(await heures(loin.booking_id)).toBe(4);

    const proche = await db.trip({ inHours: 2 });
    const r = await db.reserveOk(proche, groupe(1, tel()));
    const { departure_at } = await db.one<{ departure_at: Date }>(
      `select departure_at from public.trips where id = $1`,
      [proche],
    );
    expect(new Date(r.expires_at)).toEqual(departure_at);
  });

  it("un nouveau délai ne vaut que pour les réservations suivantes (15)", async () => {
    const t = await db.trip();
    const avant = await db.reserveOk(t, groupe(1, tel()));
    await db.query(`update public.public_settings set booking_expiry_hours = 2`);
    const apres = await db.reserveOk(t, groupe(1, tel()));
    await db.query(`update public.public_settings set booking_expiry_hours = 4`);
    expect(await heures(avant.booking_id)).toBe(4);
    expect(await heures(apres.booking_id)).toBe(2);
  });
});

describe("message à l'organisateur (17)", () => {
  it("un seul message, sans nom, téléphone ni code", async () => {
    const owner = await db.account("owner");
    await db.rpc(owner, "admin_register_device", {
      p_device_token: "telephone-de-test",
      p_platform: "android",
    });
    const t = await db.trip({ bus: "Bus 1" });
    await db.query(
      `update public.trips set departure_at = '2027-01-02 19:30+00',
         registration_closes_at = '2027-01-02 18:30+00' where id = $1`,
      [t],
    );
    const r = await db.reserveOk(t, groupe(2, tel(), "Awa"));
    expect(await db.messages(r.booking_id)).toEqual([
      {
        channel: "push",
        kind: "new_booking",
        body: "Nouvelle réservation · 2 passagers · 16 000 F · Bus 1 · UASZ · 2 janvier",
      },
    ]);
  });
});

describe("réponse", () => {
  it("renvoie le code, le total du groupe et le lien de paiement de CETTE caravane", async () => {
    const t = await db.trip({ paymentUrl: "https://example.com/bus-a" });
    const r = await db.reserveOk(t, groupe(5, tel()));
    expect(r).toMatchObject({ total: 5 * 8000, payment_url: "https://example.com/bus-a" });
    expect(r.code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(r.session).toMatch(/^[0-9a-f]{64}$/);
    const { payment_url } = await db.reserveOk(await db.trip(), groupe(1, tel()));
    expect(payment_url).toBe(PAYMENT_URL);
  });

  it("ni le code ni le jeton ne sont enregistrés en clair", async () => {
    const r = await db.reserveOk(await db.trip(), groupe(1, tel()));
    const tout = JSON.stringify([
      await db.query(`select * from public.bookings`),
      await db.query(`select * from private.passenger_sessions`),
      await db.query(`select * from audit.log`),
    ]);
    expect(tout).not.toContain(r.code);
    expect(tout).not.toContain(r.code.replace("-", ""));
    expect(tout).not.toContain(r.session);
  });

  it("la même demande envoyée deux fois : une seule réservation, avec un code neuf", async () => {
    const t = await db.trip({ capacity: 2 });
    const fiche = await db.rpc<PublicTripDetail>(ANON, "get_public_trip", {
      p_trip_ref: t,
    });
    const p_payload = reservePayload(fiche, groupe(2, tel()));
    type R = { ok: boolean; booking_id: string; code: string; session: string };
    const a = await db.rpc<R>(ANON, "passenger_reserve", { p_payload });
    const b = await db.rpc<R>(ANON, "passenger_reserve", { p_payload });
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect(b.booking_id).toBe(a.booking_id);
    expect(b.code).not.toBe(a.code);
    expect(await db.query(`select id from public.passengers where trip_id = $1`, [t])).toHaveLength(
      2,
    );
    // Le nouveau code marche, l'ancien non.
    const ouvrir = (code: string) =>
      db.rpc<R>(ANON, "passenger_login", { p_phone: p_payload.booker_phone, p_code: code });
    expect((await ouvrir(a.code)).ok).toBe(false);
    expect((await ouvrir(b.code)).ok).toBe(true);
  });
});

describe("contrôles", () => {
  it("refuse une demande incomplète ou truquée", async () => {
    const t = await db.trip({ direction: "to_campus" });
    const autre = await db.trip({ direction: "to_campus" });
    const tester = async (extra: Record<string, unknown>, taille = 1) =>
      (await db.reserve(t, groupe(taille, tel()), extra)) as { code?: string };
    const fiche = await db.rpc<PublicTripDetail>(ANON, "get_public_trip", {
      p_trip_ref: t,
    });
    const passager = (o: Record<string, unknown>) => {
      const p = reservePayload(fiche, groupe(1, "771112233"));
      return {
        booker_phone: "771112233",
        booker_name: p.booker_name,
        passengers: [{ ...p.passengers[0], ...o }],
      };
    };
    const idAutre = (
      await db.one<{ id: string }>(`select id from public.trip_stops where trip_id = $1 limit 1`, [
        autre,
      ])
    ).id;
    const pointDakar = fiche.boarding_points.find((b) => b.name === "Sédiment")!.id;

    const cas: [string, Record<string, unknown>, string, number?][] = [
      ["robot (champ piège rempli)", { website: "http://spam" }, "BDT_INVALID_INPUT"],
      ["sans identifiant de demande", { request_id: null }, "BDT_INVALID_INPUT"],
      ["identifiant mal formé", { trip_id: "abc" }, "BDT_INVALID_INPUT"],
      ["passagers absents", { passengers: null }, "BDT_INVALID_INPUT"],
      ["aucun passager", { passengers: [] }, "BDT_TOO_MANY_PASSENGERS"],
      ["conditions refusées", { accept: false }, "BDT_TERMS_REQUIRED"],
      ["texte des conditions absent", { terms_text: " " }, "BDT_TERMS_REQUIRED"],
      ["groupe sans accord collectif", { collective_consent: false }, "BDT_COLLECTIVE_CONSENT", 2],
      ["autre réservataire", { booker_name: "Quelqu'un" }, "BDT_FIRST_PASSENGER_MISMATCH"],
      ["voyage inconnu", { trip_id: crypto.randomUUID() }, "BDT_NOT_FOUND"],
      ["téléphone", passager({ phone: "77 123" }), "BDT_INVALID_PHONE"],
      ["nom", passager({ full_name: " x " }), "BDT_INVALID_NAME"],
      ["arrêt d'un autre voyage", passager({ stop_id: idAutre }), "BDT_STOP_UNAVAILABLE"],
      [
        "point d'un autre arrêt",
        passager({ boarding_point_id: pointDakar }),
        "BDT_INVALID_BOARDING_POINT",
      ],
      [
        "point de descente à l'aller",
        passager({ dropoff_point_id: pointDakar }),
        "BDT_INVALID_BOARDING_POINT",
      ],
      ["tarif non numérique", passager({ fare: "gratuit" }), "BDT_INVALID_INPUT"],
    ];
    for (const [nom, extra, code, taille] of cas) {
      expect((await tester(extra, taille)).code, nom).toBe(code);
    }
    expect(await db.query(`select id from public.bookings where trip_id = $1`, [t])).toEqual([]);
  });

  it("tarif modifié entre-temps : l'étudiant voit l'ancien et le nouveau", async () => {
    const t = await db.trip();
    const fiche = await db.rpc<PublicTripDetail>(ANON, "get_public_trip", {
      p_trip_ref: t,
    });
    const p_payload = reservePayload(fiche, groupe(1, tel()));
    await db.query(`update public.trip_stops set fare = 9000 where trip_id = $1`, [t]);
    expect(await db.rpc(ANON, "passenger_reserve", { p_payload })).toEqual(
      refus("BDT_FARE_CHANGED", { stop: "Kaolack", old_fare: 8000, new_fare: 9000 }),
    );
  });

  it("aller : on monte au point choisi, à son tarif", async () => {
    const t = await db.trip({ direction: "to_campus" });
    await db.query(
      `update public.boarding_points set fare = 7500 where trip_id = $1 and name = 'Diamniadio'`,
      [t],
    );
    const r = await db.reserveOk(t, [
      { nom: "Awa Diop", tel: tel(), arret: "Dakar", point: "Sédiment" },
      { nom: "Modou Fall", tel: tel(), arret: "Mbour", point: "Pamecas" },
      { nom: "Fatou Sow", tel: tel(), arret: "Fatick" },
      { nom: "Ali Ba", tel: tel(), arret: "Dakar", point: "Diamniadio" },
    ]);
    const points = await db.query<{ boarding_point: string; price: number }>(
      `select boarding_point, price from public.admin_passengers where booking_id = $1
       order by created_at`,
      [r.booking_id],
    );
    expect(points).toEqual([
      { boarding_point: "Sédiment", price: 8500 },
      { boarding_point: "Pamecas", price: 8500 },
      { boarding_point: "Fatick", price: 8000 },
      { boarding_point: "Diamniadio", price: 7500 },
    ]);
    expect(r.total).toBe(8500 + 8500 + 8000 + 7500);
  });

  it("retour : on descend à un lieu précis, obligatoire si l'arrêt en a", async () => {
    const t = await db.trip();
    const r = await db.reserveOk(t, [
      { nom: "Awa Diop", tel: tel(), arret: "Dakar", point: "Sédiment" },
      { nom: "Modou Fall", tel: tel() },
    ]);
    expect(
      await db.query(
        `select boarding_point, dropoff_point from public.admin_passengers where booking_id = $1
         order by created_at`,
        [r.booking_id],
      ),
    ).toEqual([
      { boarding_point: "ENTRE-PAVILLON ABC", dropoff_point: "Sédiment" },
      { boarding_point: "ENTRE-PAVILLON ABC", dropoff_point: null },
    ]);

    const fiche = await db.rpc<PublicTripDetail>(ANON, "get_public_trip", { p_trip_ref: t });
    const p_payload = reservePayload(fiche, [{ nom: "Ali Ba", tel: tel(), arret: "Dakar" }]);
    const avec = (o: object) => ({
      p_payload: { ...p_payload, passengers: [{ ...p_payload.passengers[0], ...o }] },
    });
    expect(await db.rpc(ANON, "passenger_reserve", avec({ dropoff_point_id: null }))).toEqual(
      refus("BDT_INVALID_BOARDING_POINT"),
    );
    // On monte à l'université, pas à Dakar.
    expect(
      await db.rpc(
        ANON,
        "passenger_reserve",
        avec({ boarding_point_id: p_payload.passengers[0]!.dropoff_point_id }),
      ),
    ).toEqual(refus("BDT_INVALID_BOARDING_POINT"));
  });

  it("voyage fermé, en brouillon ou à la corbeille", async () => {
    const t = await db.trip();
    const fiche = await db.rpc<PublicTripDetail>(ANON, "get_public_trip", {
      p_trip_ref: t,
    });
    const essai = async (sql: string) => {
      await db.query(`update public.trips set ${sql} where id = $1`, [t]);
      const r = await db.rpc<{ code?: string }>(ANON, "passenger_reserve", {
        p_payload: reservePayload(fiche, groupe(1, tel())),
      });
      return r.code;
    };
    expect(await essai(`registration_closes_at = now() - interval '1 minute'`)).toBe(
      "BDT_TRIP_CLOSED",
    );
    expect(
      await essai(`registration_closes_at = now() + interval '1 hour', is_published = false`),
    ).toBe("BDT_TRIP_CLOSED");
    expect(await essai(`deleted_at = now()`)).toBe("BDT_TRIP_DELETED");
  });
});

describe("quota et doublons, tous bus du même départ confondus", () => {
  it("la même personne ne s'inscrit pas deux fois, même en changeant la casse ou de bus", async () => {
    const [a, b] = [await db.trip({ bus: "Bus 1" }), await db.trip({ bus: "Bus 2" })];
    await db.query(
      `update public.trips t set departure_at = o.departure_at from public.trips o
       where t.id = $1 and o.id = $2`,
      [b, a],
    );
    const t = tel();
    const r = await db.reserveOk(a, [{ nom: "Awa Diop", tel: t }]);
    const encore = () => db.reserve(b, [{ nom: "  AWA   diop ", tel: t }]);
    expect(await encore()).toEqual(refus("BDT_DUPLICATE_PASSENGER"));
    // Un autre départ, lui, est permis, même à la même heure sur une autre ligne.
    await db.reserveOk(await db.trip({ inHours: 100 }), [{ nom: "Awa Diop", tel: t }]);
    // Expirée : elle ne compte plus.
    await db.expire(r.booking_id);
    expect((await encore()).ok).toBe(true);
  });

  it("cinq places au plus par numéro ; refusées, annulées et expirées ne comptent plus", async () => {
    const t = await db.trip();
    const num = tel();
    await db.reserveOk(t, groupe(4, num, "Un"));
    expect(await db.reserve(t, groupe(2, num, "Deux"))).toEqual(refus("BDT_BOOKER_QUOTA"));
    const r = await db.reserveOk(t, groupe(1, num, "Trois"));
    expect(await db.reserve(t, groupe(1, num, "Quatre"))).toEqual(refus("BDT_BOOKER_QUOTA"));
    await db.query(`update public.passengers set state = 'refused' where booking_id = $1`, [
      r.booking_id,
    ]);
    expect((await db.reserve(t, groupe(1, num, "Cinq"))).ok).toBe(true);
  });

  it("une caravane mise à la corbeille ne bloque pas ses inscrits", async () => {
    const [a, b] = [await db.trip(), await db.trip()];
    await db.query(
      `update public.trips t set departure_at = o.departure_at from public.trips o
       where t.id = $1 and o.id = $2`,
      [b, a],
    );
    const p = [{ nom: "Awa Diop", tel: tel() }];
    await db.reserveOk(a, p);
    await db.query(`update public.trips set deleted_at = now() where id = $1`, [a]);
    expect((await db.reserve(b, p)).ok).toBe(true);
  });
});

describe("limites d'essais", () => {
  it("10 réservations par heure et par numéro, refus compris", async () => {
    const t = await db.trip();
    const num = tel();
    for (let i = 0; i < 10; i++) {
      expect(await db.reserve(t, groupe(1, num), { accept: false })).toEqual(
        refus("BDT_TERMS_REQUIRED"),
      );
    }
    expect(await db.reserve(t, groupe(1, num))).toEqual(refus("BDT_RATE_LIMITED"));
  });

  it("l'adresse IP vient de Cloudflare ou de la DERNIÈRE valeur, jamais de l'appelant", async () => {
    const ip = async (headers: Record<string, string>) =>
      (
        await db.one<{ ip: string | null }>(
          `select private.client_ip() as ip
           from (select set_config('request.headers', $1, false)) x`,
          [JSON.stringify(headers)],
        )
      ).ip;
    expect(await ip({ "cf-connecting-ip": "41.82.1.2", "x-forwarded-for": "1.1.1.1" })).toBe(
      "41.82.1.2",
    );
    expect(await ip({ "x-forwarded-for": "6.6.6.6, 41.82.1.2" })).toBe("41.82.1.2");
    expect(await ip({ "cf-connecting-ip": "2001:db8:1:2:aaaa::9" })).toBe("2001:db8:1:2::");
    expect(await ip({})).toBeNull();
    await db.query(`select set_config('request.headers', '', false)`);
  });

  it("les compteurs ne contiennent ni numéro ni adresse en clair", async () => {
    const num = tel();
    const t = await db.trip();
    const fiche = await db.rpc<PublicTripDetail>(ANON, "get_public_trip", {
      p_trip_ref: t,
    });
    await db.rpc(
      { role: "anon", headers: { "cf-connecting-ip": "41.82.9.9" } },
      "passenger_reserve",
      { p_payload: reservePayload(fiche, groupe(1, num)) },
    );
    const compteurs = JSON.stringify(await db.query(`select bucket from private.rate_limits`));
    expect(compteurs).toContain("reserve:ip:");
    expect(compteurs).not.toContain("41.82.9.9");
    expect(compteurs).not.toContain(num);
  });
});
