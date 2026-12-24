-- =============================================================================
-- 0005 — Tables techniques : messages à envoyer, sessions, appareils, débit
-- =============================================================================

-- -----------------------------------------------------------------------------
-- File d'envoi des notifications (push et WhatsApp).
-- Ne contient JAMAIS de nom, de téléphone ni de code : une notification
-- s'affiche sur un écran verrouillé, et le numéro est relu au moment de l'envoi.
-- -----------------------------------------------------------------------------
create table public.outbound_messages (
  id                  bigint generated always as identity primary key,
  channel             public.message_channel not null,
  kind                text not null check (kind in (
                        'new_booking',        -- aux admins
                        'booking_validated',  -- à l'étudiant
                        'booking_refused',
                        'booking_expired')),
  booking_id          uuid not null references public.bookings on delete cascade,
  -- Destinataire : tous les admins actifs, ou l'étudiant de cette réservation.
  to_admins           boolean generated always as (kind = 'new_booking') stored,
  body                text not null check (length(body) between 1 and 500),
  status              public.message_status not null default 'queued',
  attempts            smallint not null default 0 check (attempts >= 0),
  next_attempt_at     timestamptz not null default now(),
  last_error          text check (length(last_error) <= 1000),
  provider_message_id text,
  created_at          timestamptz not null default now(),
  sent_at             timestamptz
);
-- Relu chaque minute : ne contient que les messages en attente.
create index outbound_messages_due_idx
  on public.outbound_messages (next_attempt_at) where status = 'queued';
create index outbound_messages_booking_idx on public.outbound_messages (booking_id);

-- -----------------------------------------------------------------------------
-- Sessions de « Mes billets ». Le jeton n'est gardé que par le navigateur ;
-- la base n'enregistre que son empreinte SHA-256.
-- -----------------------------------------------------------------------------
create table private.passenger_sessions (
  token_hash  text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  booking_ids uuid[] not null,          -- réservations ouvertes par cette session
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index passenger_sessions_expires_idx on private.passenger_sessions (expires_at);

-- -----------------------------------------------------------------------------
-- Appareils à notifier. Un appareil est lié à une réservation (étudiant)
-- OU à un compte admin, jamais aux deux sur la même ligne.
-- -----------------------------------------------------------------------------
create table private.device_tokens (
  id         bigint generated always as identity primary key,
  token      text not null check (length(token) between 10 and 4096),   -- fourni par Firebase
  platform   public.device_platform not null,
  booking_id uuid references public.bookings on delete cascade,
  admin_id   uuid references public.admins on delete cascade,
  created_at timestamptz not null default now(),
  constraint device_tokens_one_owner check (num_nonnulls(booking_id, admin_id) = 1)
);
create unique index device_tokens_booking_uq
  on private.device_tokens (booking_id, token) where booking_id is not null;
create unique index device_tokens_admin_uq
  on private.device_tokens (admin_id, token) where admin_id is not null;
create index device_tokens_token_idx on private.device_tokens (token);

-- -----------------------------------------------------------------------------
-- Compteurs d'essais (anti-robot). Les adresses IP et les numéros y sont hachés.
-- -----------------------------------------------------------------------------
create table private.rate_limits (
  bucket       text not null check (length(bucket) <= 200),   -- ex. 'reserve:ip:<empreinte>'
  window_start timestamptz not null,
  hits         int not null check (hits >= 0),
  primary key (bucket, window_start)
);
create index rate_limits_window_idx on private.rate_limits (window_start);
