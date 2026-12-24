-- =============================================================================
-- 0004 — Réservations, passagers, remboursements, transferts
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Une réservation = un groupe de 1 à 5 passagers, un réservataire, un code.
-- -----------------------------------------------------------------------------
create table public.bookings (
  id                 uuid primary key default gen_random_uuid(),
  legacy_code_group  text unique,   -- groupe de l'ancienne version (import)
  trip_id            uuid not null references public.trips,   -- voyage choisi au départ
  booker_name        text not null check (length(btrim(booker_name)) between 1 and 100),
  booker_phone       text not null check (booker_phone ~ '^[0-9]{9}$'),

  -- Code confidentiel : seule son empreinte (bcrypt) est enregistrée.
  code_hash          text not null,
  code_rotated_at    timestamptz,

  -- Conditions acceptées : version et texte complet, comme preuve.
  policy_version     text not null check (length(policy_version) between 1 and 30),
  terms_text         text not null,
  consent_mode       public.consent_mode not null,

  -- Indices facultatifs pour retrouver le paiement dans Wave. Jamais bloquants :
  -- deux réservations peuvent porter la même référence.
  payment_method     public.payment_method,
  payer_phone        text check (payer_phone ~ '^[0-9]{9}$'),
  payment_reference  text check (length(btrim(payment_reference)) between 1 and 90),

  -- Identifiant tiré par le navigateur : la même demande envoyée deux fois
  -- (réseau instable) ne crée qu'une réservation.
  request_id         uuid unique,

  -- Rempli quand l'étudiant a été prévenu de l'expiration, pour ne le faire qu'une fois.
  expiry_notified_at timestamptz,

  created_at         timestamptz not null default now()
);
create index bookings_booker_phone_idx on public.bookings (booker_phone);
create index bookings_trip_idx on public.bookings (trip_id);

-- -----------------------------------------------------------------------------
-- Passagers
-- Places occupées d'un voyage = confirmés + en attente non expirés.
-- -----------------------------------------------------------------------------
create table public.passengers (
  id                uuid primary key default gen_random_uuid(),
  legacy_id         text unique,   -- anciens QR « BDT:<id> »
  booking_id        uuid not null references public.bookings on delete restrict,
  trip_id           uuid not null references public.trips,   -- voyage ACTUEL (change si transfert)
  full_name         text not null check (length(btrim(full_name)) between 1 and 90),
  phone             text not null check (phone ~ '^[0-9]{9}$'),
  stop_id           uuid not null,
  boarding_point_id uuid not null,

  -- Montants. Reste à payer le jour du départ = tarif − acompte (jamais négatif).
  price             int not null check (price > 0),            -- tarif figé à la réservation
  deposit_amount    int not null check (deposit_amount > 0),   -- acompte demandé, copié des réglages
  paid_amount       int not null default 0 check (paid_amount >= 0),  -- 0, puis l'acompte une fois validé

  state             public.passenger_state not null default 'pending',
  -- Heure limite de validation : création + 4 h (réglable), sans dépasser le départ.
  -- Passée cette heure, la place est libre sans qu'aucune écriture soit nécessaire.
  expires_at        timestamptz not null,

  seat_no           smallint check (seat_no between 1 and 200),   -- facultatif, saisi par l'admin

  confirmed_at      timestamptz,
  confirmed_by      uuid,
  refuse_reason     text check (length(refuse_reason) <= 300),
  cancelled_at      timestamptz,
  cancelled_by      uuid,   -- vide = annulée par l'étudiant
  cancel_reason     text check (length(cancel_reason) <= 300),
  boarded_at        timestamptz,
  boarded_by        uuid,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  -- L'arrêt et le point appartiennent forcément au voyage actuel.
  constraint passengers_stop_fk foreign key (trip_id, stop_id)
    references public.trip_stops (trip_id, id),
  constraint passengers_point_fk foreign key (trip_id, boarding_point_id)
    references public.boarding_points (trip_id, id),

  constraint passengers_confirmed_is_paid
    check (state <> 'confirmed' or (confirmed_at is not null and paid_amount > 0)),
  constraint passengers_cancelled_has_date
    check ((state = 'cancelled') = (cancelled_at is not null)),
  constraint passengers_boarded_is_confirmed
    check (boarded_at is null or state = 'confirmed')
);
create index passengers_trip_idx on public.passengers (trip_id, state, expires_at);
create index passengers_booking_idx on public.passengers (booking_id);
create index passengers_phone_idx on public.passengers (phone);
-- Deux passagers validés ne peuvent pas recevoir le même numéro de place.
create unique index passengers_seat_uq
  on public.passengers (trip_id, seat_no) where state = 'confirmed';

create trigger passengers_touch before update on public.passengers
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Remboursement DÉJÀ fait hors application, noté par un owner.
-- -----------------------------------------------------------------------------
create table public.refunds (
  id           uuid primary key default gen_random_uuid(),
  passenger_id uuid not null references public.passengers,
  amount       int not null check (amount > 0),
  method       public.payment_method,
  reference    text check (length(reference) <= 90),
  refunded_at  timestamptz not null,
  reason       text check (length(reason) <= 300),
  recorded_by  uuid not null,
  recorded_at  timestamptz not null default now()
);
create index refunds_passenger_idx on public.refunds (passenger_id);

-- -----------------------------------------------------------------------------
-- Historique des transferts d'un bus à l'autre.
-- -----------------------------------------------------------------------------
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
