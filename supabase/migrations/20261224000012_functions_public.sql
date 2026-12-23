-- =============================================================================
-- 0012 — Lecture publique (anon, authenticated) et fonctions passager
--        (service_role uniquement, appelées par le serveur Next)
-- ARCHITECTURE §6.1, §6.2, §8.2
--
-- Le public ne reçoit JAMAIS de nom, de téléphone ni d'identifiant de passager.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 6.1 Lecture publique
-- -----------------------------------------------------------------------------

create or replace function public.get_public_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(s) - 'id' - 'updated_at' - 'updated_by'
         || jsonb_build_object('code_delivery_enabled', coalesce(p.code_delivery_enabled, false))
  from public.public_settings s
  left join public.private_settings p on p.id = 1
  where s.id = 1;
$$;

-- Voyage ouvert à la réservation.
create or replace function private.trip_is_open(p_trip public.trips, p_now timestamptz default now())
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_trip.is_published and p_trip.deleted_at is null
     and p_trip.registration_closes_at > p_now and p_trip.departure_at > p_now;
$$;

-- Résumé public d'un voyage (aucune donnée personnelle).
create or replace function private.public_trip_summary(p_trip public.trips)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_trip.id,
    'legacy_id', p_trip.legacy_id,
    'bus_label', p_trip.bus_label,
    'bus_number', p_trip.bus_number,
    'origin', p_trip.origin,
    'departure_at', p_trip.departure_at,
    'boarding_time', to_char(p_trip.boarding_time, 'HH24:MI'),
    'registration_closes_at', p_trip.registration_closes_at,
    'deposit_deadline', p_trip.deposit_deadline,
    'balance_deadline', p_trip.balance_deadline,
    'capacity', p_trip.capacity,
    'deposit_amount', p_trip.deposit_amount,
    'payment_window_minutes', p_trip.payment_window_minutes,
    'free_seats', private.free_seats(p_trip.id),
    'min_fare', (select min(s.fare) from public.trip_stops s where s.trip_id = p_trip.id and s.fare > 0)
  );
$$;

create or replace function public.get_public_trips()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(private.public_trip_summary(t)
           order by t.bus_number nulls last, t.departure_at, t.bus_label), '[]')
  from public.trips t
  where private.trip_is_open(t);
$$;

-- Plan du bus : free / deposit / paid / blocked / requested (même règle que seats.ts).
-- « Demandé » : siège voulu par un passager en attente de paiement non expiré.
create or replace function private.public_seat_map(p_trip_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('seat_no', s.seat_no, 'state',
    case
      when s.blocked_reason is not null then 'blocked'
      when p.id is not null then case when p.paid_amount >= p.price then 'paid' else 'deposit' end
      when exists (
        select 1 from public.passengers r
        where r.trip_id = s.trip_id and r.requested_seat = s.seat_no
          and r.state = 'awaiting_payment' and r.pay_until > now()
      ) then 'requested'
      else 'free'
    end) order by s.seat_no), '[]')
  from public.trip_seats s
  left join public.passengers p on p.id = s.passenger_id
  where s.trip_id = p_trip_id;
$$;

-- Accepte un uuid ou un ancien identifiant (liens « /reservation?v=<id> »).
create or replace function public.get_public_trip(p_trip_ref text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_trip public.trips;
begin
  if p_trip_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into v_trip from public.trips where id = p_trip_ref::uuid;
  else
    select * into v_trip from public.trips where legacy_id = left(p_trip_ref, 100);
  end if;
  -- Un voyage dépublié ou supprimé n'est pas visible ; un voyage fermé l'est
  -- (avec is_open = false) pour expliquer pourquoi on ne peut plus réserver.
  if not found or v_trip.deleted_at is not null or not v_trip.is_published then
    return null;
  end if;
  return private.public_trip_summary(v_trip) || jsonb_build_object(
    'is_open', private.trip_is_open(v_trip),
    'stops', (select coalesce(jsonb_agg(jsonb_build_object(
                'id', s.id, 'position', s.position, 'name', s.name, 'fare', s.fare) order by s.position), '[]')
              from public.trip_stops s where s.trip_id = v_trip.id),
    'boarding_points', (select coalesce(jsonb_agg(jsonb_build_object(
                'id', b.id, 'stop_id', b.stop_id, 'name', b.name, 'position', b.position)
                order by b.stop_id nulls first, b.position), '[]')
              from public.boarding_points b where b.trip_id = v_trip.id and b.is_active),
    'seats', private.public_seat_map(v_trip.id)
  );
end;
$$;

create or replace function public.get_public_rating_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('count', count(*), 'average', coalesce(round(avg(score)::numeric, 1), 0))
  from public.ratings;
$$;

-- -----------------------------------------------------------------------------
-- Aide : points valides pour un arrêt
--  • depuis Ziguinchor : points sans arrêt (lieu de départ) ;
--  • depuis Dakar : points de cet arrêt.
-- -----------------------------------------------------------------------------
create or replace function private.point_valid_for_stop(p_trip_id uuid, p_stop_id uuid, p_point_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.boarding_points b
    join public.trips t on t.id = b.trip_id
    where b.id = p_point_id and b.trip_id = p_trip_id and b.is_active
      and case when t.origin = 'Ziguinchor' then b.stop_id is null else b.stop_id = p_stop_id end
  );
$$;

-- -----------------------------------------------------------------------------
-- 6.2 Passager — passenger_reserve(payload)
-- payload = {
--   trip_id, booker_name, booker_phone, method, plan ('full'|'deposit'),
--   policy_version, terms_text, accept (true), collective_consent (bool),
--   wants_code_by_whatsapp (bool), expect_waitlist (bool),
--   passengers: [{ full_name, phone, stop_id, boarding_point_id, fare, requested_seat? }]
-- }
-- Renvoie { booking_id, code, waitlisted, pay_until, passengers: [{id, requested_seat}] }.
-- Le code n'est renvoyé qu'ICI, une seule fois.
-- -----------------------------------------------------------------------------
create or replace function public.passenger_reserve(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_trip public.trips;
  v_settings public.public_settings;
  v_rows jsonb := p_payload -> 'passengers';
  v_n int;
  v_booker_phone text := p_payload ->> 'booker_phone';
  v_booker_name text := btrim(coalesce(p_payload ->> 'booker_name', ''));
  v_plan public.payment_plan;
  v_method public.payment_method;
  v_ids uuid[];
  v_existing int;
  v_wait boolean;
  v_row jsonb;
  v_stop public.trip_stops;
  v_seat int;
  v_seats int[] := '{}';
  v_keys text[] := '{}';
  v_key text;
  v_code text := private.generate_code();
  v_booking_id uuid;
  v_pid uuid;
  v_pay_until timestamptz;
  v_out jsonb := '[]';
  v_fares int[] := '{}';
  v_free int;
begin
  perform private.begin_action('Nouvelle réservation', 'passenger');

  if jsonb_typeof(v_rows) is distinct from 'array' then
    perform private.fail('BDT_INVALID_INPUT', '{"field":"passengers"}');
  end if;
  v_n := jsonb_array_length(v_rows);
  if v_n < 1 or v_n > 5 then perform private.fail('BDT_TOO_MANY_PASSENGERS'); end if;

  begin
    v_plan := (p_payload ->> 'plan')::public.payment_plan;
    v_method := (p_payload ->> 'method')::public.payment_method;
    select * into v_trip from public.trips where id = (p_payload ->> 'trip_id')::uuid;
  exception when invalid_text_representation then
    perform private.fail('BDT_INVALID_INPUT');
  end;
  if v_plan is null or v_method is null then perform private.fail('BDT_INVALID_INPUT'); end if;
  if v_trip.id is null then perform private.fail('BDT_NOT_FOUND'); end if;

  -- Verrou de tout le départ (quota et doublons tous bus confondus).
  v_ids := private.departure_trip_ids(array[v_trip.id]);
  perform private.lock_trips(v_ids);
  select * into v_trip from public.trips where id = v_trip.id;
  if v_trip.deleted_at is not null then perform private.fail('BDT_TRIP_DELETED'); end if;
  if not private.trip_is_open(v_trip, v_now) then perform private.fail('BDT_TRIP_CLOSED'); end if;

  select * into v_settings from public.public_settings where id = 1;

  -- Consentement
  if (p_payload ->> 'accept') is distinct from 'true'
     or coalesce(btrim(p_payload ->> 'policy_version'), '') = ''
     or coalesce(btrim(p_payload ->> 'terms_text'), '') = '' then
    perform private.fail('BDT_TERMS_REQUIRED');
  end if;
  if v_n > 1 and (p_payload ->> 'collective_consent') is distinct from 'true' then
    perform private.fail('BDT_COLLECTIVE_CONSENT');
  end if;

  -- Réservataire = premier passager
  if v_booker_phone is null or v_booker_phone !~ '^[0-9]{9}$' then perform private.fail('BDT_INVALID_PHONE'); end if;
  if length(v_booker_name) not between 1 and 100 then perform private.fail('BDT_INVALID_NAME'); end if;
  if (v_rows -> 0 ->> 'phone') is distinct from v_booker_phone
     or private.normalize_name(v_rows -> 0 ->> 'full_name') <> private.normalize_name(v_booker_name) then
    perform private.fail('BDT_FIRST_PASSENGER_MISMATCH');
  end if;

  -- Quota par réservataire sur le départ
  select count(*) into v_existing
  from public.passengers q join public.bookings b on b.id = q.booking_id
  where q.trip_id = any(v_ids) and b.booker_phone = v_booker_phone and private.is_active(q.id, v_now);
  if v_existing + v_n > v_settings.max_seats_per_booker then perform private.fail('BDT_BOOKER_QUOTA'); end if;

  -- Liste d'attente décidée par le serveur ; le formulaire doit l'avoir annoncée.
  v_free := private.free_seats(v_trip.id);
  v_wait := v_free < v_n;
  if v_wait is distinct from coalesce((p_payload ->> 'expect_waitlist')::boolean, false) then
    perform private.fail('BDT_AVAILABILITY_CHANGED', jsonb_build_object('free_seats', v_free));
  end if;

  -- Fiches
  for v_row in select e from jsonb_array_elements(v_rows) e loop
    if coalesce(v_row ->> 'phone', '') !~ '^[0-9]{9}$' then perform private.fail('BDT_INVALID_PHONE'); end if;
    if length(btrim(coalesce(v_row ->> 'full_name', ''))) not between 1 and 90 then
      perform private.fail('BDT_INVALID_NAME');
    end if;
    begin
      select * into v_stop from public.trip_stops
      where trip_id = v_trip.id and id = (v_row ->> 'stop_id')::uuid;
    exception when invalid_text_representation then
      perform private.fail('BDT_STOP_UNAVAILABLE');
    end;
    if v_stop.id is null or v_stop.fare <= 0 then perform private.fail('BDT_STOP_UNAVAILABLE'); end if;
    if (v_row ->> 'fare')::int is distinct from v_stop.fare then
      perform private.fail('BDT_FARE_CHANGED', jsonb_build_object(
        'stop', v_stop.name, 'old_fare', (v_row ->> 'fare')::int, 'new_fare', v_stop.fare));
    end if;
    if not private.point_valid_for_stop(v_trip.id, v_stop.id, nullif(v_row ->> 'boarding_point_id', '')::uuid) then
      perform private.fail('BDT_INVALID_BOARDING_POINT');
    end if;
    v_fares := v_fares || v_stop.fare;

    v_key := (v_row ->> 'phone') || '|' || private.normalize_name(v_row ->> 'full_name');
    if v_key = any(v_keys)
       or private.has_active_duplicate(v_trip.id, v_row ->> 'phone', v_row ->> 'full_name') then
      perform private.fail('BDT_DUPLICATE_PASSENGER');
    end if;
    v_keys := v_keys || v_key;

    v_seat := nullif(v_row ->> 'requested_seat', '')::int;
    if v_seat is not null and not v_wait then
      if v_seat = any(v_seats) then perform private.fail('BDT_SEAT_DUPLICATE_IN_GROUP', jsonb_build_object('seat_no', v_seat)); end if;
      if not exists (select 1 from public.trip_seats s where s.trip_id = v_trip.id and s.seat_no = v_seat
                     and s.passenger_id is null and s.blocked_reason is null) then
        perform private.fail('BDT_SEAT_UNAVAILABLE', jsonb_build_object('seat_no', v_seat));
      end if;
      v_seats := v_seats || v_seat;
    end if;
  end loop;

  -- Acompte possible : avant l'échéance, hors liste d'attente, chaque tarif > acompte.
  if v_plan = 'deposit' and (v_wait or v_now >= v_trip.deposit_deadline
                             or exists (select 1 from unnest(v_fares) f where f <= v_trip.deposit_amount)) then
    perform private.fail('BDT_DEPOSIT_UNAVAILABLE');
  end if;

  insert into public.bookings (trip_id, booker_name, booker_phone, code_hash, payment_method, payment_plan,
    policy_version, terms_text, consent_mode, wants_code_by_whatsapp)
  values (v_trip.id, v_booker_name, v_booker_phone, private.hash_code(v_code), v_method, v_plan,
    left(btrim(p_payload ->> 'policy_version'), 30), p_payload ->> 'terms_text',
    case when v_n > 1 then 'collective' else 'self' end::public.consent_mode,
    coalesce((p_payload ->> 'wants_code_by_whatsapp')::boolean, false))
  returning id into v_booking_id;

  v_pay_until := case when v_wait then null else v_now + make_interval(mins => v_trip.payment_window_minutes) end;

  for v_row in select e from jsonb_array_elements(v_rows) e loop
    insert into public.passengers (booking_id, trip_id, full_name, phone, stop_id, boarding_point_id,
      price, state, requested_seat, pay_until)
    values (v_booking_id, v_trip.id, btrim(v_row ->> 'full_name'), v_row ->> 'phone',
      (v_row ->> 'stop_id')::uuid, (v_row ->> 'boarding_point_id')::uuid, (v_row ->> 'fare')::int,
      case when v_wait then 'waitlisted' else 'awaiting_payment' end::public.passenger_state,
      case when v_wait then null else nullif(v_row ->> 'requested_seat', '')::smallint end,
      v_pay_until)
    returning id into v_pid;
    v_out := v_out || jsonb_build_object('id', v_pid,
      'requested_seat', case when v_wait then null else nullif(v_row ->> 'requested_seat', '')::int end);
  end loop;

  perform private.notify(case when v_wait then 'waitlist' else 'reservation' end,
    case when v_wait then 'Inscription en liste d''attente' else 'Nouvelle réservation' end,
    private.trip_label(v_trip.id) || ' · ' || v_booker_name || ' · ' || v_booker_phone || ' · '
      || v_n || ' passager(s) · ' || case v_method when 'wave' then 'Wave' when 'orange_money' then 'Orange Money' else 'Mixx' end
      || case when v_plan = 'deposit' then ' · acompte' else '' end,
    v_trip.id, null, v_booking_id, false);

  return jsonb_build_object('booking_id', v_booking_id, 'code', v_code, 'waitlisted', v_wait,
    'pay_until', v_pay_until, 'passengers', v_out);
end;
$$;

-- -----------------------------------------------------------------------------
-- passenger_login(phone, code) → booking_id[] (vide si rien ne correspond)
-- La limitation de débit des échecs est faite par l'appelant (hit_rate_limit).
-- -----------------------------------------------------------------------------
create or replace function public.passenger_login(p_phone text, p_code text)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(b.id order by b.created_at), '{}')
  from public.bookings b
  where b.booker_phone = p_phone and private.code_matches(p_code, b.code_hash);
$$;

-- -----------------------------------------------------------------------------
-- passenger_get_bookings(booking_ids) : vue « Mes billets »
-- -----------------------------------------------------------------------------
create or replace function public.passenger_get_bookings(p_booking_ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'booking_id', b.id,
    'booker_name', b.booker_name,
    'booker_phone', b.booker_phone,
    'payment_method', b.payment_method,
    'payment_plan', b.payment_plan,
    'created_at', b.created_at,
    'passengers', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id,
        'legacy_id', p.legacy_id,
        'full_name', p.full_name,
        'phone', p.phone,
        'status', private.status_of(p.id),
        'state', p.state,
        'price', p.price,
        'credit', p.credit,
        'paid_amount', p.paid_amount,
        'requested_seat', p.requested_seat,
        'seat_no', (select s.seat_no from public.trip_seats s where s.passenger_id = p.id),
        'pay_until', p.pay_until,
        'balance_deadline', coalesce(p.balance_deadline_override, t.balance_deadline),
        'boarded_at', p.boarded_at,
        'stop', jsonb_build_object('id', st.id, 'name', st.name, 'position', st.position),
        'boarding_point', jsonb_build_object('id', bp.id, 'name', bp.name),
        'has_pending_declaration', private.has_pending_declaration(p.id),
        'trip', private.public_trip_summary(t) || jsonb_build_object('deleted', t.deleted_at is not null)
      ) order by p.created_at, p.id), '[]')
      from public.passengers p
      join public.trips t on t.id = p.trip_id
      join public.trip_stops st on st.id = p.stop_id
      join public.boarding_points bp on bp.id = p.boarding_point_id
      where p.booking_id = b.id
    ),
    'seat_maps', (
      select coalesce(jsonb_object_agg(x.trip_id, private.public_seat_map(x.trip_id)), '{}')
      from (select distinct p.trip_id from public.passengers p where p.booking_id = b.id) x
    )
  ) order by b.created_at desc), '[]')
  from public.bookings b
  where b.id = any(p_booking_ids);
$$;

-- -----------------------------------------------------------------------------
-- passenger_choose_seat(booking_id, passenger_id, seat_no)
--  • passager en attente (non expiré) : change son siège DEMANDÉ ;
--  • passager assis : déplacement immédiat si le siège est libre, claim_at = now().
-- -----------------------------------------------------------------------------
create or replace function public.passenger_choose_seat(p_booking_id uuid, p_passenger_id uuid, p_seat_no int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.passengers;
  v_t public.trips;
  v_status text;
begin
  perform private.begin_action('Choix de place par le passager', 'passenger');
  select * into v_p from public.passengers where id = p_passenger_id and booking_id = p_booking_id;
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
  perform private.lock_trips(array[v_p.trip_id]);
  select * into v_p from public.passengers where id = p_passenger_id;
  select * into v_t from public.trips where id = v_p.trip_id;

  v_status := private.status_of(v_p.id);
  if v_t.deleted_at is not null or v_p.boarded_at is not null or v_t.departure_at <= now()
     or v_p.state not in ('awaiting_payment', 'seated') or v_status = 'expired' then
    perform private.fail('BDT_SEAT_CHOICE_CLOSED');
  end if;
  if not exists (select 1 from public.trip_seats s where s.trip_id = v_t.id and s.seat_no = p_seat_no
                 and s.passenger_id is null and s.blocked_reason is null) then
    perform private.fail('BDT_SEAT_TAKEN', jsonb_build_object('seat_no', p_seat_no));
  end if;
  if exists (select 1 from public.passengers q where q.booking_id = p_booking_id and q.id <> v_p.id
             and q.state = 'awaiting_payment' and q.requested_seat = p_seat_no and private.is_active(q.id)) then
    perform private.fail('BDT_SEAT_DUPLICATE_IN_GROUP', jsonb_build_object('seat_no', p_seat_no));
  end if;

  if v_p.state = 'seated' then
    update public.trip_seats set passenger_id = null, assigned_at = null where passenger_id = v_p.id;
    update public.trip_seats set passenger_id = v_p.id, assigned_at = now()
      where trip_id = v_t.id and seat_no = p_seat_no;
    update public.passengers set requested_seat = p_seat_no, claim_at = now() where id = v_p.id;
  else
    update public.passengers set requested_seat = p_seat_no where id = v_p.id;
  end if;
  return jsonb_build_object('seat_no', p_seat_no, 'seated', v_p.state = 'seated');
end;
$$;

-- -----------------------------------------------------------------------------
-- passenger_declare_payment(booking_id, passenger_ids, method, reference)
-- « J'ai déjà payé » : une déclaration pour un ou plusieurs passagers du groupe.
-- Sans effet sur le montant versé : seul l'admin enregistre un versement.
-- -----------------------------------------------------------------------------
create or replace function public.passenger_declare_payment(
  p_booking_id uuid,
  p_passenger_ids uuid[],
  p_method public.payment_method,
  p_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref text := btrim(coalesce(p_reference, ''));
  v_trip_ids uuid[];
  v_p public.passengers;
  v_status text;
  v_late boolean := false;
  v_id uuid;
  v_booking public.bookings;
  v_names text;
begin
  perform private.begin_action('Déclaration de paiement', 'passenger');
  if length(v_ref) not between 1 and 90 then perform private.fail('BDT_INVALID_INPUT', '{"field":"reference"}'); end if;
  if coalesce(cardinality(p_passenger_ids), 0) = 0 then perform private.fail('BDT_INVALID_INPUT'); end if;
  select * into v_booking from public.bookings where id = p_booking_id;
  if not found
     or (select count(*) from public.passengers p where p.id = any(p_passenger_ids) and p.booking_id = p_booking_id)
        <> (select count(distinct x) from unnest(p_passenger_ids) x) then
    perform private.fail('BDT_NOT_FOUND');
  end if;

  select array_agg(distinct p.trip_id) into v_trip_ids from public.passengers p where p.id = any(p_passenger_ids);
  perform private.lock_trips(v_trip_ids);

  for v_p in select * from public.passengers where id = any(p_passenger_ids) loop
    v_status := private.status_of(v_p.id);
    if v_status in ('cancelled', 'refunded') then perform private.fail('BDT_PASSENGER_CANCELLED'); end if;
    if v_status = 'waitlisted' then perform private.fail('BDT_PASSENGER_WAITLISTED'); end if;
    if v_status = 'paid_no_seat' then perform private.fail('BDT_NO_SEAT'); end if;
    if v_status = 'balance_suspended' then perform private.fail('BDT_BALANCE_SUSPENDED'); end if;
    if v_status = 'payment_to_verify' then perform private.fail('BDT_DECLARATION_PENDING'); end if;
    if v_p.paid_amount >= v_p.price then perform private.fail('BDT_ALREADY_PAID'); end if;
    if v_status = 'expired' then v_late := true; end if;
  end loop;

  insert into public.payment_declarations (booking_id, method, reference, is_late)
  values (p_booking_id, p_method, v_ref, v_late)
  returning id into v_id;
  insert into public.declaration_passengers (declaration_id, passenger_id)
  select v_id, x from unnest(p_passenger_ids) x group by x;

  select string_agg(p.full_name, ', ' order by p.created_at) into v_names
  from public.passengers p where p.id = any(p_passenger_ids);
  perform private.notify(case when v_late then 'payment_declared_late' else 'payment_declared' end,
    case when v_late then 'Paiement signalé après expiration' else 'Paiement à vérifier' end,
    private.trip_label(v_booking.trip_id) || ' · ' || v_names || ' · Contact ' || v_booking.booker_phone
      || ' · ' || case p_method when 'wave' then 'Wave' when 'orange_money' then 'Orange Money' else 'Mixx' end
      || ' · réf. ' || v_ref,
    v_booking.trip_id, null, p_booking_id, true);

  return jsonb_build_object('declaration_id', v_id, 'is_late', v_late);
end;
$$;

-- -----------------------------------------------------------------------------
-- passenger_rotate_codes(phone) : « code oublié »
-- Nouveau code pour les 3 réservations les plus récentes ayant au moins un
-- passager actif (non annulé, non expiré). Renvoie [{booking_id, code}].
-- Les anciens codes cessent de fonctionner.
-- -----------------------------------------------------------------------------
create or replace function public.passenger_rotate_codes(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_b record;
  v_code text;
  v_out jsonb := '[]';
begin
  perform private.begin_action('Code oublié : nouveau code', 'passenger');
  for v_b in
    select b.id from public.bookings b
    where b.booker_phone = p_phone
      and exists (select 1 from public.passengers p where p.booking_id = b.id and private.is_active(p.id))
    order by b.created_at desc
    limit 3
  loop
    v_code := private.generate_code();
    update public.bookings set code_hash = private.hash_code(v_code), code_rotated_at = now() where id = v_b.id;
    v_out := v_out || jsonb_build_object('booking_id', v_b.id, 'code', v_code);
  end loop;
  return v_out;
end;
$$;

-- -----------------------------------------------------------------------------
-- submit_rating(voter_hash, score) → 'ok' | 'duplicate'
-- -----------------------------------------------------------------------------
create or replace function public.submit_rating(p_voter_hash text, p_score int)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(length(p_voter_hash), 0) not between 16 and 200 or p_score is null or p_score not between 1 and 5 then
    perform private.fail('BDT_INVALID_INPUT');
  end if;
  insert into public.ratings (voter_hash, score) values (p_voter_hash, p_score)
  on conflict (voter_hash) do nothing;
  return case when found then 'ok' else 'duplicate' end;
end;
$$;

-- Limitation de débit, appelée par le serveur Next (service_role).
create or replace function public.rate_limit_hit(p_bucket text, p_max int, p_window_seconds int)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select private.hit_rate_limit(p_bucket, p_max, p_window_seconds);
$$;

-- -----------------------------------------------------------------------------
-- Droits
-- -----------------------------------------------------------------------------
revoke all on function
  public.get_public_settings(), public.get_public_trips(), public.get_public_trip(text),
  public.get_public_rating_stats(), public.passenger_reserve(jsonb), public.passenger_login(text, text),
  public.passenger_get_bookings(uuid[]), public.passenger_choose_seat(uuid, uuid, int),
  public.passenger_declare_payment(uuid, uuid[], public.payment_method, text),
  public.passenger_rotate_codes(text), public.submit_rating(text, int), public.rate_limit_hit(text, int, int)
  from public, anon, authenticated;

grant execute on function
  public.get_public_settings(), public.get_public_trips(), public.get_public_trip(text),
  public.get_public_rating_stats()
  to anon, authenticated, service_role;

grant execute on function
  public.passenger_reserve(jsonb), public.passenger_login(text, text),
  public.passenger_get_bookings(uuid[]), public.passenger_choose_seat(uuid, uuid, int),
  public.passenger_declare_payment(uuid, uuid[], public.payment_method, text),
  public.passenger_rotate_codes(text), public.submit_rating(text, int), public.rate_limit_hit(text, int, int)
  to service_role;

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.is_owner() to authenticated;
