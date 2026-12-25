/**
 * Construction de la base PGlite des tests SQL : bouchons Supabase puis
 * migrations. Le résultat est mis en cache (instantané du répertoire de
 * données) pour que chaque fichier de test démarre en une seconde au lieu de
 * rejouer toutes les migrations. Le cache dépend du contenu des migrations.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MIGRATIONS = join(ROOT, "supabase", "migrations");
const CACHE = join(ROOT, "node_modules", ".cache", "bdt-sql");

/**
 * Ce que Supabase fournit, réduit au minimum. Les droits par défaut imitent un
 * projet Supabase (tout est accordé aux rôles d'API) : les migrations doivent
 * donc les retirer elles-mêmes, comme en ligne.
 */
const STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema extensions;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create schema vault;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique,
    secret text, description text);
  create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(new_secret text, new_name text, new_description text)
    returns uuid language sql as $$
    insert into vault.secrets (secret, name, description) values ($1, $2, $3) returning id $$;
  create function vault.update_secret(secret_id uuid, new_secret text) returns void language sql as $$
    update vault.secrets set secret = $2 where id = $1 $$;
  -- Temps réel, appels HTTP et tâches planifiées : on note seulement ce qui est demandé.
  create schema realtime;
  create table realtime.sent (id serial, payload jsonb, event text, topic text, private boolean);
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
    returns void language sql as $$
    insert into realtime.sent (payload, event, topic, private) values ($1, $2, $3, $4) $$;
  create schema net;
  create table net.calls (id bigserial, url text, body jsonb);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
    headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$
    insert into net.calls (url, body) values ($1, $2) returning id $$;
  create schema cron;
  create table cron.job (jobname text unique, schedule text, command text);
  create table cron.job_run_details (end_time timestamptz);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
    insert into cron.job values ($1, $2, $3); select 1::bigint $$;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

function migrations(): { name: string; sql: string }[] {
  return readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((name) => ({
      name,
      // pg_cron et pg_net n'existent pas dans PGlite.
      sql: readFileSync(join(MIGRATIONS, name), "utf8").replace(
        /^create extension if not exists (pg_cron|pg_net).*$/gim,
        "-- ignoré dans PGlite : $1",
      ),
    }));
}

function snapshotPath(): string {
  const h = createHash("sha256").update(STUBS);
  for (const m of migrations()) h.update(m.name).update(m.sql);
  return join(CACHE, `${h.digest("hex").slice(0, 16)}.tar.gz`);
}

async function buildFresh(): Promise<PGlite> {
  const pg = new PGlite({ extensions: { pgcrypto } });
  await pg.exec(STUBS);
  for (const m of migrations()) {
    try {
      await pg.exec(m.sql);
    } catch (e) {
      await pg.close();
      throw new Error(`Migration ${m.name} : ${(e as Error).message}`, { cause: e });
    }
  }
  return pg;
}

/** Crée l'instantané s'il n'existe pas encore (appelé une fois par globalSetup). */
export async function ensureSnapshot(): Promise<string> {
  const path = snapshotPath();
  if (existsSync(path)) return path;
  const pg = await buildFresh();
  const dump = await pg.dumpDataDir("gzip");
  await pg.close();
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(path, Buffer.from(await dump.arrayBuffer()));
  return path;
}

/** Base prête à l'emploi : depuis l'instantané s'il existe, sinon reconstruite. */
export async function openDatabase(): Promise<PGlite> {
  const path = snapshotPath();
  if (!existsSync(path)) return buildFresh();
  const pg = new PGlite({
    extensions: { pgcrypto },
    loadDataDir: new Blob([readFileSync(path)]),
  });
  await pg.waitReady;
  return pg;
}
