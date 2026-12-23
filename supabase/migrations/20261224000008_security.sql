-- =============================================================================
-- 0008 — Sécurité : droits Postgres, RLS, politiques de lecture, Storage
-- ARCHITECTURE §7
--
-- Principe : personne n'écrit directement dans une table, même connecté.
-- Toutes les écritures passent par des fonctions « security definer »
-- (migrations suivantes), qui contrôlent le rôle, verrouillent et journalisent.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Droits sur les tables et fonctions existantes
--    Supabase accorde par défaut tout à anon et authenticated sur « public » :
--    on retire tout, puis on rend explicitement le strict nécessaire.
-- -----------------------------------------------------------------------------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

revoke all on all tables    in schema private, audit from public, anon, authenticated;
revoke all on all functions in schema private, audit from public, anon, authenticated;

-- Objets créés plus tard par les migrations (rôle postgres) : mêmes règles.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema private
  revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema audit
  revoke execute on functions from public, anon, authenticated;

-- Les politiques RLS appellent private.is_admin() / is_owner() avec les droits
-- de l'utilisateur connecté : il doit pouvoir les exécuter (et rien d'autre
-- dans « private »).
grant usage on schema private to authenticated;
grant execute on function private.is_admin(), private.is_owner() to authenticated;

-- service_role (serveur Next uniquement) garde ses droits par défaut sur public.

-- -----------------------------------------------------------------------------
-- 2. RLS sur TOUTES les tables
-- -----------------------------------------------------------------------------
alter table public.admins                  enable row level security;
alter table public.public_settings         enable row level security;
alter table public.private_settings        enable row level security;
alter table public.route_templates         enable row level security;
alter table public.route_template_stops    enable row level security;
alter table public.route_template_points   enable row level security;
alter table public.trips                   enable row level security;
alter table public.trip_stops              enable row level security;
alter table public.boarding_points         enable row level security;
alter table public.trip_seats              enable row level security;
alter table public.bookings                enable row level security;
alter table public.passengers              enable row level security;
alter table public.passenger_moves         enable row level security;
alter table public.payment_declarations    enable row level security;
alter table public.declaration_passengers  enable row level security;
alter table public.payment_intents         enable row level security;
alter table public.payment_provider_events enable row level security;
alter table public.payments                enable row level security;
alter table public.payment_allocations     enable row level security;
alter table public.refunds                 enable row level security;
alter table public.notifications           enable row level security;
alter table public.outbound_messages       enable row level security;
alter table public.daily_summaries         enable row level security;
alter table public.ratings                 enable row level security;
alter table private.rate_limits            enable row level security;
alter table audit.log                      enable row level security;

-- -----------------------------------------------------------------------------
-- 3. Lecture par les administrateurs actifs (aucune politique d'écriture)
--    anon : aucun accès direct ; le public passe par les fonctions de lecture
--    publique, qui ne renvoient jamais de nom ni de téléphone.
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'admins', 'public_settings', 'private_settings',
    'route_templates', 'route_template_stops', 'route_template_points',
    'trips', 'trip_stops', 'boarding_points', 'trip_seats',
    'bookings', 'passengers', 'passenger_moves',
    'payment_declarations', 'declaration_passengers',
    'payment_intents', 'payment_provider_events',
    'payments', 'payment_allocations', 'refunds',
    'notifications', 'outbound_messages', 'daily_summaries', 'ratings'
  ] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select private.is_admin()))',
      'admin_read_' || t, t
    );
  end loop;
end;
$$;

-- Journal d'audit : owner uniquement.
grant usage on schema audit to authenticated;
grant select on audit.log to authenticated;
create policy owner_read_audit on audit.log
  for select to authenticated using ((select private.is_owner()));

-- private.rate_limits : aucune politique, aucun droit. Fonctions uniquement.

-- -----------------------------------------------------------------------------
-- 4. Storage : bucket public « public-assets » (photo du responsable, images)
--    Lecture publique par URL ; envoi, remplacement et suppression : owner.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('public-assets', 'public-assets', true, 1048576,
        array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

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
