/** « Mes billets » : connexion, lecture, indices de paiement, annulation. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { MyBooking } from "@/lib/domain/booking-types";

import { groupe } from "../payload";
import { ANON, PAYMENT_URL, TestDb, type Actor, type Reply } from "./harness";

let db: TestDb;
let agent: Actor;
beforeAll(async () => {
  db = await TestDb.create();
  agent = await db.account("agent");
});
afterAll(() => db.close());

let n = 0;
const tel = () => String(760000000 + ++n);

const appel = <T = object>(nom: string, args: Record<string, unknown>) =>
  db.rpc<Reply<T>>(ANON, `passenger_${nom}`, args);
const login = (phone: string, code: string, session: string | null = null, app = false) =>
  appel<{ session: string }>("login", {
    p_phone: phone,
    p_code: code,
    p_session: session,
    p_app: app,
  });
async function fiches(session: string): Promise<MyBooking[]> {
  const r = await appel<{ bookings: MyBooking[] }>("get_bookings", { p_session: session });
  if (!r.ok) throw new Error(r.code);
  return r.bookings;
}
const annuler = (session: string, booking: string) =>
  appel("cancel", { p_session: session, p_booking_id: booking });
const code = (r: Reply<object>) => (r.ok ? "ok" : r.code);

describe("connexion", () => {
  it("numéro et code ouvrent la réservation ; la saisie du code est tolérante", async () => {
    const num = tel();
    const r = await db.reserveOk(await db.trip(), groupe(1, num));
    const saisie = ` ${r.code.toLowerCase().replace("-", " ").replaceAll("0", "o").replaceAll("1", "l")} `;
    const s = await login(num, saisie);
    expect(s.ok && (await fiches(s.session)).map((b) => b.id)).toEqual([r.booking_id]);
  });

  it("même réponse pour un numéro inconnu et un mauvais code", async () => {
    const num = tel();
    await db.reserveOk(await db.trip(), groupe(1, num));
    const mauvais = await login(num, "AAAA-AAAA");
    expect(code(mauvais)).toBe("BDT_LOGIN_FAILED");
    expect(await login(tel(), "AAAA-AAAA")).toEqual(mauvais);
  });

  it("les mauvais codes sont comptés : après 6 essais, même le bon est refusé", async () => {
    const num = tel();
    const r = await db.reserveOk(await db.trip(), groupe(1, num));
    for (let i = 0; i < 6; i++) await login(num, "AAAA-AAAA");
    expect(code(await login(num, r.code))).toBe("BDT_RATE_LIMITED");
  });

  it("se connecter ou réserver en étant connecté ajoute à la session", async () => {
    const num = tel();
    const a = await db.reserveOk(await db.trip(), groupe(1, num));
    const b = await db.reserveOk(await db.trip(), groupe(1, num), {}, a.session);
    expect(b.session).toBe(a.session);
    const autre = await db.reserveOk(await db.trip(), groupe(1, tel()));
    const s = await login(num, a.code, autre.session);
    expect(s).toEqual({ ok: true, session: autre.session });
    expect(await fiches(a.session)).toHaveLength(2);
    expect(await fiches(autre.session)).toHaveLength(2);
  });

  it("12 h sur le site, 30 jours dans l'application ; ensuite, il faut se reconnecter", async () => {
    const num = tel();
    const r = await db.reserveOk(await db.trip(), groupe(1, num));
    const heures = async (jeton: string) =>
      (
        await db.one<{ h: number }>(
          `select round(extract(epoch from expires_at - now()) / 3600)::int as h
           from private.passenger_sessions where token_hash = private.sha256_hex($1)`,
          [jeton],
        )
      ).h;
    const app = await login(num, r.code, null, true);
    expect(await heures(r.session)).toBe(12);
    expect(app.ok && (await heures(app.session))).toBe(720);

    await db.query(`update private.passenger_sessions set expires_at = now()`);
    expect(code(await appel("get_bookings", { p_session: r.session }))).toBe("BDT_SESSION_EXPIRED");
    expect(code(await appel("get_bookings", { p_session: null }))).toBe("BDT_SESSION_EXPIRED");
  });

  it("se déconnecter ferme la session", async () => {
    const r = await db.reserveOk(await db.trip(), groupe(1, tel()));
    await appel("logout", { p_session: r.session });
    expect(code(await annuler(r.session, r.booking_id))).toBe("BDT_SESSION_EXPIRED");
  });

  it("un nouveau code donné par l'admin remplace l'ancien et ferme les sessions", async () => {
    const num = tel();
    const r = await db.reserveOk(await db.trip(), groupe(1, num));
    const neuf = await db.rpc<{ code: string }>(agent, "admin_rotate_booking_code", {
      p_booking_id: r.booking_id,
    });
    expect(code(await appel("get_bookings", { p_session: r.session }))).toBe("BDT_SESSION_EXPIRED");
    expect(code(await login(num, r.code))).toBe("BDT_LOGIN_FAILED");
    expect((await login(num, neuf.code)).ok).toBe(true);
  });
});

describe("lecture", () => {
  it("en attente : montants, heure limite et lien de paiement ; validée : plus de lien", async () => {
    const r = await db.reserveOk(await db.trip(), groupe(2, tel()));
    const [avant] = await fiches(r.session);
    expect(avant!.passengers).toHaveLength(2);
    expect(avant!.passengers[0]).toMatchObject({
      full_name: "Passager A",
      status: "pending",
      stop: "Kaolack",
      boarding_point: "ENTRE-PAVILLON ABC",
      price: 8000,
      deposit: 1500,
      dropoff_point: null,
      paid_amount: 0,
      remaining: 8000,
      trip: { payment_url: PAYMENT_URL, deleted: false, cities: ["Ziguinchor", "Mbour", "Dakar"] },
    });
    await db.rpc(agent, "admin_validate", { p_booking_id: r.booking_id });
    const [apres] = await fiches(r.session);
    expect(apres!.passengers[0]).toMatchObject({
      status: "confirmed",
      paid_amount: 8000,
      remaining: 0,
      trip: { payment_url: null },
    });
  });

  it("voyage retiré ou réservation expirée : plus de lien de paiement", async () => {
    const t = await db.trip();
    const r = await db.reserveOk(t, groupe(1, tel()));
    const lien = async () => (await fiches(r.session))[0]!.passengers[0]!.trip;
    expect((await lien()).payment_url).toBe(PAYMENT_URL);
    await db.query(`update public.trips set deleted_at = now() where id = $1`, [t]);
    expect(await lien()).toMatchObject({ payment_url: null, deleted: true });
    await db.query(`update public.trips set deleted_at = null where id = $1`, [t]);
    await db.expire(r.booking_id);
    expect((await lien()).payment_url).toBeNull();
  });

  it("ne renvoie jamais l'empreinte du code", async () => {
    const r = await db.reserveOk(await db.trip(), groupe(1, tel()));
    expect(JSON.stringify(await fiches(r.session))).not.toMatch(/hash|\$2a\$/);
  });
});

describe("choisir : tout payer, ou un acompte", () => {
  const choisir = (session: string, booking: string, p_deposit: boolean | null) =>
    appel("choose_payment", { p_session: session, p_booking_id: booking, p_deposit });

  it("tout par défaut ; le choix change tant que la réservation est en attente", async () => {
    const r = await db.reserveOk(await db.trip(), groupe(2, tel()));
    const choix = async () => (await fiches(r.session))[0]!.pay_deposit;
    expect(await choix()).toBe(false);
    expect(await choisir(r.session, r.booking_id, true)).toEqual({ ok: true });
    expect(await choix()).toBe(true);
    await choisir(r.session, r.booking_id, false);
    expect(await choix()).toBe(false);
    await choisir(r.session, r.booking_id, true);
    // Rien n'est validé par ce choix.
    expect(await db.statuses(r.booking_id)).toEqual(["pending", "pending"]);
    await db.rpc(agent, "admin_validate", { p_booking_id: r.booking_id });
    expect(code(await choisir(r.session, r.booking_id, false))).toBe("BDT_NOT_EDITABLE");
  });

  it("seulement pour ses propres réservations", async () => {
    const t = await db.trip();
    const [a, b] = [
      await db.reserveOk(t, groupe(1, tel())),
      await db.reserveOk(t, groupe(1, tel())),
    ];
    expect(code(await choisir(b.session, a.booking_id, true))).toBe("BDT_NOT_FOUND");
    expect((await fiches(a.session))[0]!.pay_deposit).toBe(false);
  });

  it("l'acompte est celui du jour de la réservation, sans dépasser le tarif", async () => {
    const t = await db.trip();
    const avant = await db.reserveOk(t, groupe(1, tel()));
    await db.query(`update public.public_settings set deposit_amount = 9000`);
    const apres = await db.reserveOk(t, groupe(1, tel()));
    await db.query(`update public.public_settings set deposit_amount = 1500`);
    expect(apres).toMatchObject({ total: 8000, deposit_total: 8000 });
    expect((await fiches(avant.session))[0]!.passengers[0]!.deposit).toBe(1500);
    expect((await fiches(apres.session))[0]!.passengers[0]!.deposit).toBe(8000);
  });
});

describe("indices de paiement", () => {
  const noter = (session: string, booking: string, o: Record<string, unknown> = {}) =>
    appel("update_payment_info", {
      p_session: session,
      p_booking_id: booking,
      p_payer_phone: "781234567",
      p_reference: "REF-1",
      ...o,
    });

  it("facultatifs, effaçables, et la même référence peut servir deux fois", async () => {
    const t = await db.trip();
    const [a, b] = [
      await db.reserveOk(t, groupe(1, tel())),
      await db.reserveOk(t, groupe(1, tel())),
    ];
    expect(await noter(a.session, a.booking_id)).toEqual({ ok: true });
    expect(await noter(b.session, b.booking_id, { p_reference: " ref-1 " })).toEqual({ ok: true });
    const lire = () =>
      db.query(
        `select payment_reference, reference_reused from public.admin_passengers
         where trip_id = $1 order by created_at`,
        [t],
      );
    expect(await lire()).toEqual([
      { payment_reference: "REF-1", reference_reused: true },
      { payment_reference: "ref-1", reference_reused: true },
    ]);
    await noter(b.session, b.booking_id, { p_payer_phone: " ", p_reference: "" });
    expect(await lire()).toEqual([
      { payment_reference: "REF-1", reference_reused: false },
      { payment_reference: null, reference_reused: false },
    ]);
  });

  it("possibles après l'expiration, plus après la validation", async () => {
    const r = await db.reserveOk(await db.trip(), groupe(1, tel()));
    await db.expire(r.booking_id);
    expect(code(await noter(r.session, r.booking_id))).toBe("ok");
    expect(code(await noter(r.session, r.booking_id, { p_payer_phone: "123" }))).toBe(
      "BDT_INVALID_PHONE",
    );
    await db.rpc(agent, "admin_validate", { p_booking_id: r.booking_id });
    expect(code(await noter(r.session, r.booking_id))).toBe("BDT_NOT_EDITABLE");
  });

  it("20 envois par 10 minutes au plus", async () => {
    const r = await db.reserveOk(await db.trip(), groupe(1, tel()));
    for (let i = 0; i < 20; i++) await noter(r.session, r.booking_id);
    expect(code(await noter(r.session, r.booking_id))).toBe("BDT_RATE_LIMITED");
  });
});

describe("« Annuler ma demande »", () => {
  it("libère les places et permet de réserver de nouveau (8)", async () => {
    const t = await db.trip({ capacity: 2 });
    const g = groupe(2, tel());
    const r = await db.reserveOk(t, g);
    expect(await annuler(r.session, r.booking_id)).toEqual({ ok: true });
    expect(await db.statuses(r.booking_id)).toEqual(["cancelled", "cancelled"]);
    expect(await db.freeSeats(t)).toBe(2);
    expect((await db.reserve(t, g)).ok).toBe(true);
    expect(code(await annuler(r.session, r.booking_id))).toBe("BDT_NOT_EDITABLE");
  });

  it("impossible une fois la réservation validée : le billet reste intact (9)", async () => {
    const r = await db.reserveOk(await db.trip(), groupe(1, tel()));
    await db.rpc(agent, "admin_validate", { p_booking_id: r.booking_id });
    expect(code(await annuler(r.session, r.booking_id))).toBe("BDT_ALREADY_CONFIRMED");
    expect(await db.statuses(r.booking_id)).toEqual(["confirmed"]);
  });

  it("expirée : non annulable, l'organisateur peut encore la valider", async () => {
    const r = await db.reserveOk(await db.trip(), groupe(1, tel()));
    await db.expire(r.booking_id);
    expect(code(await annuler(r.session, r.booking_id))).toBe("BDT_NOT_EDITABLE");
    expect(await db.statuses(r.booking_id)).toEqual(["expired"]);
  });

  it("un étudiant n'agit pas sur la réservation d'un autre", async () => {
    const t = await db.trip();
    const [a, b] = [
      await db.reserveOk(t, groupe(1, tel())),
      await db.reserveOk(t, groupe(1, tel())),
    ];
    expect(code(await annuler(a.session, b.booking_id))).toBe("BDT_NOT_FOUND");
    expect(
      code(
        await appel("update_payment_info", {
          p_session: a.session,
          p_booking_id: b.booking_id,
          p_payer_phone: null,
          p_reference: null,
        }),
      ),
    ).toBe("BDT_NOT_FOUND");
    expect(await db.statuses(b.booking_id)).toEqual(["pending"]);
  });
});

it("téléphone à prévenir : lié aux réservations de la session, 5 au plus", async () => {
  const r = await db.reserveOk(await db.trip(), groupe(1, tel()));
  const inscrire = (jeton: string) =>
    appel("register_device", {
      p_session: r.session,
      p_device_token: jeton,
      p_platform: "android",
    });
  for (let i = 1; i <= 7; i++) await inscrire(`appareil-numero-${i}`);
  await inscrire("appareil-numero-7");
  const jetons = await db.query<{ token: string }>(
    `select token from private.device_tokens where booking_id = $1 order by id`,
    [r.booking_id],
  );
  expect(jetons.map((j) => j.token.at(-1))).toEqual(["3", "4", "5", "6", "7"]);
  expect(code(await inscrire("court"))).toBe("BDT_INVALID_INPUT");
});
