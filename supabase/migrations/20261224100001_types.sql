-- =============================================================================
-- 0001 — Extensions, schémas et types
-- Le modèle est expliqué dans docs/ARCHITECTURE.md, V1.4.
-- =============================================================================

-- pgcrypto : hachage des codes et des jetons, octets aléatoires.
create extension if not exists pgcrypto with schema extensions;

-- pg_cron (tâches planifiées) et pg_net (appels des Edge Functions) : utilisés
-- à partir de la phase 6. Une ligne par extension : les tests locaux les ignorent.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Trois schémas :
--   public   tables et fonctions appelables par l'application ;
--   private  aides internes et tables techniques, jamais visibles par l'API ;
--   audit    journal de toutes les modifications.
create schema if not exists private;
create schema if not exists audit;

-- -----------------------------------------------------------------------------
-- Types
-- -----------------------------------------------------------------------------

-- Ville de départ. La destination est l'autre bout de la ligne.
create type public.trip_origin as enum ('Ziguinchor', 'Dakar');

create type public.payment_method as enum ('wave', 'orange_money', 'mixx');

-- États ENREGISTRÉS d'un passager. « Expirée » n'en fait pas partie : c'est une
-- réservation « pending » dont l'heure limite (expires_at) est passée.
-- « Embarqué » non plus : c'est « confirmed » avec boarded_at rempli.
create type public.passenger_state as enum (
  'pending',    -- en attente de validation, la place est gardée jusqu'à expires_at
  'confirmed',  -- acompte vérifié par l'organisateur, billet émis
  'refused',    -- refusée par l'organisateur
  'cancelled'   -- annulée par l'étudiant avant validation, ou par l'owner
);

-- Qui a accepté les conditions de voyage.
create type public.consent_mode as enum (
  'self',        -- le passager, seul
  'collective',  -- le réservataire, pour son groupe
  'admin'        -- l'organisateur (réservations importées de l'ancienne version)
);

create type public.admin_role as enum ('owner', 'agent');

create type public.message_channel as enum ('push', 'whatsapp');
create type public.message_status as enum ('queued', 'sending', 'sent', 'failed');
create type public.device_platform as enum ('android', 'web');

-- -----------------------------------------------------------------------------
-- Déclencheur commun : met updated_at à jour à chaque modification
-- -----------------------------------------------------------------------------
create function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
