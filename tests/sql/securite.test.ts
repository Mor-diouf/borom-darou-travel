/**
 * Droits et règles de lecture (ARCHITECTURE V1.7) : le public ne lit aucune
 * table, personne n'écrit directement, le journal est réservé à l'owner.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ANON, expectDenied, SERVICE, TestDb, type Actor } from "./harness";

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
      "public.route_template_points",
      "public.route_template_stops",
      "public.route_templates",
      "public.trip_stops",
      "public.trips",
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
  it("le public ne peut appeler que les trois lectures publiques", async () => {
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
    ]);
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
