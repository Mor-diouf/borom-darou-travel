-- =============================================================================
-- 0006 — Notifications, file WhatsApp, résumés, notes, limitation de débit
-- ARCHITECTURE §4.9
-- =============================================================================

-- Notifications du tableau de bord. Ne contiennent JAMAIS de code confidentiel.
create table public.notifications (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  kind         text not null check (length(kind) between 1 and 40),   -- 'payment_declared', 'bus_full'…
  title        text not null check (length(title) between 1 and 120),
  body         text not null check (length(body) <= 2000),
  trip_id      uuid references public.trips on delete set null,
  passenger_id uuid references public.passengers on delete set null,
  booking_id   uuid references public.bookings on delete set null,
  read_at      timestamptz,
  read_by      uuid
);
create index notifications_unread_idx on public.notifications (created_at desc) where read_at is null;
create index notifications_created_idx on public.notifications (created_at desc);

-- File d'envoi WhatsApp. Le code d'un passager n'y est JAMAIS en clair :
-- il est masqué dans params et envoyé depuis la mémoire du serveur.
create table public.outbound_messages (
  id                  bigint generated always as identity primary key,
  purpose             text not null check (purpose in ('admin_alert', 'booking_code', 'daily_summary')),
  notification_id     bigint references public.notifications on delete set null,
  to_phone            text not null check (to_phone ~ '^[0-9]{9}$'),
  template            text not null check (length(template) between 1 and 100),
  params              jsonb not null default '[]'::jsonb,
  status              public.message_status not null,
  attempts            smallint not null default 0 check (attempts >= 0),
  next_attempt_at     timestamptz,
  last_error          text check (length(last_error) <= 1000),
  provider_message_id text,
  created_at          timestamptz not null default now(),
  sent_at             timestamptz
);
-- Index utilisé par system_has_due_messages() à chaque minute : doit rester minuscule.
create index outbound_messages_due_idx
  on public.outbound_messages (next_attempt_at) where status = 'queued';
create index outbound_messages_created_idx on public.outbound_messages (created_at desc);

-- v2 : un résumé quotidien au plus par jour (table créée dès maintenant).
create table public.daily_summaries (
  day        date primary key,
  sent_at    timestamptz not null default now(),
  message_id bigint references public.outbound_messages on delete set null
);

-- Notes anonymes de 1 à 5 étoiles.
create table public.ratings (
  id         bigint generated always as identity primary key,
  voter_hash text not null unique,   -- HMAC du jeton du navigateur (VOTE_SALT)
  score      smallint not null check (score between 1 and 5),
  source     text not null default 'web' check (source in ('web', 'legacy')),
  created_at timestamptz not null default now()
);

-- Compteurs de limitation de débit (IP et numéros hachés).
create table private.rate_limits (
  bucket       text not null check (length(bucket) <= 200),   -- 'reserve:ip:<hash>', 'lookup:phone:<hash>'…
  window_start timestamptz not null,
  hits         int not null check (hits >= 0),
  primary key (bucket, window_start)
);
create index rate_limits_window_idx on private.rate_limits (window_start);
