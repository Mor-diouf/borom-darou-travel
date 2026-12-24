-- =============================================================================
-- 0003 — Voyages (caravanes), arrêts, points d'embarquement
-- =============================================================================

create table public.trips (
  id                     uuid primary key default gen_random_uuid(),
  legacy_id              text unique,   -- identifiant de l'ancienne version (anciens liens)
  bus_label              text not null check (length(btrim(bus_label)) between 1 and 40),
  -- Numéro lu dans le libellé (« Bus 12 » → 12), pour ranger Bus 2 avant Bus 10.
  bus_number             int generated always as (left(substring(bus_label from '[0-9]+'), 6)::int) stored,
  origin                 public.trip_origin not null,
  departure_at           timestamptz not null,
  boarding_time          time not null,
  registration_closes_at timestamptz not null,
  capacity               smallint not null check (capacity between 1 and 200),

  -- Lien de paiement (Wave) saisi par l'organisateur à la création du voyage.
  -- L'étudiant ne le reçoit qu'après avoir réservé : il n'apparaît ni dans la
  -- liste des départs ni dans la fiche publique.
  payment_url            text check (payment_url ~ '^https://' and length(payment_url) <= 500),

  is_published           boolean not null default false,
  deleted_at             timestamptz,             -- rempli = dans la corbeille
  version                int not null default 0,  -- évite que deux admins s'écrasent
  created_at             timestamptz not null default now(),
  created_by             uuid,
  updated_at             timestamptz not null default now(),
  updated_by             uuid,

  constraint trips_closes_before_departure check (registration_closes_at < departure_at),
  -- Sans lien, l'étudiant ne pourrait pas payer : le voyage reste un brouillon.
  constraint trips_published_needs_payment_url check (not is_published or payment_url is not null)
);

-- Un même bus ne peut pas être programmé deux fois à la même heure.
create unique index trips_bus_departure_uq
  on public.trips (lower(btrim(bus_label)), departure_at)
  where deleted_at is null;

-- « Même départ » = même sens, même date et heure (quota et doublons).
create index trips_departure_idx on public.trips (origin, departure_at) where deleted_at is null;

create trigger trips_touch before update on public.trips
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Arrêts et tarifs du voyage
--   depuis Ziguinchor : l'arrêt est la DESTINATION du passager ;
--   depuis Dakar      : l'arrêt est le LIEU DE MONTÉE, on descend à Ziguinchor.
-- -----------------------------------------------------------------------------
create table public.trip_stops (
  id       uuid primary key default gen_random_uuid(),
  trip_id  uuid not null references public.trips on delete cascade,
  position smallint not null check (position >= 1),
  name     text not null check (length(btrim(name)) between 1 and 70),
  fare     int not null check (fare >= 0),   -- 0 = « à renseigner » : arrêt non réservable
  -- Sert aux clés étrangères (trip_id, stop_id) : un arrêt reste lié à SON voyage.
  constraint trip_stops_trip_id_id_uq unique (trip_id, id),
  -- Vérifiée en fin de transaction, pour pouvoir échanger deux arrêts.
  constraint trip_stops_position_uq unique (trip_id, position) deferrable initially deferred
);
create unique index trip_stops_name_uq on public.trip_stops (trip_id, lower(btrim(name)));

-- -----------------------------------------------------------------------------
-- Points d'embarquement du voyage
--   stop_id vide  : lieu de départ de Ziguinchor (ENTRE-PAVILLON ABC) ;
--   stop_id rempli : lieu précis d'un arrêt de montée (Dakar → Sédiment).
-- -----------------------------------------------------------------------------
create table public.boarding_points (
  id        uuid primary key default gen_random_uuid(),
  trip_id   uuid not null references public.trips on delete cascade,
  stop_id   uuid,
  name      text not null check (length(btrim(name)) between 1 and 80),
  position  smallint not null check (position >= 1),
  is_active boolean not null default true,   -- un point déjà choisi est désactivé, pas supprimé
  constraint boarding_points_trip_id_id_uq unique (trip_id, id),
  constraint boarding_points_stop_fk foreign key (trip_id, stop_id)
    references public.trip_stops (trip_id, id) on delete restrict
);
create unique index boarding_points_name_uq
  on public.boarding_points (
    trip_id,
    coalesce(stop_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(btrim(name))
  );
