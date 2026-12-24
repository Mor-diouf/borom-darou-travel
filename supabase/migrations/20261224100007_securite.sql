-- =============================================================================
-- 0007 — Sécurité : droits, règles de lecture (RLS), fichiers
--
-- Principe : PERSONNE n'écrit directement dans une table, même un owner.
-- Toute écriture passe par une fonction qui contrôle, verrouille et journalise.
--
-- Rôles de Supabase :
--   anon           visiteur non connecté (la clé publique du site) ;
--   authenticated  compte connecté — pas forcément un admin ;
--   service_role   Edge Functions et tests, jamais dans le site.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tout retirer. Supabase donne par défaut des droits à anon et authenticated.
-- -----------------------------------------------------------------------------
revoke all on schema private, audit from public, anon, authenticated, service_role;
revoke all on all tables    in schema public, private, audit from public, anon, authenticated;
revoke all on all sequences in schema public, private, audit from public, anon, authenticated;
revoke all on all functions in schema public, private, audit from public, anon, authenticated;

-- Même règle pour ce que créeront les migrations suivantes.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated;
-- PostgreSQL ouvre toute nouvelle fonction à tout le monde (« public »). Ce droit
-- ne se retire que globalement : « in schema … » serait ici sans effet.
alter default privileges for role postgres
  revoke execute on functions from public;

-- -----------------------------------------------------------------------------
-- 2. RLS sur toutes les tables, sans exception
-- -----------------------------------------------------------------------------
alter table public.admins                 enable row level security;
alter table public.public_settings        enable row level security;
alter table public.route_templates        enable row level security;
alter table public.route_template_stops   enable row level security;
alter table public.route_template_points  enable row level security;
alter table public.trips                  enable row level security;
alter table public.trip_stops             enable row level security;
alter table public.boarding_points        enable row level security;
alter table public.bookings               enable row level security;
alter table public.passengers             enable row level security;
alter table public.refunds                enable row level security;
alter table public.passenger_moves        enable row level security;
alter table public.outbound_messages      enable row level security;
alter table private.passenger_sessions    enable row level security;
alter table private.device_tokens         enable row level security;
alter table private.rate_limits           enable row level security;
alter table audit.log                     enable row level security;

-- -----------------------------------------------------------------------------
-- 3. Lecture : admins actifs seulement
--    Le public passe par les fonctions get_public_* (migration 0009), qui ne
--    renvoient ni nom ni téléphone de passager.
-- -----------------------------------------------------------------------------
grant usage on schema private to authenticated;
grant execute on function private.is_admin(), private.is_owner() to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'admins', 'public_settings',
    'route_templates', 'route_template_stops', 'route_template_points',
    'trips', 'trip_stops', 'boarding_points',
    'bookings', 'passengers', 'refunds', 'passenger_moves', 'outbound_messages'
  ] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select private.is_admin()))',
      'admin_read_' || t, t);
  end loop;
end;
$$;

-- Journal : owner seulement.
grant usage on schema audit to authenticated;
grant select on audit.log to authenticated;
create policy owner_read_audit on audit.log
  for select to authenticated using ((select private.is_owner()));

-- private.passenger_sessions, device_tokens, rate_limits : aucune règle, aucun
-- droit. Seules les fonctions y accèdent.

-- -----------------------------------------------------------------------------
-- 4. service_role : accès explicite aux tables publiques
-- -----------------------------------------------------------------------------
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges for role postgres in schema public
  grant usage, select on sequences to service_role;
alter default privileges for role postgres in schema public
  grant execute on functions to service_role;

-- -----------------------------------------------------------------------------
-- 5. Fichiers : dossier public « public-assets » (photo de l'organisateur…)
--    Lecture par tous ; envoi, remplacement et suppression par l'owner.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('public-assets', 'public-assets', true, 1048576,
        array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- « drop … if exists » : ces règles vivent dans un schéma géré par Supabase et
-- peuvent survivre à une remise à zéro de la base de test.
drop policy if exists public_assets_owner_select on storage.objects;
drop policy if exists public_assets_owner_insert on storage.objects;
drop policy if exists public_assets_owner_update on storage.objects;
drop policy if exists public_assets_owner_delete on storage.objects;

create policy public_assets_owner_select on storage.objects
  for select to authenticated
  using (bucket_id = 'public-assets' and (select private.is_owner()));
create policy public_assets_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'public-assets' and (select private.is_owner()));
create policy public_assets_owner_update on storage.objects
  for update to authenticated
  using (bucket_id = 'public-assets' and (select private.is_owner()))
  with check (bucket_id = 'public-assets' and (select private.is_owner()));
create policy public_assets_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'public-assets' and (select private.is_owner()));
