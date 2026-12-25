/**
 * Paiement Wave de bout en bout : les vraies Edge Functions (supabase/functions/),
 * la vraie base (dans PGlite) et un faux Wave. Aucun réseau, aucun argent.
 */
import { createHmac } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { handleCheckout } from "../../supabase/functions/_shared/checkout.ts";
import type { Env } from "../../supabase/functions/_shared/supabase.ts";
import { verifySignature, type WaveSession } from "../../supabase/functions/_shared/wave.ts";
import { handleWebhook } from "../../supabase/functions/_shared/webhook.ts";
import { groupe } from "../payload";
import { ANON, expectDenied, expectRefused, SERVICE, TestDb, type Actor } from "./harness";

const SECRET = "secret-du-webhook";
const env: Env = {
  SUPABASE_URL: "https://base.test",
  SUPABASE_SECRET_KEYS: `{"default":"sb_secret_test"}`,
  WAVE_API_KEY: "wave_sn_test",
  WAVE_WEBHOOK_SECRET: SECRET,
  SITE_URL: "https://site.test",
};

let db: TestDb;
let owner: Actor & { uid: string };
let agent: Actor & { uid: string };

/** Le faux Wave : ses pages de paiement, par identifiant. */
const wave = new Map<string, WaveSession & { success_url: string }>();
let waveEnPanne = false;
let baseEnPanne = false;

async function fauxFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const chemin = new URL(url).pathname;
  const corps = init.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : {};
  const entetes = init.headers as Record<string, string>;

  if (url.startsWith(env.SUPABASE_URL!)) {
    if (baseEnPanne) return new Response("panne", { status: 503 });
    expect(entetes.apikey).toBe("sb_secret_test");
    if (chemin === "/auth/v1/user") {
      const uid = entetes.Authorization?.replace("Bearer ", "");
      return uid ? Response.json({ id: uid }) : new Response("", { status: 401 });
    }
    if (chemin === "/rest/v1/admins") {
      const uid = new URL(url).searchParams.get("user_id")!.replace("eq.", "");
      return Response.json(
        await db.query(`select role from public.admins where user_id = $1 and is_active`, [uid]),
      );
    }
    const r = await db.rpc(SERVICE, chemin.replace("/rest/v1/rpc/", ""), corps);
    return new Response(r === "" || r == null ? "" : JSON.stringify(r)); // void → réponse vide
  }

  expect(entetes.Authorization).toBe("Bearer wave_sn_test");
  if (waveEnPanne) return new Response(`{"code":"internal-server-error"}`, { status: 500 });
  const [, id, action] = chemin.replace("/v1/checkout/sessions", "").split("/");
  if (id === "search") return Response.json({ result: [] });
  if (!id) {
    const s = {
      id: `cos-${wave.size + 1}`,
      amount: corps.amount as string,
      currency: corps.currency as string,
      client_reference: corps.client_reference as string,
      checkout_status: "open" as const,
      payment_status: "processing" as const,
      transaction_id: null,
      wave_launch_url: `https://pay.wave.test/${wave.size + 1}`,
      when_expires: new Date(Date.now() + 30 * 60_000).toISOString(),
      when_completed: null,
      success_url: corps.success_url as string,
    };
    wave.set(s.id, s);
    return Response.json(s);
  }
  const s = wave.get(id)!;
  if (action === "expire") s.checkout_status = "expired";
  return Response.json(s);
}

const appel = async (corps: unknown, uid?: string) => {
  const r = await handleCheckout(
    new Request("https://base.test/functions/v1/wave-checkout", {
      method: "POST",
      headers: uid ? { authorization: `Bearer ${uid}` } : {},
      body: JSON.stringify(corps),
    }),
    env,
    fauxFetch,
  );
  return (await r.json()) as Record<string, unknown>;
};
type Resa = { session: string | null; booking_id: string };
const payer = (r: Resa, extra = {}) =>
  appel({ action: "payer", session: r.session, booking_id: r.booking_id, ...extra });
const verifier = (r: Resa) =>
  appel({ action: "verifier", session: r.session, booking_id: r.booking_id });

/** L'étudiant paie sur la page Wave. */
function regler(url: unknown): WaveSession {
  const s = [...wave.values()].find((x) => x.wave_launch_url === url)!;
  return Object.assign(s, {
    checkout_status: "complete",
    payment_status: "succeeded",
    transaction_id: `T-${s.id}`,
    when_completed: new Date().toISOString(),
  });
}

const signer = (corps: string, t = Math.floor(Date.now() / 1000), secret = SECRET) =>
  `t=${t},v1=${createHmac("sha256", secret).update(`${t}${corps}`).digest("hex")}`;

/** Wave prévient le site. */
async function prevenir(data: unknown, type = "checkout.session.completed", signature?: string) {
  const corps = JSON.stringify({ id: "EV_1", type, data });
  const r = await handleWebhook(
    new Request("https://base.test/functions/v1/wave-webhook", {
      method: "POST",
      headers: { "Wave-Signature": signature ?? signer(corps) },
      body: corps,
    }),
    env,
    fauxFetch,
  );
  return r.status;
}

const paiements = (r: Resa) =>
  db.query<{ status: string; amount: number; problem: string | null }>(
    `select status, amount, problem from public.wave_payments where booking_id = $1 order by created_at`,
    [r.booking_id],
  );
const alertes = (r: Resa) =>
  db.query<{ id: string; problem: string }>(
    `select id, problem from public.admin_wave_alerts where booking_id = $1`,
    [r.booking_id],
  );

let n = 0;
const reserver = async (combien = 1, trip?: string) =>
  db.reserveOk(trip ?? (await db.trip()), groupe(combien, String(770000000 + ++n)));

beforeAll(async () => {
  db = await TestDb.create();
  [owner, agent] = [await db.account("owner"), await db.account("agent")];
  // Les messages ne sont écrits que s'il y a un appareil pour les recevoir.
  await db.rpc(agent, "admin_register_device", { p_device_token: "ordinateur", p_platform: "web" });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterAll(() => db.close());
beforeEach(async () => {
  waveEnPanne = baseEnPanne = false;
  await db.query(`update public.public_settings set wave_auto = true`);
});

describe("payer", () => {
  it("ouvre une page au montant exact, puis le paiement émet les billets", async () => {
    const r = await reserver(2);
    expect(r).toMatchObject({ total: 16000, payment_url: null });

    const p = await payer(r);
    expect(p).toEqual({ ok: true, url: expect.stringContaining("https://pay.wave.test/") });
    const s = [...wave.values()].at(-1)!;
    expect(s).toMatchObject({
      amount: "16000",
      currency: "XOF",
      success_url: `https://site.test/paiement/${r.booking_id}?retour=ok`,
    });

    expect(await prevenir(regler(p.url))).toBe(200);
    expect(await db.statuses(r.booking_id)).toEqual(["confirmed", "confirmed"]);
    expect(await paiements(r)).toEqual([{ status: "paid", amount: 16000, problem: null }]);
    const { paid } = await db.one<{ paid: number }>(
      `select sum(paid_amount)::int as paid from public.passengers where booking_id = $1`,
      [r.booking_id],
    );
    expect(paid).toBe(16000);
    expect((await db.messages(r.booking_id)).map((m) => m.body)).toEqual([
      expect.stringMatching(/^Paiement Wave reçu · 16 000 F · Bus \d+ · UASZ · /),
    ]);
    // Déjà payé : plus moyen de payer une seconde fois.
    expect(await payer(r)).toMatchObject({ ok: false, code: "BDT_ALREADY_CONFIRMED" });
  });

  it("acompte : page au montant de l'acompte, billets émis avec un reste à payer", async () => {
    const r = await reserver(2);
    const entier = await payer(r);
    await db.rpc(ANON, "passenger_choose_payment", {
      p_session: r.session,
      p_booking_id: r.booking_id,
      p_deposit: true,
    });
    const acompte = await payer(r);
    expect(acompte.url).not.toBe(entier.url);
    expect([...wave.values()].slice(-2).map((s) => [s.amount, s.checkout_status])).toEqual([
      ["16000", "expired"],
      ["3000", "open"],
    ]);
    // Changer d'avis sans rouvrir la page : c'est l'argent reçu qui compte.
    await db.rpc(ANON, "passenger_choose_payment", {
      p_session: r.session,
      p_booking_id: r.booking_id,
      p_deposit: false,
    });
    expect(await prevenir(regler(acompte.url))).toBe(200);
    expect(
      await db.query(
        `select status, paid_amount, remaining from public.admin_passengers where booking_id = $1`,
        [r.booking_id],
      ),
    ).toEqual(Array(2).fill({ status: "confirmed", paid_amount: 1500, remaining: 6500 }));
    expect(await alertes(r)).toEqual([]);
  });

  it("appuyer deux fois rouvre la même page", async () => {
    const r = await reserver();
    const [a, b] = [await payer(r), await payer(r)];
    expect(b).toEqual(a);
    expect(await paiements(r)).toHaveLength(1);
  });

  it("si le montant a changé, l'ancienne page est fermée chez Wave", async () => {
    const r = await reserver(2);
    const avant = await payer(r);
    // Un agent corrige l'arrêt d'un passager : son tarif change.
    const arret = await db.one<{ id: string; fare: number }>(
      `select s.id, s.fare from public.trip_stops s join public.bookings b on b.trip_id = s.trip_id
       where b.id = $1 and s.fare not in (0, 8000)
         and not exists (select 1 from public.boarding_points p where p.stop_id = s.id) limit 1`,
      [r.booking_id],
    );
    await db.rpc(agent, "admin_update_passenger", {
      p_passenger_id: r.ids[1],
      p_payload: { stop_id: arret.id, dropoff_point_id: null },
    });
    const apres = await payer(r);
    expect(apres.url).not.toBe(avant.url);
    const pages = [...wave.values()].slice(-2);
    expect(pages.map((s) => [s.amount, s.checkout_status])).toEqual([
      ["16000", "expired"],
      [String(8000 + arret.fare), "open"],
    ]);
  });

  it("depuis l'application, Wave revient sur la page « merci »", async () => {
    await payer(await reserver(), { app: true });
    expect([...wave.values()].at(-1)!.success_url).toBe(
      "https://site.test/paiement/merci?retour=ok",
    );
  });

  it("refuse sans la bonne session, en mode manuel, ou une fois expirée", async () => {
    const r = await reserver();
    expect(await payer({ ...r, session: "x".repeat(64) })).toMatchObject({ ok: false });
    expect(await payer({ ...r, booking_id: "abc" })).toEqual({
      ok: false,
      code: "BDT_INVALID_INPUT",
    });
    await db.query(`update public.public_settings set wave_auto = false`);
    expect(await payer(r)).toMatchObject({ code: "BDT_WAVE_OFF" });
    await db.query(`update public.public_settings set wave_auto = true`);
    await db.expire(r.booking_id);
    expect(await payer(r)).toMatchObject({ code: "BDT_BOOKING_EXPIRED" });
  });

  it("Wave en panne : message clair, et un nouvel essai fonctionne", async () => {
    const r = await reserver();
    waveEnPanne = true;
    expect(await payer(r)).toEqual({ ok: false, code: "BDT_WAVE_UNAVAILABLE" });
    waveEnPanne = false;
    expect(await payer(r)).toMatchObject({ ok: true });
    expect((await paiements(r)).map((p) => p.status)).toEqual(["closed", "open"]);
  });

  it("garde les places tant qu'on peut payer, mais une heure au plus", async () => {
    const r = await reserver();
    const limite = async () =>
      (
        await db.one<{ m: number }>(
          `select round(extract(epoch from p.expires_at - b.created_at) / 60)::int as m
           from public.passengers p join public.bookings b on b.id = p.booking_id where b.id = $1`,
          [r.booking_id],
        )
      ).m;
    expect(await limite()).toBe(30);
    await payer(r);
    expect(await limite()).toBe(31);
    // Réservée il y a 55 minutes, page rouverte : on s'arrête à une heure.
    await db.query(
      `update public.bookings set created_at = now() - interval '55 minutes' where id = $1`,
      [r.booking_id],
    );
    await db.query(
      `update public.passengers set expires_at = now() + interval '1 minute' where booking_id = $1`,
      [r.booking_id],
    );
    await db.query(`update public.wave_payments set expires_at = now() where booking_id = $1`, [
      r.booking_id,
    ]);
    await payer(r);
    expect(await limite()).toBe(60);
  });
});

describe("vérifier au retour de Wave", () => {
  it("valide sans attendre le message de Wave", async () => {
    const r = await reserver();
    const { url } = await payer(r);
    expect(await verifier(r)).toEqual({ ok: true, paid: false });
    expect(await db.statuses(r.booking_id)).toEqual(["pending"]);
    const s = regler(url);
    expect(await verifier(r)).toEqual({ ok: true, paid: true });
    expect(await db.statuses(r.booking_id)).toEqual(["confirmed"]);
    // Le message arrive après : il ne compte pas une seconde fois.
    expect(await prevenir(s)).toBe(200);
    expect(await paiements(r)).toEqual([{ status: "paid", amount: 8000, problem: null }]);
    expect((await db.messages(r.booking_id)).filter((m) => m.kind === "new_booking")).toHaveLength(
      1,
    );
  });

  it("n'interroge que ses propres paiements", async () => {
    const [a, b] = [await reserver(), await reserver()];
    regler((await payer(a)).url);
    expect(await verifier({ session: b.session, booking_id: a.booking_id })).toMatchObject({
      ok: false,
      code: "BDT_NOT_FOUND",
    });
    expect(await db.statuses(a.booking_id)).toEqual(["pending"]);
  });
});

describe("messages de Wave", () => {
  it("une signature fausse, absente ou trop ancienne est refusée", async () => {
    const r = await reserver();
    const s = regler((await payer(r)).url);
    const corps = JSON.stringify({ id: "EV_1", type: "checkout.session.completed", data: s });
    const vieux = Math.floor(Date.now() / 1000) - 600;
    for (const signature of [
      "",
      "t=abc,v1=00",
      signer(corps, undefined, "autre-secret"),
      signer(corps, vieux),
      signer(corps.replace("8000", "1")),
    ]) {
      expect(await prevenir(s, "checkout.session.completed", signature), signature).toBe(401);
    }
    expect(await db.statuses(r.booking_id)).toEqual(["pending"]);
  });

  it("accepte plusieurs signatures (changement de secret)", async () => {
    const [t, v1] = signer("{}").split(",");
    const maintenant = new Date();
    expect(
      await verifySignature(SECRET, `${t}, v1=${"0".repeat(64)}, ${v1}`, "{}", maintenant),
    ).toBe(true);
  });

  it("ignore les essais, les échecs et les paiements étrangers au site", async () => {
    const r = await reserver();
    const { url } = await payer(r);
    expect(await prevenir({ hello: 1 }, "test.test_event")).toBe(200);
    expect(await prevenir(undefined, "autre")).toBe(200);
    const s = [...wave.values()].find((x) => x.wave_launch_url === url)!;
    expect(await prevenir(s, "checkout.session.payment_failed")).toBe(200);
    expect(await prevenir({ ...regler(url), client_reference: "vente-boutique" })).toBe(200);
    const inconnu = "11111111-1111-4111-8111-111111111111";
    expect(await prevenir({ ...s, client_reference: inconnu })).toBe(200);
    expect(await db.statuses(r.booking_id)).toEqual(["pending"]);
  });

  it("base en panne : on répond 500, Wave renverra le message", async () => {
    const r = await reserver();
    const s = regler((await payer(r)).url);
    baseEnPanne = true;
    expect(await prevenir(s)).toBe(500);
    baseEnPanne = false;
    expect(await prevenir(s)).toBe(200);
    expect(await db.statuses(r.booking_id)).toEqual(["confirmed"]);
  });
});

describe("paiement reçu, réservation impossible à valider", () => {
  it("payé trop tard : validé s'il reste une place, sinon à traiter", async () => {
    const trip = await db.trip({ capacity: 1 });
    const a = await reserver(1, trip);
    const { url } = await payer(a);
    await db.expire(a.booking_id);
    const b = await reserver(1, trip); // la place est reprise par un autre
    expect(await prevenir(regler(url))).toBe(200);
    expect(await db.statuses(a.booking_id)).toEqual(["expired"]);
    expect(await alertes(a)).toMatchObject([{ problem: "BDT_BUS_FULL" }]);

    // L'étudiant voit que son argent est bien arrivé, et ne peut pas repayer.
    const mes = await db.rpc<{ bookings: { payment_in_review: boolean }[] }>(
      ANON,
      "passenger_get_bookings",
      { p_session: a.session },
    );
    expect(mes.bookings[0]!.payment_in_review).toBe(true);
    expect(await payer(a)).toMatchObject({ code: "BDT_PAYMENT_IN_REVIEW" });

    // La place se libère : l'organisateur valide, l'alerte disparaît.
    await db.expire(b.booking_id);
    await db.rpc(agent, "admin_validate", { p_booking_id: a.booking_id });
    expect(await db.statuses(a.booking_id)).toEqual(["confirmed"]);
    expect(await alertes(a)).toEqual([]);
  });

  it("en retard mais place libre : les billets partent quand même", async () => {
    const r = await reserver();
    const { url } = await payer(r);
    await db.expire(r.booking_id);
    await prevenir(regler(url));
    expect(await db.statuses(r.booking_id)).toEqual(["confirmed"]);
  });

  it("annulée entre-temps, ou payée deux fois : à rembourser", async () => {
    const annulee = await reserver();
    const { url } = await payer(annulee);
    await db.rpc(ANON, "passenger_cancel", {
      p_session: annulee.session,
      p_booking_id: annulee.booking_id,
    });
    await prevenir(regler(url));
    expect(await alertes(annulee)).toMatchObject([{ problem: "BDT_NOT_VALIDABLE" }]);

    const double = await reserver();
    const page1 = (await payer(double)).url;
    await db.query(`update public.wave_payments set expires_at = now() where booking_id = $1`, [
      double.booking_id,
    ]);
    const page2 = (await payer(double)).url;
    await prevenir(regler(page1));
    await prevenir(regler(page2));
    expect(await db.statuses(double.booking_id)).toEqual(["confirmed"]);
    const [alerte] = await alertes(double);
    expect(alerte!.problem).toBe("BDT_ALREADY_CONFIRMED");

    await db.rpc(agent, "admin_handle_wave_payment", { p_id: alerte!.id });
    expect(await alertes(double)).toEqual([]);
    await expectRefused(
      db.rpc(agent, "admin_handle_wave_payment", { p_id: alerte!.id }),
      "BDT_NOT_FOUND",
    );
  });

  it("un montant différent ne valide rien", async () => {
    const r = await reserver();
    await prevenir({ ...regler((await payer(r)).url), amount: "100" });
    expect(await db.statuses(r.booking_id)).toEqual(["pending"]);
    expect(await alertes(r)).toMatchObject([{ problem: "BDT_AMOUNT_MISMATCH" }]);
  });
});

describe("droits", () => {
  it("le site n'appelle pas directement les fonctions de paiement", async () => {
    const r = await reserver();
    for (const qui of [ANON, owner]) {
      await expectDenied(
        db.rpc(qui, "system_wave_paid", {
          p_payment_id: r.booking_id,
          p_session_id: "cos-1",
          p_amount: 8000,
          p_transaction_id: "T",
        }),
      );
      await expectDenied(
        db.rpc(qui, "system_wave_prepare", { p_session: r.session, p_booking_id: r.booking_id }),
      );
    }
    await expectDenied(db.as(ANON, `select * from public.admin_wave_alerts`));
    await expectDenied(db.as(ANON, `select * from public.wave_payments`));
  });

  it("seul le responsable teste la connexion", async () => {
    expect(await appel({ action: "tester" })).toEqual({ ok: false, code: "BDT_FORBIDDEN" });
    expect(await appel({ action: "tester" }, agent.uid)).toEqual({
      ok: false,
      code: "BDT_OWNER_ONLY",
    });
    expect(await appel({ action: "tester" }, owner.uid)).toEqual({
      ok: true,
      cle: "ok",
      webhook: true,
      site: true,
    });
    waveEnPanne = true;
    expect(await appel({ action: "tester" }, owner.uid)).toMatchObject({ cle: "refusee" });
  });
});
