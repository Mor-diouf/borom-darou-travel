-- =============================================================================
-- 0002 — Administrateurs, réglages, modèles d'itinéraires
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Administrateurs : un compte Supabase Auth + un rôle
--   owner : tout ;  agent : valider, transférer, scanner (pas d'annulation).
-- -----------------------------------------------------------------------------
create table public.admins (
  user_id      uuid primary key references auth.users on delete cascade,
  role         public.admin_role not null default 'agent',
  display_name text not null check (length(btrim(display_name)) between 1 and 80),
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger admins_touch before update on public.admins
  for each row execute function private.touch_updated_at();

-- L'utilisateur connecté est-il un admin actif ? un owner actif ?
-- (utilisées par les règles de lecture, migration 0007)
create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admins a
    where a.user_id = (select auth.uid()) and a.is_active
  );
$$;

create function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admins a
    where a.user_id = (select auth.uid()) and a.is_active and a.role = 'owner'
  );
$$;

-- -----------------------------------------------------------------------------
-- Réglages : UNE seule ligne (id = 1), modifiable par l'owner dans l'admin.
-- Tout est lisible par le public (get_public_settings) : n'y mettre aucun secret.
-- Le lien de paiement n'est pas ici : il se saisit dans chaque voyage (trips).
-- -----------------------------------------------------------------------------
create table public.public_settings (
  id                     smallint primary key default 1 check (id = 1),

  -- Marque
  brand_name             text not null default 'BOROM DAROU TRAVEL' check (length(btrim(brand_name)) between 1 and 60),
  brand_suffix           text not null default 'UASZ' check (length(brand_suffix) <= 30),
  tagline                text not null default 'Caravanes étudiantes' check (length(tagline) <= 80),

  -- Organisateur
  manager_last_name      text check (length(manager_last_name) <= 60),
  manager_first_name     text check (length(manager_first_name) <= 60),
  manager_role           text check (length(manager_role) <= 120),
  manager_place          text check (length(manager_place) <= 120),
  manager_occupation     text check (length(manager_occupation) <= 120),
  manager_field          text check (length(manager_field) <= 120),
  manager_residence      text check (length(manager_residence) <= 120),
  manager_city           text check (length(manager_city) <= 60),
  manager_photo_path     text,   -- chemin du fichier dans Storage « public-assets »
  photo_focus_y          smallint not null default 35 check (photo_focus_y between 0 and 100),
  photo_zoom             numeric(3,2) not null default 1 check (photo_zoom between 1 and 2),

  -- Contacts
  contact_phone          text check (contact_phone ~ '^[0-9]{9}$'),    -- bouton « Appeler »
  whatsapp_phone         text check (whatsapp_phone ~ '^[0-9]{9}$'),   -- bouton « WhatsApp » ; vide = contact_phone
  whatsapp_group_url     text check (whatsapp_group_url ~ '^https://'),
  meeting_point_maps_url text check (meeting_point_maps_url ~ '^https://'),

  -- Paiement par un autre moyen que le lien du voyage
  orange_money_number    text check (orange_money_number ~ '^[0-9]{9}$'),
  mixx_number            text check (mixx_number ~ '^[0-9]{9}$'),

  -- Textes (vide = texte prévu dans l'application)
  commitments_text       text check (length(commitments_text) <= 4000),
  advantages_text        text check (length(advantages_text) <= 4000),
  advantages_image_url   text check (advantages_image_url ~ '^https://'),
  advantages_video_url   text check (advantages_video_url ~ '^https://'),

  -- Règles. Un changement ne touche que les réservations SUIVANTES.
  deposit_amount         int not null default 1500 check (deposit_amount > 0),
  booking_expiry_hours   smallint not null default 4 check (booking_expiry_hours between 1 and 72),
  max_seats_per_booker   smallint not null default 5 check (max_seats_per_booker between 1 and 10),
  gathering_hours        smallint not null default 2 check (gathering_hours between 0 and 24),
  notice_hours           smallint not null default 12 check (notice_hours between 0 and 72),

  -- WhatsApp automatique (phase 6). Éteint : les options sont masquées.
  whatsapp_enabled       boolean not null default false,

  updated_at             timestamptz not null default now(),
  updated_by             uuid
);

create trigger public_settings_touch before update on public.public_settings
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Modèles d'itinéraires : arrêts, tarifs et points recopiés dans chaque
-- nouveau voyage. Modifier un modèle ne change pas les voyages existants.
-- -----------------------------------------------------------------------------
create table public.route_templates (
  origin                public.trip_origin primary key,
  default_boarding_time time not null
);

create table public.route_template_stops (
  origin   public.trip_origin not null references public.route_templates on delete cascade,
  position smallint not null check (position >= 1),
  name     text not null check (length(btrim(name)) between 1 and 70),
  fare     int not null check (fare >= 0),
  primary key (origin, position)
);
create unique index route_template_stops_name_uq
  on public.route_template_stops (origin, lower(btrim(name)));

-- Points d'embarquement.
--   stop_name vide  : lieu de départ de la ville d'origine (depuis Ziguinchor) ;
--   stop_name rempli : lieu précis d'un arrêt de montée (depuis Dakar).
-- Un arrêt de montée sans point reçoit un point à son propre nom.
create table public.route_template_points (
  id        bigint generated always as identity primary key,
  origin    public.trip_origin not null references public.route_templates on delete cascade,
  stop_name text,
  position  smallint not null check (position >= 1),
  name      text not null check (length(btrim(name)) between 1 and 80)
);
create unique index route_template_points_uq
  on public.route_template_points (origin, coalesce(stop_name, ''), lower(btrim(name)));
