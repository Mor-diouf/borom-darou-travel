/**
 * Droits et règles de lecture (ARCHITECTURE V1.7) : le public ne lit aucune
 * table, personne n'écrit directement, le journal est réservé à l'owner.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ANON, expectDenied, expectRefused, SERVICE, TestDb, type Actor } from "./harness";

let db: TestDb;
let owner: Actor;
let agent: Actor;
let inactif: Actor;
let inconnu: Actor;

beforeAll(async () => {
  db = await TestDb.create();
  owner = await db.account("owner");
  agent = await db.account("agent");
  inactif = await db.account("agent", false);
  inconnu = await db.account();
  await db.passenger(await db.trip());
});
afterAll(() => db.close());

describe("tables", () => {
  it("les 17 tables prévues, toutes protégées par la RLS", async () => {
    const tables = await db.query<{ nom: string; rls: boolean }>(
      `select n.nspname || '.' || c.relname as nom, c.relrowsecurity as rls
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'private', 'audit') and c.relkind = 'r' order by 1`,
    );
    expect(tables.map((t) => t.nom)).toEqual([
      "audit.log",
      "private.device_tokens",
      "private.passenger_sessions",
      "private.rate_limits",
      "public.admins",
      "public.boarding_points",
      "public.bookings",
      "public.outbound_messages",
      "public.passenger_moves",
      "public.passengers",
      "public.public_settings",
      "public.refunds",
      "public.routes",
      "public.trip_stops",
      "public.trips",
      "public.universities",
      "public.wave_payments",
    ]);
    expect(tables.filter((t) => !t.rls)).toEqual([]);
  });

  it("le public n'a de droit sur AUCUNE table", async () => {
    const droits = await db.query(
      `select table_schema, table_name, privilege_type from information_schema.role_table_grants
       where grantee in ('anon', 'PUBLIC') and table_schema in ('public', 'private', 'audit')`,
    );
    expect(droits).toEqual([]);
    await expectDenied(db.as(ANON, `select * from public.trips`));
    await expectDenied(db.as(ANON, `select * from public.passengers`));
  });

  it("un compte connecté ne peut que lire : aucun droit d'écriture, même pour l'owner", async () => {
    const droits = await db.query(
      `select table_name, privilege_type from information_schema.role_table_grants
       where grantee = 'authenticated' and table_schema in ('public', 'private', 'audit')
         and privilege_type <> 'SELECT'`,
    );
    expect(droits).toEqual([]);
    await expectDenied(db.as(owner, `update public.passengers set paid_amount = 8000`));
    await expectDenied(db.as(owner, `delete from public.trips`));
  });

  it("seuls les admins actifs voient les données", async () => {
    const lire = (a: Actor) => db.as(a, `select id from public.passengers`);
    expect(await lire(owner)).toHaveLength(1);
    expect(await lire(agent)).toHaveLength(1);
    expect(await lire(inactif)).toEqual([]);
    expect(await lire(inconnu)).toEqual([]);
  });

  it("le journal est réservé à l'owner", async () => {
    const lire = (a: Actor) => db.as(a, `select id from audit.log limit 1`);
    expect(await lire(owner)).toHaveLength(1);
    expect(await lire(agent)).toEqual([]);
    expect(await lire(inconnu)).toEqual([]);
  });

  it("les tables techniques sont invisibles, même pour l'owner et les Edge Functions", async () => {
    for (const acteur of [owner, SERVICE]) {
      for (const table of ["passenger_sessions", "device_tokens", "rate_limits"]) {
        await expectDenied(db.as(acteur, `select * from private.${table}`));
      }
    }
  });
});

describe("fonctions", () => {
  it("le public n'appelle que les lectures publiques et les fonctions de l'étudiant", async () => {
    const ouvertes = await db.query<{ nom: string }>(
      `select n.nspname || '.' || p.proname as nom
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'private', 'audit')
         and has_function_privilege('anon', p.oid, 'execute') order by 1`,
    );
    expect(ouvertes.map((f) => f.nom)).toEqual([
      "public.get_public_settings",
      "public.get_public_trip",
      "public.get_public_trips",
      "public.get_public_universities",
      "public.passenger_cancel",
      "public.passenger_choose_payment",
      "public.passenger_get_bookings",
      "public.passenger_login",
      "public.passenger_logout",
      "public.passenger_register_device",
      "public.passenger_reserve",
      "public.passenger_update_payment_info",
    ]);
  });

  it("les fonctions système sont fermées aux comptes connectés, même à l'owner", async () => {
    await expectDenied(db.rpc(owner, "system_notify_expired"));
    await expectDenied(db.rpc(ANON, "system_claim_messages", { p_channel: "push" }));
    // Déclarer un paiement reçu : seulement les Edge Functions, jamais le site.
    const paye = { p_payment_id: null, p_session_id: "x", p_amount: 1, p_transaction_id: "x" };
    await expectDenied(db.rpc(ANON, "system_wave_paid", paye));
    await expectDenied(db.rpc(owner, "system_wave_paid", paye));
    // Les clés des notifications et les nouveaux codes : jamais pour le site.
    await expectDenied(db.rpc(owner, "system_setup_push", { p_url: "https://x.test" }));
    await expectDenied(db.rpc(ANON, "system_recover_code", { p_phone: "771234567", p_ip: "" }));
    await expectDenied(db.rpc(ANON, "system_apply_code", { p_booking_ids: [], p_code: "x" }));
    expect(await db.rpc(SERVICE, "system_has_due_messages")).toBe(false);
  });

  it("chaque fonction admin_* refuse un compte inconnu ou désactivé", async () => {
    // Tous les arguments à null : le rôle est vérifié avant tout le reste.
    const fonctions = await db.query<{ nom: string; types: string[] }>(
      `select p.proname as nom,
              array(select format_type(t, null) from unnest(p.proargtypes) t) as types
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\\_%'
       order by 1`,
    );
    expect(fonctions).toHaveLength(23);
    for (const f of fonctions) {
      const appel = `select public.${f.nom}(${f.types.map((t) => `null::${t}`).join(", ")})`;
      await expectDenied(db.as(ANON, appel));
      await expectRefused(db.as(inconnu, appel), "BDT_FORBIDDEN");
      await expectRefused(db.as(inactif, appel), "BDT_FORBIDDEN");
    }
  });

  it("l'agent est refusé sur les actions réservées à l'owner", async () => {
    const id = "00000000-0000-0000-0000-000000000000";
    const reservees: [string, Record<string, unknown>][] = [
      ["admin_create_trip", { p_payload: {} }],
      ["admin_update_trip", { p_trip_id: id, p_version: 0, p_payload: {} }],
      ["admin_set_trip_published", { p_trip_id: id, p_version: 0, p_published: true }],
      ["admin_save_route", { p_route_id: id, p_version: 0, p_payload: {} }],
      ["admin_delete_route", { p_route_id: id }],
      ["admin_save_university", { p_id: "kolda", p_payload: {} }],
      ["admin_delete_trip", { p_trip_id: id, p_version: 0 }],
      ["admin_restore_trip", { p_trip_id: id }],
      ["admin_cancel_passenger", { p_passenger_id: id }],
      ["admin_record_refund", { p_passenger_id: id, p_amount: 1 }],
      ["admin_void_validation", { p_booking_id: id }],
      ["admin_update_settings", { p_payload: {} }],
      ["admin_backup", {}],
    ];
    for (const [nom, args] of reservees) {
      await expectRefused(db.rpc(agent, nom, args), "BDT_OWNER_ONLY");
    }
  });

  it("une nouvelle fonction est fermée par défaut, dans les deux schémas", async () => {
    await db.query(`create function public.essai_ferme() returns int language sql as 'select 1'`);
    await db.query(`create function private.essai_ferme() returns int language sql as 'select 1'`);
    const r = await db.query(
      `select r.rolname, p.oid::regprocedure::text as fonction
       from pg_proc p, pg_roles r
       where p.proname = 'essai_ferme' and r.rolname in ('anon', 'authenticated')
         and has_function_privilege(r.oid, p.oid, 'execute')`,
    );
    expect(r).toEqual([]);
    await expectDenied(db.as(ANON, `select public.essai_ferme()`));
  });

  it("toutes les fonctions fixent leur search_path", async () => {
    // Sans cela, une fonction « security definer » pourrait être détournée.
    const oubliees = await db.query(
      `select p.oid::regprocedure::text as fonction
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'private', 'audit') and p.proname <> 'essai_ferme'
         and not coalesce(p.proconfig::text like '%search_path=%', false)`,
    );
    expect(oubliees).toEqual([]);
  });
});
