-- =============================================================================
-- 0010 — Fonctions internes, utilisées par les fonctions étudiant et admin
-- (docs/ARCHITECTURE.md, V1.5 à V1.7). Aucune n'est appelable de l'extérieur.
--
-- Trois règles à respecter dans toute fonction qui écrit :
--   1. begin_action(…) d'abord, pour un journal lisible ;
--   2. verrouiller dans cet ordre : la réservation, PUIS les voyages
--      (lock_booking fait les deux). Toujours le même ordre = jamais de blocage
--      mutuel entre deux personnes ;
--   3. lire l'heure APRÈS le verrou avec clock_timestamp(). now() donnerait
--      l'heure du début : après une attente, elle serait en retard, et une
--      réservation expirée pendant l'attente semblerait encore valable.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Erreurs : un code « BDT_… », traduit en français par src/lib/domain/errors.ts
-- -----------------------------------------------------------------------------
create function private.fail(p_code text, p_details jsonb default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = 'P0001', message = p_code, detail = coalesce(p_details::text, '');
end;
$$;

-- Réponse de refus des fonctions étudiant, qui ne lèvent pas d'erreur (voir 0011).
create function private.refusal(p_code text, p_details text default null)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('ok', false, 'code', p_code, 'details', nullif(p_details, '')::jsonb);
$$;

-- -----------------------------------------------------------------------------
-- Rôles : renvoie le compte connecté, ou refuse
-- -----------------------------------------------------------------------------
create function private.require_role(p_min public.admin_role default 'agent')
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.admin_role;
begin
  select a.role into v_role from public.admins a where a.user_id = v_uid and a.is_active;
  if v_role is null then perform private.fail('BDT_FORBIDDEN'); end if;
  if p_min = 'owner' and v_role <> 'owner' then perform private.fail('BDT_OWNER_ONLY'); end if;
  return v_uid;
end;
$$;

-- -----------------------------------------------------------------------------
-- Noms et codes (mêmes règles que src/lib/domain/identity.ts et codes.ts)
-- -----------------------------------------------------------------------------

-- « Même personne » : majuscules et espaces ignorés, accents conservés.
create function private.normalize_name(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(btrim(regexp_replace(coalesce(p, ''), '[[:space:]]+', ' ', 'g')));
$$;

-- Nom tel qu'il est enregistré : espaces en trop retirés.
create function private.clean_name(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(coalesce(p, ''), '[[:space:]]+', ' ', 'g'));
$$;

-- Saisie tolérante : minuscules, espaces, tirets, O pour 0, I ou L pour 1.
create function private.normalize_code(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(upper(regexp_replace(coalesce(p, ''), '[[:space:]-]', '', 'g')), 'OIL', '011');
$$;

create function private.hash_code(p text)
returns text
language sql
volatile
set search_path = ''
as $$
  select extensions.crypt(private.normalize_code(p), extensions.gen_salt('bf', 8));
$$;

create function private.code_matches(p_code text, p_hash text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select extensions.crypt(private.normalize_code(p_code), p_hash) = p_hash;
$$;

-- Code « XXXX-XXXX » : 8 caractères parmi 32 (ni I, ni L, ni O, ni U, que l'on
-- confond), soit plus de mille milliards de possibilités.
create function private.generate_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(
    substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', (get_byte(b, i) & 31) + 1, 1) || case when i = 3 then '-' else '' end,
    '' order by i)
  from extensions.gen_random_bytes(8) as b, generate_series(0, 7) as i;
$$;

-- -----------------------------------------------------------------------------
-- Statut et montants (mêmes règles que src/lib/domain/status.ts et deposit.ts ;
-- tests/sql/parite.test.ts vérifie que les deux concordent)
-- -----------------------------------------------------------------------------
create function private.passenger_status(
  p_state public.passenger_state, p_expires_at timestamptz, p_boarded_at timestamptz, p_now timestamptz
)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_state in ('cancelled', 'refused') then p_state::text
    when p_state = 'confirmed' then case when p_boarded_at is null then 'confirmed' else 'boarded' end
    when p_expires_at <= p_now then 'expired'
    else 'pending'
  end;
$$;

-- Occupe une place : compte aussi pour le quota et les doublons.
create function private.is_active(p public.passengers, p_now timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select private.passenger_status(p.state, p.expires_at, p.boarded_at, p_now)
         in ('pending', 'confirmed', 'boarded');
$$;

-- Reste à payer le jour du départ, jamais négatif.
create function private.remaining_to_pay(p_price int, p_deposit int, p_paid int)
returns int
language sql
immutable
set search_path = ''
as $$
  select greatest(0, p_price - case when p_paid > 0 then p_paid else p_deposit end);
$$;

-- « Bus 1 · 2 janvier » (heure de Dakar), pour les notifications.
create function private.trip_label(p_trip public.trips)
returns text
language sql
stable
set search_path = ''
as $$
  select p_trip.bus_label || ' · '
    || case extract(day from d) when 1 then '1er' else extract(day from d)::text end || ' '
    || (array['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août',
              'septembre', 'octobre', 'novembre', 'décembre'])[extract(month from d)::int]
  from (select p_trip.departure_at at time zone 'Africa/Dakar' as d) x;
$$;

-- -----------------------------------------------------------------------------
-- Verrous
-- -----------------------------------------------------------------------------

-- Tous les bus d'un « même départ » : même sens, même date et heure. Les autres
-- voyages mis à la corbeille ne comptent pas : leurs inscrits peuvent réserver ailleurs.
create function private.departure_trip_ids(p_trip_ids uuid[])
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(t2.id), '{}')
  from public.trips t2
  where t2.id = any(p_trip_ids)
     or t2.deleted_at is null and (t2.origin, t2.departure_at) in (
          select t.origin, t.departure_at from public.trips t where t.id = any(p_trip_ids));
$$;

-- Verrouille des voyages, toujours dans l'ordre des identifiants. Le suivant
-- attend ici que le premier ait fini : c'est ce qui empêche de vendre deux fois
-- la dernière place.
create function private.lock_trips(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.trips t where t.id = any(p_ids) order by t.id for update;
end;
$$;

-- Verrouille une réservation puis tous les bus de son départ (et du départ
-- p_also, pour un transfert). La réservation d'abord : tant qu'elle est
-- verrouillée, ses passagers ne peuvent pas changer de bus.
create function private.lock_booking(p_booking_id uuid, p_also uuid default null)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if v_booking.id is null then perform private.fail('BDT_NOT_FOUND'); end if;
  perform private.lock_trips(private.departure_trip_ids(
    array(select p.trip_id from public.passengers p where p.booking_id = p_booking_id) || p_also));
  return v_booking;
end;
$$;

-- Même chose à partir d'un passager ; renvoie sa fiche, relue après le verrou.
create function private.lock_passenger(p_passenger_id uuid, p_also uuid default null)
returns public.passengers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_passenger public.passengers;
begin
  perform private.lock_booking(
    (select p.booking_id from public.passengers p where p.id = p_passenger_id), p_also);
  select * into v_passenger from public.passengers where id = p_passenger_id;
  return v_passenger;
end;
$$;

-- -----------------------------------------------------------------------------
-- Règles d'un départ, tous bus confondus
--   p_people : [{ phone, full_name }] à inscrire ;
--   p_except : passagers à ignorer (ceux que l'on est en train de traiter).
-- -----------------------------------------------------------------------------

-- Pas deux fois la même personne : même téléphone et même nom.
create function private.check_duplicates(
  p_trip_ids uuid[], p_people jsonb, p_except uuid[], p_now timestamptz
)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from jsonb_to_recordset(p_people) as x(phone text, full_name text)
    join public.passengers q
      on q.phone = x.phone and private.normalize_name(q.full_name) = private.normalize_name(x.full_name)
    where q.trip_id = any(p_trip_ids) and q.id <> all(p_except) and private.is_active(q, p_now)
  ) then
    perform private.fail('BDT_DUPLICATE_PASSENGER');
  end if;
end;
$$;

-- La même chose, et au plus 5 passagers (réglable) par numéro de réservataire.
create function private.check_departure(
  p_trip_ids uuid[], p_booker_phone text, p_people jsonb, p_except uuid[], p_now timestamptz
)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_count int;
  v_max int;
begin
  perform private.check_duplicates(p_trip_ids, p_people, p_except, p_now);
  select count(*) into v_count
  from public.passengers q join public.bookings b on b.id = q.booking_id
  where q.trip_id = any(p_trip_ids) and b.booker_phone = p_booker_phone
    and q.id <> all(p_except) and private.is_active(q, p_now);
  select s.max_seats_per_booker into v_max from public.public_settings s where s.id = 1;
  if v_count + jsonb_array_length(p_people) > v_max then
    perform private.fail('BDT_BOOKER_QUOTA');
  end if;
end;
$$;

-- Le point d'embarquement convient-il à cet arrêt ?
--   depuis Ziguinchor : un lieu de départ commun ;  depuis Dakar : un point de l'arrêt.
create function private.point_valid_for_stop(p_trip public.trips, p_stop_id uuid, p_point_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.boarding_points b
    where b.id = p_point_id and b.trip_id = p_trip.id and b.is_active
      and case when p_trip.origin = 'Ziguinchor' then b.stop_id is null else b.stop_id = p_stop_id end);
$$;

-- -----------------------------------------------------------------------------
-- Limitation de débit (anti-robot)
-- Le sel qui brouille les adresses IP et les numéros est tiré au hasard ici, une
-- seule fois, et gardé chiffré dans Supabase Vault : personne ne le connaît.
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'bdt_sel') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'), 'bdt_sel', 'Sel des compteurs anti-robot');
  end if;
end;
$$;

-- Empreinte SHA-256, en hexadécimal (jetons de session).
create function private.sha256_hex(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(p, 'UTF8')), 'hex');
$$;

-- Adresse IP de l'appelant. « cf-connecting-ip » est posée par Cloudflare, devant
-- Supabase. À défaut, la DERNIÈRE valeur de « x-forwarded-for » : les premières
-- sont écrites par l'appelant, qui peut mentir. En IPv6, un seul abonné possède
-- des milliards d'adresses : on ne garde que le début, commun à toutes.
create function private.client_ip()
returns text
language sql
stable
set search_path = ''
as $$
  select case when ip like '%:%' then host(network(set_masklen(ip::inet, 64))) else ip end
  from (
    select coalesce(
      nullif(btrim(h ->> 'cf-connecting-ip'), ''),
      (regexp_match(h ->> 'x-forwarded-for', '([^, ]+) *$'))[1]) as ip
    from (select nullif(current_setting('request.headers', true), '')::jsonb as h) x
  ) y;
$$;

-- Compte un essai. Renvoie false au-delà de p_max essais dans la fenêtre.
create function private.allow_attempt(p_action text, p_value text, p_max int, p_window_seconds int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bucket text;
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits int;
begin
  if coalesce(p_value, '') = '' then return true; end if;
  v_bucket := p_action || ':' || private.sha256_hex(
    (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'bdt_sel') || p_value);
  insert into private.rate_limits as r (bucket, window_start, hits) values (v_bucket, v_window, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning r.hits into v_hits;
  return v_hits <= p_max;
end;
$$;

-- -----------------------------------------------------------------------------
-- Sessions de « Mes billets »
-- -----------------------------------------------------------------------------

-- Ouvre une session sur ces réservations et renvoie son jeton. Si l'étudiant est
-- déjà connecté, elles s'ajoutent à sa session et le jeton ne change pas.
-- Durée : 12 h sur le site, 30 jours dans l'application.
create function private.open_session(p_booking_ids uuid[], p_session text, p_app boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_until timestamptz := now() + case when p_app then interval '30 days' else interval '12 hours' end;
  v_token text;
begin
  update private.passenger_sessions s
  set booking_ids = array(select distinct x from unnest(s.booking_ids || p_booking_ids) x),
      expires_at = greatest(s.expires_at, v_until)
  where s.token_hash = private.sha256_hex(p_session) and s.expires_at > now();
  if found then return p_session; end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.passenger_sessions (token_hash, booking_ids, expires_at)
  values (private.sha256_hex(v_token), p_booking_ids, v_until);
  return v_token;
end;
$$;

-- Réservations ouvertes par ce jeton. Refuse s'il est inconnu ou périmé.
create function private.session_bookings(p_session text)
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select s.booking_ids into v_ids from private.passenger_sessions s
  where s.token_hash = private.sha256_hex(p_session) and s.expires_at > now();
  if v_ids is null then perform private.fail('BDT_SESSION_EXPIRED'); end if;
  return v_ids;
end;
$$;

-- Nouveau code : l'ancien ne marche plus et les sessions ouvertes avec lui se ferment.
create function private.rotate_code(p_booking_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := private.generate_code();
begin
  update public.bookings set code_hash = private.hash_code(v_code), code_rotated_at = now()
  where id = p_booking_id;
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
  update private.passenger_sessions set booking_ids = array_remove(booking_ids, p_booking_id)
  where p_booking_id = any(booking_ids);
  delete from private.passenger_sessions where booking_ids = '{}';
  return v_code;
end;
$$;

-- -----------------------------------------------------------------------------
-- Notifications : met un message en file. Sans appareil à prévenir, rien n'est
-- mis en file (l'envoi lui-même arrive en phase 6).
-- -----------------------------------------------------------------------------
create function private.queue_message(p_booking_id uuid, p_kind text, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from private.device_tokens d
    where case when p_kind = 'new_booking'
      then exists (select 1 from public.admins a where a.user_id = d.admin_id and a.is_active)
      else d.booking_id = p_booking_id end
  ) then
    insert into public.outbound_messages (channel, kind, booking_id, body)
    values ('push', p_kind, p_booking_id, p_body);
  end if;

  if p_kind = 'booking_validated'
     and (select s.whatsapp_enabled from public.public_settings s where s.id = 1) then
    insert into public.outbound_messages (channel, kind, booking_id, body)
    values ('whatsapp', p_kind, p_booking_id, p_body);
  end if;
end;
$$;
