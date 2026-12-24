/** Expiration signalée, file des messages, ménage. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { groupe } from "../payload";
import { ANON, SERVICE, TestDb, type Actor } from "./harness";

let db: TestDb;
let agent: Actor & { uid: string };
beforeAll(async () => {
  db = await TestDb.create();
  agent = await db.account("agent");
  await db.rpc(agent, "admin_register_device", {
    p_device_token: "ordinateur-agent",
    p_platform: "web",
  });
});
afterAll(() => db.close());
beforeEach(() => db.query(`delete from public.outbound_messages`));

let n = 0;
const tel = () => String(330000000 + ++n);

const signaler = () => db.rpc<number>(SERVICE, "system_notify_expired");
interface Message {
  id: number;
  kind: string;
  tokens: string[] | null;
  phone: string | null;
}
const prendre = (canal: "push" | "whatsapp" = "push") =>
  db.rpc<Message[]>(SERVICE, "system_claim_messages", { p_channel: canal });
const finir = (id: number, o: Record<string, unknown>) =>
  db.rpc(SERVICE, "system_finish_message", { p_id: id, ...o });
const etat = (id: number) =>
  db.one<{ status: string; attempts: number }>(
    `select status, attempts from public.outbound_messages where id = $1`,
    [id],
  );
/** Fait comme si le délai avant le prochain essai était écoulé. */
const attendre = () => db.query(`update public.outbound_messages set next_attempt_at = now()`);

async function reserverAvecTelephone(jeton: string) {
  const num = tel();
  const r = await db.reserveOk(await db.trip(), groupe(1, num));
  await db.rpc(ANON, "passenger_register_device", {
    p_session: r.session,
    p_device_token: jeton,
    p_platform: "android",
  });
  return { ...r, num };
}

describe("expiration (16)", () => {
  it("la tâche lancée deux fois ne prévient qu'une fois et ne change aucun statut", async () => {
    const r = await reserverAvecTelephone("telephone-expire");
    expect(await signaler()).toBe(0); // pas encore expirée
    await db.expire(r.booking_id);
    const avant = await db.query(`select * from public.passengers`);
    expect([await signaler(), await signaler()]).toEqual([1, 0]);
    expect(await db.query(`select * from public.passengers`)).toEqual(avant);
    const messages = await db.messages(r.booking_id);
    expect(messages.filter((m) => m.kind === "booking_expired")).toEqual([
      {
        channel: "push",
        kind: "booking_expired",
        body: "Votre réservation a expiré faute de validation. Si vous avez payé, contactez l'organisateur.",
      },
    ]);
  });
});

describe("file des messages", () => {
  it("chaque message part vers les bons appareils", async () => {
    await reserverAvecTelephone("telephone-awa-01");
    const b = await reserverAvecTelephone("telephone-modou-01");
    await db.rpc(agent, "admin_validate", { p_booking_id: b.booking_id });
    expect(await db.rpc(SERVICE, "system_has_due_messages")).toBe(true);
    const lot = await prendre();
    expect(lot.map((m) => [m.kind, m.tokens, m.phone])).toEqual([
      ["new_booking", ["ordinateur-agent"], null],
      ["new_booking", ["ordinateur-agent"], null],
      ["booking_validated", ["telephone-modou-01"], null],
    ]);
    // Déjà pris : un second envoi en parallèle ne trouve plus rien.
    expect(await prendre()).toEqual([]);
    expect(await db.rpc(SERVICE, "system_has_due_messages")).toBe(false);
  });

  it("un admin désactivé ne reçoit plus rien", async () => {
    await db.query(`update public.admins set is_active = false where user_id = $1`, [agent.uid]);
    await db.reserveOk(await db.trip(), groupe(1, tel()));
    await db.query(`update public.admins set is_active = true where user_id = $1`, [agent.uid]);
    expect(await prendre()).toEqual([]);
  });

  it("WhatsApp : le numéro est relu au moment de l'envoi", async () => {
    await db.query(`update public.public_settings set whatsapp_enabled = true`);
    const r = await reserverAvecTelephone("telephone-whatsapp");
    await db.rpc(agent, "admin_validate", { p_booking_id: r.booking_id });
    await db.query(`update public.public_settings set whatsapp_enabled = false`);
    const nouveau = tel();
    await db.rpc(agent, "admin_update_passenger", {
      p_passenger_id: r.ids[0],
      p_payload: { phone: nouveau },
    });
    expect(await prendre("whatsapp")).toMatchObject([
      { kind: "booking_validated", tokens: null, phone: nouveau },
    ]);
  });

  it("trois essais au plus ; un envoi interrompu est repris après 5 minutes", async () => {
    await db.reserveOk(await db.trip(), groupe(1, tel()));
    const [m] = await prendre();
    await finir(m!.id, { p_ok: false, p_error: "Firebase indisponible" });
    expect(await etat(m!.id)).toEqual({ status: "queued", attempts: 1 });
    expect(await prendre()).toEqual([]); // pas tout de suite
    await attendre();
    await prendre(); // interrompu : jamais terminé
    await attendre();
    await prendre();
    await finir(m!.id, { p_ok: false });
    expect(await etat(m!.id)).toEqual({ status: "failed", attempts: 3 });
    await attendre();
    expect(await prendre()).toEqual([]);
  });

  it("réussi ; un appareil inconnu de Firebase est oublié", async () => {
    await db.rpc(agent, "admin_register_device", {
      p_device_token: "ancien-telephone",
      p_platform: "android",
    });
    await db.reserveOk(await db.trip(), groupe(1, tel()));
    const [m] = await prendre();
    expect(m!.tokens).toEqual(["ancien-telephone", "ordinateur-agent"]);
    await finir(m!.id, { p_ok: true, p_invalid_tokens: ["ancien-telephone"] });
    expect(await etat(m!.id)).toEqual({ status: "sent", attempts: 1 });
    const restants = await db.query<{ token: string }>(
      `select token from private.device_tokens where admin_id is not null`,
    );
    expect(restants).toEqual([{ token: "ordinateur-agent" }]);
  });

  it("un appareil partagé ne suit que le dernier admin ; « Se déconnecter » le coupe", async () => {
    const autre = await db.account("agent");
    const jetons = () =>
      db.query(`select admin_id from private.device_tokens where token = 'tablette-commune'`);
    const p = { p_device_token: "tablette-commune", p_platform: "web" };
    await db.rpc(agent, "admin_register_device", p);
    await db.rpc(autre, "admin_register_device", p);
    expect(await jetons()).toEqual([{ admin_id: autre.uid }]);
    await db.rpc(autre, "admin_unregister_device", { p_device_token: "tablette-commune" });
    expect(await jetons()).toEqual([]);
  });
});

it("le ménage efface l'ancien et garde le récent", async () => {
  const r = await db.reserveOk(await db.trip(), groupe(1, tel()));
  await db.query(
    `insert into public.outbound_messages (channel, kind, booking_id, body, created_at)
     values ('push', 'booking_refused', $1, 'vieux', now() - interval '91 days')`,
    [r.booking_id],
  );
  await db.query(
    `insert into private.rate_limits values ('vieux', now() - interval '3 days', 1), ('recent', now(), 1)`,
  );
  await db.query(
    `insert into private.passenger_sessions (token_hash, booking_ids, expires_at)
     values (repeat('0', 64), '{}', now() - interval '1 second')`,
  );
  await db.rpc(SERVICE, "system_purge");
  expect(await db.query(`select 1 from private.rate_limits where bucket = 'vieux'`)).toEqual([]);
  expect(await db.query(`select 1 from private.rate_limits where bucket = 'recent'`)).toHaveLength(
    1,
  );
  expect(
    await db.query(`select 1 from private.passenger_sessions where expires_at < now()`),
  ).toEqual([]);
  expect(await db.messages(r.booking_id)).toMatchObject([{ kind: "new_booking" }]);
});
