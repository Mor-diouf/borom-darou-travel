-- =============================================================================
-- 0002 — Administrateurs, réglages, modèles d'itinéraires
-- ARCHITECTURE §4.4 et §4.5
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Administrateurs (Supabase Auth + rôle)
-- -----------------------------------------------------------------------------
create table public.admins (
  user_id      uuid primary key references auth.users on delete cascade,
  role         public.admin_role not null default 'agent',
  display_name text not null check (length(btrim(display_name)) between 1 and 80),
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table public.admins is
  'Comptes autorisés à l''administration. Au moins un owner actif doit exister (contrôlé par la fonction de gestion de l''équipe).';

create trigger admins_touch before update on public.admins
  for each row execute function private.touch_updated_at();

-- Admin actif ? (utilisé par les politiques RLS et les fonctions)
create or replace function private.is_admin()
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

create or replace function private.is_owner()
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
-- Réglages publics (une seule ligne, lisible par tous via une fonction)
-- -----------------------------------------------------------------------------
create table public.public_settings (
  id                     smallint primary key default 1 check (id = 1),

  -- Marque
  brand_name             text not null default 'BOROM DAROU TRAVEL' check (length(btrim(brand_name)) between 1 and 60),
  brand_suffix           text not null default 'UASZ' check (length(brand_suffix) <= 30),
  tagline                text not null default 'Caravanes étudiantes' check (length(tagline) <= 80),

  -- Identité du responsable
  manager_last_name      text check (length(manager_last_name) <= 60),
  manager_first_name     text check (length(manager_first_name) <= 60),
  manager_role           text check (length(manager_role) <= 120),
  manager_place          text check (length(manager_place) <= 120),
  manager_occupation     text check (length(manager_occupation) <= 120),
  manager_field          text check (length(manager_field) <= 120),
  manager_residence      text check (length(manager_residence) <= 120),
  manager_city           text check (length(manager_city) <= 60),
  manager_photo_path     text,   -- chemin dans le bucket Storage « public-assets »
  photo_focus_y          smallint not null default 35 check (photo_focus_y between 0 and 100),
  photo_zoom             numeric(3,2) not null default 1 check (photo_zoom between 1 and 2),

  -- Contacts
  contact_phone          text check (contact_phone ~ '^[0-9]{9}$'),
  whatsapp_group_url     text check (whatsapp_group_url ~ '^https://'),
  meeting_point_maps_url text check (meeting_point_maps_url ~ '^https://'),

  -- Paiement manuel
  orange_money_number    text check (orange_money_number ~ '^[0-9]{9}$'),
  mixx_number            text check (mixx_number ~ '^[0-9]{9}$'),

  -- Textes (null = texte par défaut de l'application)
  commitments_text       text check (length(commitments_text) <= 4000),
  advantages_text        text check (length(advantages_text) <= 4000),
  advantages_image_url   text check (advantages_image_url ~ '^https://'),
  advantages_video_url   text check (advantages_video_url ~ '^https://'),

  -- Règles globales : copiées dans chaque NOUVEAU voyage (un changement ici
  -- ne modifie pas les voyages existants).
  deposit_amount         int not null default 1500 check (deposit_amount > 0),
  cancellation_fee       int not null default 1500 check (cancellation_fee >= 0),
  payment_window_minutes smallint not null default 5 check (payment_window_minutes between 1 and 60),
  max_seats_per_booker   smallint not null default 5 check (max_seats_per_booker between 1 and 10),
  gathering_hours        smallint not null default 2 check (gathering_hours between 0 and 24),
  notice_hours           smallint not null default 12 check (notice_hours between 0 and 72),

  updated_at             timestamptz not null default now(),
  updated_by             uuid
);

create trigger public_settings_touch before update on public.public_settings
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Réglages privés (administrateurs uniquement)
-- -----------------------------------------------------------------------------
create table public.private_settings (
  id                      smallint primary key default 1 check (id = 1),
  admin_whatsapp_phone    text check (admin_whatsapp_phone ~ '^[0-9]{9}$'),
  whatsapp_alerts_enabled boolean not null default false,
  code_delivery_enabled   boolean not null default false,
  daily_summary_enabled   boolean not null default false,   -- v2
  daily_summary_time      time not null default '21:00',     -- heure de Dakar (v2)
  updated_at              timestamptz not null default now(),
  updated_by              uuid
);

create trigger private_settings_touch before update on public.private_settings
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Modèles d'itinéraires : grilles proposées à la création d'un voyage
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

-- Points d'embarquement par défaut.
--  • stop_name null : point au départ de l'origine (voyages depuis Ziguinchor).
--  • sinon : points précis d'un arrêt de montée (voyages depuis Dakar).
-- Un arrêt de montée sans point déclaré ici reçoit, à la création du voyage,
-- un point unique portant le nom de l'arrêt.
create table public.route_template_points (
  id        bigint generated always as identity primary key,
  origin    public.trip_origin not null references public.route_templates on delete cascade,
  stop_name text,
  position  smallint not null check (position >= 1),
  name      text not null check (length(btrim(name)) between 1 and 80)
);
create unique index route_template_points_uq
  on public.route_template_points (origin, coalesce(stop_name, ''), lower(btrim(name)));
