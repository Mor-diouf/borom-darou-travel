-- =============================================================================
-- 0005 — Paiements : déclarations, intentions (Phase 8), versements,
--        répartitions, remboursements
-- ARCHITECTURE §4.8 et §10.3
-- Ordre imposé par les clés étrangères : declarations → intents → payments.
-- =============================================================================

-- « Signaler un paiement déjà effectué » (déclaration du passager, à vérifier).
create table public.payment_declarations (
  id            uuid primary key default gen_random_uuid(),
  booking_id    uuid not null references public.bookings,
  method        public.payment_method not null,
  reference     text not null check (length(btrim(reference)) between 1 and 90),
  declared_at   timestamptz not null default now(),
  is_late       boolean not null,   -- déclarée après la fin du délai de paiement
  status        public.declaration_status not null default 'pending',
  handled_by    uuid,
  handled_at    timestamptz,
  reject_reason text check (length(reject_reason) <= 300),
  constraint payment_declarations_handled check ((status = 'pending') = (handled_at is null))
);
create index payment_declarations_pending_idx
  on public.payment_declarations (declared_at) where status = 'pending';
create index payment_declarations_booking_idx on public.payment_declarations (booking_id);

-- Passagers concernés par une déclaration. Au plus une déclaration « pending »
-- par passager : contrôlé dans la fonction de déclaration, sous verrou.
create table public.declaration_passengers (
  declaration_id uuid not null references public.payment_declarations on delete cascade,
  passenger_id   uuid not null references public.passengers,
  primary key (declaration_id, passenger_id)
);
create index declaration_passengers_passenger_idx on public.declaration_passengers (passenger_id);

-- Phase 8 : « je lance un paiement en ligne » (créée dès maintenant, inutilisée).
create table public.payment_intents (
  id                  uuid primary key default gen_random_uuid(),
  booking_id          uuid not null references public.bookings,
  provider            public.payment_provider not null,
  amount              int not null check (amount > 0),
  currency            text not null default 'XOF' check (currency = 'XOF'),
  allocations         jsonb not null,   -- [{passenger_id, amount, kind}] attendus
  status              public.intent_status not null default 'created',
  provider_session_id text,
  checkout_url        text check (checkout_url ~ '^https://'),
  created_at          timestamptz not null default now(),
  expires_at          timestamptz not null,
  completed_at        timestamptz,
  constraint payment_intents_session_uq unique (provider, provider_session_id)
);
create index payment_intents_booking_idx on public.payment_intents (booking_id);

-- Phase 8 : webhooks reçus des fournisseurs (idempotence).
create table public.payment_provider_events (
  id           bigint generated always as identity primary key,
  provider     public.payment_provider not null,
  event_id     text not null,
  received_at  timestamptz not null default now(),
  signature_ok boolean not null,
  payload      jsonb not null,
  processed_at timestamptz,
  error        text,
  constraint payment_provider_events_uq unique (provider, event_id)
);

-- Un versement réel (Wave, Orange Money, Mixx…), vérifié.
-- Seul chemin d'écriture : private.record_payment() (admin, fournisseur, import).
create table public.payments (
  id                   uuid primary key default gen_random_uuid(),
  booking_id           uuid not null references public.bookings,
  method               public.payment_method not null,
  reference            text not null check (length(btrim(reference)) between 1 and 90),
  reference_normalized text generated always as (upper(btrim(reference))) stored,
  amount               int not null check (amount > 0),
  paid_at              timestamptz not null,   -- heure RÉELLE du versement : priorité de siège
  source               public.payment_source not null,
  verified_by          uuid,                   -- admin ; null si fournisseur ou import
  verified_at          timestamptz not null default now(),
  intent_id            uuid references public.payment_intents,
  declaration_id       uuid references public.payment_declarations,
  voided_at            timestamptz,            -- annulation d'une saisie erronée (owner)
  voided_by            uuid,
  void_reason          text check (length(void_reason) <= 300),
  constraint payments_admin_verified check (source <> 'admin' or verified_by is not null),
  constraint payments_void_consistency check ((voided_at is null) = (voided_by is null))
);

-- Une référence ne sert qu'une fois, TOUS MOYENS CONFONDUS (casse et espaces
-- ignorés), hors versements annulés. Un paiement de groupe = un seul versement
-- réparti sur plusieurs passagers : la référence n'apparaît donc qu'une fois.
create unique index payments_reference_uq
  on public.payments (reference_normalized) where voided_at is null;
create index payments_booking_idx on public.payments (booking_id);
create index payments_paid_at_idx on public.payments (paid_at);

-- Répartition d'un versement entre les passagers de la réservation.
create table public.payment_allocations (
  payment_id   uuid not null references public.payments on delete cascade,
  passenger_id uuid not null references public.passengers,
  amount       int not null check (amount > 0),
  kind         public.allocation_kind not null,
  primary key (payment_id, passenger_id)
);
create index payment_allocations_passenger_idx on public.payment_allocations (passenger_id);

-- Remboursement DÉJÀ effectué hors application, consigné par un owner.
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
