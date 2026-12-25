-- =============================================================================
-- 0017 — Paiement intégral par Wave, sans acompte ni numéro de place
--
-- Deux modes, au choix dans les réglages (wave_auto) :
--   automatique  le site demande à Wave une page de paiement au montant exact ;
--                Wave confirme, la réservation se valide toute seule ;
--   manuel       l'étudiant paie avec le lien du voyage, l'organisateur valide.
--                Sert tant que le compte Wave Business n'est pas relié.
-- =============================================================================

select private.begin_action('Passage au paiement intégral', 'system');

-- -----------------------------------------------------------------------------
-- 1. Plus d'acompte, plus de numéro de place, plus d'autre moyen que Wave
-- -----------------------------------------------------------------------------
drop function private.remaining_to_pay(int, int, int);
drop function public.passenger_update_payment_info(text, uuid, public.payment_method, text, text);

alter table public.passengers drop column deposit_amount, drop column seat_no;
alter table public.bookings drop column payment_method;

alter table public.public_settings
  drop column deposit_amount,
  drop column orange_money_number,
  drop column mixx_number,
  add column wave_auto boolean not null default false;

-- Reste à payer, jamais négatif. Zéro une fois validé, sauf si le tarif a augmenté
-- depuis (arrêt corrigé, transfert) ou si seul un ancien acompte a été versé.
create function private.remaining_to_pay(p_price int, p_paid int)
returns int
language sql
immutable
set search_path = ''
as $$
  select greatest(0, p_price - p_paid);
$$;

-- Le lien Wave du voyage ne sert qu'en mode manuel : l'obligation dépend d'un
-- réglage, elle est donc vérifiée par les fonctions (private.check_publishable).
alter table public.trips drop constraint trips_published_needs_payment_url;

-- -----------------------------------------------------------------------------
-- 2. Nom demandé par l'organisateur
-- -----------------------------------------------------------------------------
alter table public.public_settings
  alter column brand_name set default 'BROM DAROU TRAVEL',
  alter column brand_suffix set default 'CARAVANE ETUDIANTES',
  alter column tagline set default 'Réservez par université';
update public.public_settings
set brand_name = 'BROM DAROU TRAVEL', brand_suffix = 'CARAVANE ETUDIANTES',
    tagline = case tagline when 'Caravanes étudiantes' then 'Réservez par université' else tagline end;

-- -----------------------------------------------------------------------------
-- 3. Paiements Wave. Une ligne par page de paiement demandée à Wave ; « id » lui
--    est transmis (client_reference) et revient avec la confirmation.
-- -----------------------------------------------------------------------------
create table public.wave_payments (
  id             uuid primary key default gen_random_uuid(),
  booking_id     uuid not null references public.bookings,
  passenger_ids  uuid[] not null check (cardinality(passenger_ids) >= 1),   -- passagers payés
  amount         int not null check (amount > 0),
  status         text not null default 'creating' check (status in (
                   'creating',   -- demandée à Wave, pas encore de réponse
                   'open',       -- l'étudiant peut payer
                   'closed',     -- remplacée, expirée ou échouée
                   'paid')),     -- argent reçu
  session_id     text unique,    -- identifiant Wave « cos-… »
  launch_url     text check (launch_url ~ '^https://'),
  expires_at     timestamptz,
  transaction_id text,
  paid_at        timestamptz,
  -- Argent reçu, mais réservation non validée (bus rempli entre-temps, double
  -- paiement…) : code « BDT_… » de la raison. L'organisateur s'en occupe.
  problem        text,
  handled_at     timestamptz,
  handled_by     uuid,
  created_at     timestamptz not null default now(),
  constraint wave_payments_paid_has_date check ((status = 'paid') = (paid_at is not null))
);
create index wave_payments_booking_idx on public.wave_payments (booking_id, created_at desc);
create index wave_payments_problem_idx on public.wave_payments (paid_at)
  where problem is not null and handled_at is null;

create trigger audit_wave_payments after insert or update or delete on public.wave_payments
  for each row execute function audit.capture('id');
alter table public.wave_payments enable row level security;
grant select on public.wave_payments to authenticated;
create policy admin_read_wave_payments on public.wave_payments
  for select to authenticated using ((select private.is_admin()));
