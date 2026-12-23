-- =============================================================================
-- 0003 — Voyages, arrêts, points d'embarquement, sièges
-- ARCHITECTURE §4.6
-- =============================================================================

create table public.trips (
  id                     uuid primary key default gen_random_uuid(),
  legacy_id              text unique,   -- identifiant de l'ancienne version (import, anciens liens ?v=)
  bus_label              text not null check (length(btrim(bus_label)) between 1 and 40),
  -- Numéro extrait du libellé (« Bus 12 » → 12) pour trier Bus 2 avant Bus 10.
  bus_number             int generated always as (left(substring(bus_label from '[0-9]+'), 6)::int) stored,
  origin                 public.trip_origin not null,
  departure_at           timestamptz not null,
  boarding_time          time not null,
  registration_closes_at timestamptz not null,
  deposit_deadline       timestamptz not null,   -- défaut fixé par la fonction de création : départ − 1 h
  balance_deadline       timestamptz not null,   -- défaut : départ − 1 h
  capacity               smallint not null check (capacity between 1 and 200),
  deposit_amount         int not null check (deposit_amount > 0),                       -- copié des réglages
  payment_window_minutes smallint not null check (payment_window_minutes between 1 and 60), -- copié des réglages
  is_published           boolean not null default false,
  deleted_at             timestamptz,           -- non null = dans la corbeille
  version                int not null default 0, -- verrou optimiste des formulaires admin
  created_at             timestamptz not null default now(),
  created_by             uuid,
  updated_at             timestamptz not null default now(),
  updated_by             uuid,
  constraint trips_registration_before_departure check (registration_closes_at < departure_at),
  constraint trips_deposit_deadline_before_departure check (deposit_deadline <= departure_at),
  constraint trips_balance_deadline_before_departure check (balance_deadline <= departure_at),
  constraint trips_deposit_before_balance check (deposit_deadline <= balance_deadline)
);

-- Un même bus ne peut pas être programmé deux fois à la même heure.
create unique index trips_bus_departure_uq
  on public.trips (lower(btrim(bus_label)), departure_at)
  where deleted_at is null;

-- « Même départ » = même origine et même date-heure (quota, doublons).
create index trips_departure_idx on public.trips (origin, departure_at) where deleted_at is null;
create index trips_open_idx on public.trips (registration_closes_at)
  where deleted_at is null and is_published;

create trigger trips_touch before update on public.trips
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Arrêts et tarifs du voyage
--  • depuis Ziguinchor : l'arrêt est la DESTINATION du passager ;
--  • depuis Dakar : l'arrêt est le LIEU DE MONTÉE, la destination est Ziguinchor.
-- -----------------------------------------------------------------------------
create table public.trip_stops (
  id       uuid primary key default gen_random_uuid(),
  trip_id  uuid not null references public.trips on delete cascade,
  position smallint not null check (position >= 1),
  name     text not null check (length(btrim(name)) between 1 and 70),
  fare     int not null check (fare >= 0),   -- 0 = « à renseigner » : arrêt non réservable
  constraint trip_stops_trip_id_id_uq unique (trip_id, id),
  constraint trip_stops_position_uq unique (trip_id, position) deferrable initially deferred
);
create unique index trip_stops_name_uq on public.trip_stops (trip_id, lower(btrim(name)));

-- -----------------------------------------------------------------------------
-- Points d'embarquement
--  • stop_id null : point au départ de Ziguinchor (ex. ENTRE-PAVILLON ABC) ;
--  • sinon : point précis d'un arrêt de montée (ex. Dakar → Sédiment).
-- -----------------------------------------------------------------------------
create table public.boarding_points (
  id        uuid primary key default gen_random_uuid(),
  trip_id   uuid not null references public.trips on delete cascade,
  stop_id   uuid,
  name      text not null check (length(btrim(name)) between 1 and 80),
  position  smallint not null check (position >= 1),
  is_active boolean not null default true,   -- un point utilisé est désactivé, jamais supprimé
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

-- -----------------------------------------------------------------------------
-- Sièges : une ligne par siège. Le plan du bus EST cette table.
-- Attribuer un siège = « update … where passenger_id is null and blocked_reason
-- is null » sous verrou : deux paiements ne peuvent pas obtenir le même siège.
-- La clé étrangère vers passengers est ajoutée dans la migration 0004.
-- -----------------------------------------------------------------------------
create table public.trip_seats (
  trip_id        uuid not null references public.trips on delete cascade,
  seat_no        smallint not null check (seat_no >= 1),
  blocked_reason text check (length(btrim(blocked_reason)) between 1 and 80),  -- non null = bloqué
  passenger_id   uuid,
  assigned_at    timestamptz,
  primary key (trip_id, seat_no),
  constraint trip_seats_passenger_uq unique (passenger_id),
  constraint trip_seats_blocked_or_assigned check (blocked_reason is null or passenger_id is null),
  constraint trip_seats_assigned_at check ((passenger_id is null) = (assigned_at is null))
);
