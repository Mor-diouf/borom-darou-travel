-- =============================================================================
-- 0004 — Réservations, passagers, transferts
-- ARCHITECTURE §4.7
-- =============================================================================

-- Une réservation = un groupe de 1 à 5 passagers, un réservataire, un code.
create table public.bookings (
  id                     uuid primary key default gen_random_uuid(),
  legacy_code_group      text unique,   -- ancien identifiant de groupe (import)
  trip_id                uuid not null references public.trips,   -- voyage choisi à la réservation
  booker_name            text not null check (length(btrim(booker_name)) between 1 and 100),
  booker_phone           text not null check (booker_phone ~ '^[0-9]{9}$'),
  code_hash              text not null,   -- bcrypt (pgcrypto). Le code n'est JAMAIS stocké en clair.
  code_rotated_at        timestamptz,
  payment_method         public.payment_method not null,
  payment_plan           public.payment_plan not null,
  policy_version         text not null check (length(policy_version) between 1 and 30),   -- ex. 'BDT-13-v2'
  terms_text             text not null,
  consent_mode           public.consent_mode not null,
  wants_code_by_whatsapp boolean not null default false,
  created_at             timestamptz not null default now(),
  created_by             uuid   -- admin, si ajout manuel
);
create index bookings_booker_phone_idx on public.bookings (booker_phone);
create index bookings_trip_idx on public.bookings (trip_id);

create table public.passengers (
  id                             uuid primary key default gen_random_uuid(),
  legacy_id                      text unique,   -- anciens QR « BDT:<id> »
  booking_id                     uuid not null references public.bookings on delete restrict,
  trip_id                        uuid not null references public.trips,   -- voyage ACTUEL (change si transfert)
  full_name                      text not null check (length(btrim(full_name)) between 1 and 90),
  phone                          text not null check (phone ~ '^[0-9]{9}$'),
  stop_id                        uuid not null,
  boarding_point_id              uuid not null,
  price                          int not null check (price > 0),             -- figé à l'inscription
  credit                         int not null default 0 check (credit >= 0), -- trop-perçu après transfert
  paid_amount                    int not null default 0 check (paid_amount >= 0),  -- tenu à jour par les fonctions
  state                          public.passenger_state not null,
  requested_seat                 smallint check (requested_seat >= 1),
  claim_at                       timestamptz,   -- heure du 1er versement vérifié : priorité de siège
  pay_until                      timestamptz,   -- fin du délai de paiement (5 min par défaut)
  balance_deadline_override      timestamptz,   -- réouverture individuelle du solde
  balance_manual_hold            boolean not null default false,
  balance_suspension_notified_at timestamptz,
  attendance                     public.attendance_status,
  boarded_at                     timestamptz,   -- billet validé, une seule fois
  cancelled_at                   timestamptz,
  cancelled_by                   uuid,
  cancel_reason                  text check (length(cancel_reason) <= 300),
  created_at                     timestamptz not null default now(),
  updated_at                     timestamptz not null default now(),
  constraint passengers_trip_id_id_uq unique (trip_id, id),
  -- Arrêt et point appartiennent forcément au voyage actuel du passager.
  constraint passengers_stop_fk foreign key (trip_id, stop_id)
    references public.trip_stops (trip_id, id),
  constraint passengers_point_fk foreign key (trip_id, boarding_point_id)
    references public.boarding_points (trip_id, id),
  constraint passengers_paid_within_price check (paid_amount <= price + credit),
  constraint passengers_cancelled_consistency check ((state = 'cancelled') = (cancelled_at is not null)),
  constraint passengers_boarded_requires_payment check (boarded_at is null or paid_amount >= price),
  constraint passengers_seated_requires_payment check (state <> 'seated' or paid_amount > 0)
);
create index passengers_trip_idx on public.passengers (trip_id, state);
create index passengers_booking_idx on public.passengers (booking_id);
create index passengers_phone_idx on public.passengers (phone);

create trigger passengers_touch before update on public.passengers
  for each row execute function private.touch_updated_at();

-- Clé étrangère différée depuis 0003 : un siège attribué pointe vers un passager
-- DU MÊME voyage. Un transfert libère donc le siège avant de changer trip_id.
alter table public.trip_seats
  add constraint trip_seats_passenger_fk foreign key (trip_id, passenger_id)
  references public.passengers (trip_id, id);

create table public.passenger_moves (
  id           uuid primary key default gen_random_uuid(),
  passenger_id uuid not null references public.passengers,
  from_trip_id uuid not null references public.trips,
  to_trip_id   uuid not null references public.trips,
  old_price    int not null,
  new_price    int not null,
  moved_at     timestamptz not null default now(),
  moved_by     uuid,
  constraint passenger_moves_distinct_trips check (from_trip_id <> to_trip_id)
);
create index passenger_moves_passenger_idx on public.passenger_moves (passenger_id);
