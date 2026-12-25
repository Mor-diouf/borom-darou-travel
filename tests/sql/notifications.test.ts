/**
 * Notifications de bout en bout : la vraie fonction en ligne (supabase/functions/),
 * la vraie base (dans PGlite), un faux service de notification et un faux WhatsApp.
 */
import { createDecipheriv, createECDH, hkdfSync, type ECDH } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { handleNotifications } from "../../supabase/functions/_shared/notifications.ts";
import type { Env } from "../../supabase/functions/_shared/supabase.ts";
import { groupe } from "../payload";
import { ANON, SERVICE, TestDb, type Actor } from "./harness";

const env: Env = {
  SUPABASE_URL: "https://base.test",
  SUPABASE_SECRET_KEYS: `{"default":"sb_secret_test"}`,
  SITE_URL: "https://site.test",
  WA_TOKEN: "jeton-meta",
  WA_PHONE_ID: "555",
  WA_CODE_TEMPLATE: "code",
  WA_VALIDATION_TEMPLATE: "validation",
};

let db: TestDb;
let owner: Actor & { uid: string };
let agent: Actor & { uid: string };

/** Un faux téléphone : il déchiffre ce qu'il reçoit, comme un navigateur. */
interface Telephone {
  jeton: string;
  cles: ECDH;
  secret: Buffer;
  recus: Record<string, string>[];
  statut: number;
}
const telephones = new Map<string, Telephone>();
function telephone(nom: string): Telephone {
  const cles = createECDH("prime256v1");
  cles.generateKeys();
  const secret = Buffer.from(nom.padEnd(16).slice(0, 16));
  const endpoint = `https://fcm.googleapis.com/fcm/send/${nom}`;
  const jeton = JSON.stringify({
    endpoint,
    p256dh: cles.getPublicKey("base64url"),
    auth: secret.toString("base64url"),
  });
  const t: Telephone = { jeton, cles, secret, recus: [], statut: 201 };
  telephones.set(endpoint, t);
  return t;
}
function dechiffrer(t: Telephone, corps: Buffer): Record<string, string> {
  const sel = corps.subarray(0, 16);
  const notre = corps.subarray(21, 21 + corps[20]!);
  const reste = corps.subarray(21 + corps[20]!);
  const deriver = (cle: Buffer, s: Buffer, info: Buffer | string, n: number) =>
    Buffer.from(hkdfSync("sha256", cle, s, info, n));
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), t.cles.getPublicKey(), notre]);
  const secret = deriver(t.cles.computeSecret(notre), t.secret, info, 32);
  const d = createDecipheriv(
    "aes-128-gcm",
    deriver(secret, sel, "Content-Encoding: aes128gcm\0", 16),
    deriver(secret, sel, "Content-Encoding: nonce\0", 12),
  );
  d.setAuthTag(reste.subarray(-16));
  const clair = Buffer.concat([d.update(reste.subarray(0, -16)), d.final()]);
  expect(clair.at(-1)).toBe(2);
  return JSON.parse(clair.subarray(0, -1).toString()) as Record<string, string>;
}

/** Le faux WhatsApp : ce qu'il a reçu. */
interface MessageWhatsapp {
  to: string;
  template: { name: string; components?: { parameters: { text: string }[] }[] };
}
let whatsapp: MessageWhatsapp[] = [];
let whatsappEnPanne = false;

async function fauxFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const { pathname, searchParams } = new URL(url);
  const entetes = init.headers as Record<string, string>;
  const cible = telephones.get(url);
  if (cible) {
    if (cible.statut < 300) {
      cible.recus.push(dechiffrer(cible, Buffer.from(init.body as Uint8Array)));
    }
    return new Response(null, { status: cible.statut });
  }
  if (url.startsWith("https://graph.facebook.com/v27.0/555")) {
    expect(entetes.Authorization).toBe("Bearer jeton-meta");
    if (whatsappEnPanne) return new Response("panne", { status: 500 });
    if (init.method !== "POST") return Response.json({ id: "555" });
    whatsapp.push(JSON.parse(init.body as string) as MessageWhatsapp);
    return Response.json({ messages: [{ id: `wamid.${whatsapp.length}` }] });
  }
  expect(url).toMatch(/^https:\/\/base\.test\//);
  if (pathname === "/auth/v1/user") {
    const uid = entetes.Authorization?.replace("Bearer ", "");
    return uid ? Response.json({ id: uid }) : new Response("", { status: 401 });
  }
  if (pathname === "/rest/v1/admins") {
    const uid = searchParams.get("user_id")!.replace("eq.", "");
    return Response.json(
      await db.query(`select role from public.admins where user_id = $1 and is_active`, [uid]),
    );
  }
  const corps = JSON.parse(init.body as string) as Record<string, unknown>;
  const r = await db.rpc(SERVICE, pathname.replace("/rest/v1/rpc/", ""), corps);
  return new Response(r === "" || r === null ? "" : JSON.stringify(r));
}

async function appel(corps: unknown, uid?: string): Promise<Record<string, unknown>> {
  const travaux: Promise<unknown>[] = [];
  const r = await handleNotifications(
    new Request("https://base.test/functions/v1/notifications", {
      method: "POST",
      headers: uid ? { authorization: `Bearer ${uid}` } : { "x-forwarded-for": "1.2.3.4" },
      body: JSON.stringify(corps),
    }),
    env,
    fauxFetch,
    (travail) => travaux.push(travail),
  );
  await Promise.all(travaux);
  return (await r.json()) as Record<string, unknown>;
}
const envoyer = () => appel({ action: "envoyer" });
const reveils = () => db.query<{ url: string }>(`select url from net.calls`);

let n = 0;
const tel = () => String(340000000 + ++n);
const activerWhatsapp = (oui: boolean) =>
  db.query(`update public.public_settings set whatsapp_enabled = $1`, [oui]);

async function reserver(t?: Telephone, num = tel()) {
  const r = await db.reserveOk(await db.trip(), groupe(2, num));
  if (t) {
    await db.rpc(ANON, "passenger_register_device", {
      p_session: r.session,
      p_device_token: t.jeton,
      p_platform: "web",
    });
  }
  return { ...r, num };
}
const valider = (r: { booking_id: string }) =>
  db.rpc(agent, "admin_validate", { p_booking_id: r.booking_id });

beforeAll(async () => {
  db = await TestDb.create();
  owner = await db.account("owner");
  agent = await db.account("agent");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterAll(() => db.close());
beforeEach(async () => {
  whatsapp = [];
  whatsappEnPanne = false;
  await db.query(`delete from public.outbound_messages`);
  await db.query(`delete from net.calls`);
  await db.query(`delete from realtime.sent`);
});

describe("mise en route, sans rien configurer", () => {
  it("avant l'installation, rien n'est appelé et les réservations marchent", async () => {
    const ordinateur = telephone("ordinateur-1");
    await db.rpc(agent, "admin_register_device", {
      p_device_token: ordinateur.jeton,
      p_platform: "web",
    });
    await reserver();
    expect(await reveils()).toEqual([]);
  });

  it("le premier appel crée les clés ; elles ne changent plus", async () => {
    const [a, b] = [await appel({ action: "cle" }), await appel({ action: "cle" })];
    expect(a).toEqual({ ok: true, cle: expect.stringMatching(/^B[\w-]{86}$/) as string });
    expect(b).toEqual(a);
    // Une seconde fonction, au même instant, ne remplace pas les clés.
    const gardees = await db.rpc<{ publique: string }>(SERVICE, "system_setup_push", {
      p_url: "https://base.test/functions/v1/notifications",
      p_keys: { publique: "autre" },
    });
    expect(gardees.publique).toBe(a.cle);
  });

  it("chaque message mis en file réveille l'envoi", async () => {
    await reserver();
    expect(await reveils()).toEqual([{ url: "https://base.test/functions/v1/notifications" }]);
  });

  it("trois tâches planifiées : expirations, envois en retard, ménage", async () => {
    expect(await db.query(`select jobname, schedule from cron.job order by 1`)).toEqual([
      { jobname: "bdt-envois", schedule: "* * * * *" },
      { jobname: "bdt-expirations", schedule: "* * * * *" },
      { jobname: "bdt-menage", schedule: "15 3 * * *" },
    ]);
    // Leurs commandes sont lancées pour de vrai.
    for (const { command } of await db.query<{ command: string }>(`select command from cron.job`)) {
      await db.query(command);
    }
    expect(await reveils()).toEqual([]); // file vide : aucun appel
  });
});

describe("envoi", () => {
  it("l'organisateur, puis l'étudiant : le bon texte, la bonne page, une seule fois", async () => {
    const organisateur = telephone("organisateur");
    const etudiant = telephone("etudiant");
    await db.rpc(agent, "admin_register_device", {
      p_device_token: organisateur.jeton,
      p_platform: "web",
    });
    const r = await reserver(etudiant);
    expect(await envoyer()).toEqual({ ok: true });
    expect(organisateur.recus).toEqual([
      {
        titre: "Nouvelle réservation",
        texte: expect.stringMatching(/^2 passagers · /) as string,
        page: "/admin",
        nom: `new_booking:${r.booking_id}`,
      },
    ]);
    expect(etudiant.recus).toEqual([]);

    await valider(r);
    await Promise.all([envoyer(), envoyer()]); // deux réveils en même temps
    expect(etudiant.recus).toEqual([
      {
        titre: "Billet prêt",
        texte: "Votre réservation est validée ! Votre billet est prêt.",
        page: "/mes-billets",
        nom: `booking_validated:${r.booking_id}`,
      },
    ]);
    // Écran verrouillé : ni nom, ni numéro, ni code.
    const tout = JSON.stringify([...organisateur.recus, ...etudiant.recus]);
    expect(tout).not.toContain(r.num);
    expect(tout).not.toContain(r.code);
  });

  it("un appareil disparu est oublié ; une panne est réessayée", async () => {
    const [perdu, bon] = [telephone("telephone-perdu"), telephone("telephone-bon")];
    perdu.statut = 410;
    const r = await reserver(perdu);
    await db.rpc(ANON, "passenger_register_device", {
      p_session: r.session,
      p_device_token: bon.jeton,
      p_platform: "web",
    });
    await valider(r);
    await envoyer();
    expect(bon.recus).toHaveLength(1);
    const restants = await db.query<{ token: string }>(
      `select token from private.device_tokens where booking_id = $1`,
      [r.booking_id],
    );
    expect(restants).toEqual([{ token: bon.jeton }]);

    bon.statut = 500;
    await db.rpc(owner, "admin_void_validation", { p_booking_id: r.booking_id });
    await valider(r);
    await envoyer();
    const etat = () =>
      db.one(
        `select status, last_error from public.outbound_messages
         where booking_id = $1 and kind = 'booking_validated' order by id desc limit 1`,
        [r.booking_id],
      );
    expect(await etat()).toMatchObject({
      status: "queued",
      last_error: expect.stringContaining("500") as string,
    });
    bon.statut = 201;
    await db.query(`update public.outbound_messages set next_attempt_at = now()`);
    await envoyer();
    expect(bon.recus).toHaveLength(2);
    expect(await etat()).toMatchObject({ status: "sent" });
  });

  it("« Se déconnecter » de Mes billets coupe cet appareil", async () => {
    const t = telephone("telephone-deconnecte");
    const r = await reserver(t);
    await db.rpc(ANON, "passenger_logout", { p_session: r.session, p_device_token: t.jeton });
    await valider(r);
    await envoyer();
    expect(t.recus).toEqual([]);
  });

  it("l'essai est réservé à l'équipe, sur un vrai appareil", async () => {
    const t = telephone("essai");
    const essai = { action: "essai", appareil: t.jeton };
    expect(await appel(essai)).toEqual({ ok: false, code: "BDT_FORBIDDEN" });
    expect(await appel(essai, agent.uid)).toEqual({ ok: true });
    expect(t.recus).toMatchObject([{ titre: "Les notifications marchent" }]);
    expect(await appel({ ...essai, appareil: "https://pirate.test" }, agent.uid)).toEqual({
      ok: false,
      code: "BDT_INVALID_INPUT",
    });
    expect(await appel({ action: "autre" })).toEqual({ ok: false, code: "BDT_INVALID_INPUT" });
  });
});

describe("temps réel", () => {
  const signaux = () => db.query(`select topic, payload, private from realtime.sent order by id`);

  it("valider un groupe envoie un seul signal, sans aucune donnée", async () => {
    const r = await reserver();
    expect(await signaux()).toEqual([]);
    await valider(r);
    expect(await signaux()).toEqual([
      { topic: `booking:${r.booking_id}`, payload: {}, private: false },
    ]);
  });
});

describe("WhatsApp", () => {
  const connexion = async (phone: string, code: string) =>
    ((await db.rpc(ANON, "passenger_login", { p_phone: phone, p_code: code })) as { ok: boolean })
      .ok;
  const codeRecu = () => whatsapp.at(-1)!.template.components![0]!.parameters[0]!.text;

  it("éteint par défaut : rien ne part", async () => {
    const r = await reserver();
    const p = { action: "code", session: r.session, booking_id: r.booking_id, code: r.code };
    expect(await appel(p)).toEqual({ ok: true });
    expect(await appel({ action: "oublie", telephone: r.num })).toEqual({
      ok: false,
      code: "BDT_WHATSAPP_OFF",
    });
    expect(whatsapp).toEqual([]);
  });

  it("après une réservation : le bon code, au réservataire, une seule fois", async () => {
    await activerWhatsapp(true);
    const r = await reserver();
    const p = { action: "code", session: r.session, booking_id: r.booking_id, code: r.code };
    await appel(p);
    await appel(p);
    expect(whatsapp).toHaveLength(1);
    expect(whatsapp[0]).toMatchObject({ to: `221${r.num}`, template: { name: "code" } });
    expect(codeRecu()).toBe(r.code);

    // Ni un code inventé, ni la réservation d'un autre.
    const autre = await reserver();
    await appel({ ...p, booking_id: autre.booking_id });
    await appel({ ...p, session: autre.session, booking_id: autre.booking_id, code: "AAAA-AAAA" });
    expect(whatsapp).toHaveLength(1);
  });

  it("réservation validée : le message part aussi par WhatsApp", async () => {
    const r = await reserver();
    await valider(r);
    await envoyer();
    expect(whatsapp).toMatchObject([{ to: `221${r.num}`, template: { name: "validation" } }]);
    expect(
      await db.query(`select status, provider_message_id from public.outbound_messages
                      where channel = 'whatsapp'`),
    ).toEqual([{ status: "sent", provider_message_id: "wamid.1" }]);
  });

  it("code oublié : le nouveau remplace l'ancien, la session ouverte continue", async () => {
    const r = await reserver();
    expect(await appel({ action: "oublie", telephone: r.num })).toEqual({ ok: true });
    expect(await connexion(r.num, r.code)).toBe(false);
    expect(await connexion(r.num, codeRecu())).toBe(true);
    const fiches = await db.rpc(ANON, "passenger_get_bookings", { p_session: r.session });
    expect(fiches).toMatchObject({ ok: true });
    // Tout de suite après : refusé.
    expect(await appel({ action: "oublie", telephone: r.num })).toMatchObject({
      code: "BDT_RATE_LIMITED",
    });
  });

  it("code oublié : même réponse pour un numéro inconnu, et rien ne part", async () => {
    expect(await appel({ action: "oublie", telephone: "339999999" })).toEqual({ ok: true });
    expect(whatsapp).toEqual([]);
    expect(await appel({ action: "oublie", telephone: "12" })).toMatchObject({
      code: "BDT_INVALID_PHONE",
    });
  });

  it("WhatsApp en panne : l'ancien code marche toujours", async () => {
    const r = await reserver();
    whatsappEnPanne = true;
    expect(await appel({ action: "oublie", telephone: r.num })).toEqual({ ok: true });
    expect(await connexion(r.num, r.code)).toBe(true);
  });

  it("réglages : dit si WhatsApp est prêt, au responsable seulement", async () => {
    const p = { action: "whatsapp" };
    expect(await appel(p, agent.uid)).toEqual({ ok: false, code: "BDT_OWNER_ONLY" });
    expect(await appel(p, owner.uid)).toEqual({ ok: true, secrets: true, accepte: true });
    whatsappEnPanne = true;
    expect(await appel(p, owner.uid)).toEqual({ ok: true, secrets: true, accepte: false });
  });
});
