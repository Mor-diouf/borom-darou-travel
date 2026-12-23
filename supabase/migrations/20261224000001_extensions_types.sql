-- =============================================================================
-- 0001 — Extensions, schémas et types énumérés
-- BOROM DAROU TRAVEL / UASZ — voir docs/ARCHITECTURE.md §4.1 et §4.3
-- =============================================================================

-- pgcrypto : hachage bcrypt des codes confidentiels, octets aléatoires.
-- Sur Supabase, il est installé dans le schéma « extensions ».
create extension if not exists pgcrypto with schema extensions;

-- pg_cron et pg_net : tâches planifiées (les jobs sont créés dans une migration
-- ultérieure, une fois les fonctions système écrites).
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Schémas internes, jamais exposés par l'API (PostgREST n'expose que « public »).
create schema if not exists private;
create schema if not exists audit;

revoke all on schema private from public, anon, authenticated;
revoke all on schema audit from public, anon, authenticated;
grant usage on schema private, audit to service_role;

-- -----------------------------------------------------------------------------
-- Types énumérés
-- -----------------------------------------------------------------------------

-- Ville de départ du voyage. La destination est l'autre extrémité.
create type public.trip_origin as enum ('Ziguinchor', 'Dakar');

create type public.payment_method as enum ('wave', 'orange_money', 'mixx');

-- Choix du passager à la réservation : tout payer ou verser l'acompte.
create type public.payment_plan as enum ('full', 'deposit');

-- États STOCKÉS d'un passager. Expiré, suspendu, à vérifier, confirmé et
-- acompte sont DÉRIVÉS de ces états et de l'heure (ARCHITECTURE §5).
create type public.passenger_state as enum (
  'awaiting_payment',  -- inscrit, aucun paiement vérifié, aucun siège
  'waitlisted',        -- liste d'attente
  'seated',            -- paiement vérifié >= acompte et siège attribué
  'paid_no_seat',      -- paiement vérifié mais plus aucune place
  'cancelled'
);

create type public.allocation_kind as enum ('deposit', 'balance', 'full');
create type public.payment_source as enum ('admin', 'provider', 'legacy');
create type public.declaration_status as enum ('pending', 'accepted', 'rejected');

-- Comment les conditions de voyage ont été acceptées.
create type public.consent_mode as enum (
  'self',        -- le passager seul
  'collective',  -- le réservataire pour son groupe
  'admin'        -- accord recueilli par le responsable
);

create type public.attendance_status as enum ('present', 'absent', 'late', 'boarded', 'not_boarded');
create type public.admin_role as enum ('owner', 'agent');
create type public.message_status as enum ('disabled', 'queued', 'sending', 'accepted', 'failed', 'uncertain');

-- Phase 8 (v2) : paiement en ligne.
create type public.payment_provider as enum ('wave', 'paytech', 'paydunya', 'cinetpay');
create type public.intent_status as enum ('created', 'pending', 'succeeded', 'failed', 'expired', 'mismatch');

-- -----------------------------------------------------------------------------
-- Utilitaire : mise à jour automatique de updated_at
-- -----------------------------------------------------------------------------
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
