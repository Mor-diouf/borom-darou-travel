-- =============================================================================
-- 0013 — Fonctions d'administration (authenticated + contrôle du rôle)
-- ARCHITECTURE §6.3, §7.4
--
-- Matrice des rôles : l'agent gère les passagers, versements, sièges, pointage ;
-- seul l'owner annule une réservation, consigne un remboursement, annule un
-- versement, gère les voyages, les réglages et l'équipe.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Aides
-- -----------------------------------------------------------------------------

-- Verrouille le voyage d'un passager puis relit la fiche (état à jour).
create or replace function private.lock_passenger(p_passenger_id uuid)
returns public.passengers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.passengers;
begin
  select * into v_p from public.passengers where id = p_passenger_id;
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
  perform private.lock_trips(array[v_p.trip_id]);
  select * into v_p from public.passengers where id = p_passenger_id;
  return v_p;
end;
$$;

-- Verrouille un voyage et contrôle sa version (verrou optimiste des formulaires).
create or replace function private.lock_trip_version(p_trip_id uuid, p_version int)
returns public.trips
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.trips;
begin
  perform private.lock_trips(array[p_trip_id]);
  select * into v_t from public.trips where id = p_trip_id;
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
  if p_version is distinct from v_t.version then perform private.fail('BDT_VERSION_CONFLICT'); end if;
  return v_t;
end;
$$;

-- Arrêts et points d'un voyage copiés depuis le modèle de son sens.
create or replace function private.build_trip_route(p_trip_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_origin public.trip_origin;
  v_stop record;
begin
  select origin into v_origin from public.trips where id = p_trip_id;
  insert into public.trip_stops (trip_id, position, name, fare)
  select p_trip_id, s.position, s.name, s.fare
  from public.route_template_stops s where s.origin = v_origin order by s.position;

  if v_origin = 'Ziguinchor' then
    insert into public.boarding_points (trip_id, stop_id, name, position)
    select p_trip_id, null, p.name, p.position
    from public.route_template_points p where p.origin = v_origin and p.stop_name is null;
  else
    for v_stop in select * from public.trip_stops where trip_id = p_trip_id order by position loop
      insert into public.boarding_points (trip_id, stop_id, name, position)
      select p_trip_id, v_stop.id, p.name, p.position
      from public.route_template_points p
      where p.origin = v_origin and lower(btrim(p.stop_name)) = lower(btrim(v_stop.name));
      if not found then
        insert into public.boarding_points (trip_id, stop_id, name, position)
        values (p_trip_id, v_stop.id, v_stop.name, 1);
      end if;
    end loop;
  end if;
end;
$$;

create or replace function private.release_seat(p_passenger_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.trip_seats set passenger_id = null, assigned_at = null where passenger_id = p_passenger_id;
$$;

-- -----------------------------------------------------------------------------
-- Voyages (owner)
-- payload = { bus_label, origin, departure_at, boarding_time?, registration_closes_at?,
--             deposit_deadline?, balance_deadline?, capacity, is_published? }
-- -----------------------------------------------------------------------------
create or replace function public.admin_create_trip(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_s public.public_settings;
  v_origin public.trip_origin;
  v_dep timestamptz;
  v_default timestamptz;
  v_id uuid;
  v_capacity int;
begin
  perform private.begin_action('Création d''un voyage');
  select * into v_s from public.public_settings where id = 1;
  begin
    v_origin := (p_payload ->> 'origin')::public.trip_origin;
    v_dep := (p_payload ->> 'departure_at')::timestamptz;
    v_capacity := (p_payload ->> 'capacity')::int;
  exception when others then
    perform private.fail('BDT_INVALID_INPUT');
  end;
  if v_origin is null or v_dep is null or v_capacity is null then perform private.fail('BDT_INVALID_INPUT'); end if;
  if v_dep <= now() then perform private.fail('BDT_DEADLINE_IN_PAST'); end if;
  v_default := v_dep - interval '1 hour';

  begin
    insert into public.trips (bus_label, origin, departure_at, boarding_time, registration_closes_at,
      deposit_deadline, balance_deadline, capacity, deposit_amount, payment_window_minutes,
      is_published, created_by, updated_by)
    values (
      btrim(p_payload ->> 'bus_label'), v_origin, v_dep,
      coalesce((p_payload ->> 'boarding_time')::time,
               (select r.default_boarding_time from public.route_templates r where r.origin = v_origin)),
      coalesce((p_payload ->> 'registration_closes_at')::timestamptz, v_default),
      coalesce((p_payload ->> 'deposit_deadline')::timestamptz, v_default),
      coalesce((p_payload ->> 'balance_deadline')::timestamptz, v_default),
      v_capacity, v_s.deposit_amount, v_s.payment_window_minutes,
      coalesce((p_payload ->> 'is_published')::boolean, false), v_uid, v_uid)
    returning id into v_id;
  exception
    when unique_violation then perform private.fail('BDT_BUS_ALREADY_SCHEDULED');
    when check_violation or not_null_violation or invalid_datetime_format or invalid_text_representation then
      perform private.fail('BDT_INVALID_INPUT');
  end;

  perform private.build_trip_route(v_id);
  insert into public.trip_seats (trip_id, seat_no) select v_id, g from generate_series(1, v_capacity) g;
  return jsonb_build_object('id', v_id, 'version', 0);
end;
$$;

-- payload : champs à modifier parmi bus_label, origin, departure_at, boarding_time,
-- registration_closes_at, deposit_deadline, balance_deadline, capacity,
-- deposit_amount, payment_window_minutes, is_published.
create or replace function public.admin_update_trip(p_trip_id uuid, p_version int, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_old public.trips;
  v_new public.trips;
  v_seat record;
  v_to smallint;
  v_before int;
begin
  perform private.begin_action('Modification du voyage');
  v_old := private.lock_trip_version(p_trip_id, p_version);
  if v_old.deleted_at is not null then perform private.fail('BDT_TRIP_DELETED'); end if;
  begin
    v_new := jsonb_populate_record(v_old, p_payload - array['id', 'legacy_id', 'bus_number', 'deleted_at',
      'version', 'created_at', 'created_by', 'updated_at', 'updated_by']);
  exception when others then
    perform private.fail('BDT_INVALID_INPUT');
  end;
  v_before := private.free_seats(p_trip_id);

  -- Sens : modifiable seulement sans aucun passager ; l'itinéraire est recréé.
  if v_new.origin is distinct from v_old.origin then
    if exists (select 1 from public.passengers p where p.trip_id = p_trip_id) then
      perform private.fail('BDT_ORIGIN_LOCKED');
    end if;
    delete from public.boarding_points where trip_id = p_trip_id;
    delete from public.trip_stops where trip_id = p_trip_id;
  end if;

  -- Capacité : les passagers assis au-delà sont replacés sur les sièges libres.
  if v_new.capacity is null or v_new.capacity not between 1 and 200 then perform private.fail('BDT_INVALID_INPUT'); end if;
  if v_new.capacity < v_old.capacity then
    for v_seat in
      select s.seat_no, s.passenger_id from public.trip_seats s
      where s.trip_id = p_trip_id and s.seat_no > v_new.capacity and s.passenger_id is not null
      order by s.seat_no
    loop
      select min(s.seat_no) into v_to from public.trip_seats s
      where s.trip_id = p_trip_id and s.seat_no <= v_new.capacity and s.passenger_id is null and s.blocked_reason is null;
      if v_to is null then perform private.fail('BDT_CAPACITY_TOO_SMALL'); end if;
      update public.trip_seats set passenger_id = null, assigned_at = null where trip_id = p_trip_id and seat_no = v_seat.seat_no;
      update public.trip_seats set passenger_id = v_seat.passenger_id, assigned_at = now()
        where trip_id = p_trip_id and seat_no = v_to;
      perform private.notify('seat_review', 'Siège à revoir',
        private.trip_label(p_trip_id) || ' · ' || (select full_name from public.passengers where id = v_seat.passenger_id)
          || ' · Siège ' || v_seat.seat_no || ' supprimé (capacité réduite) · Place attribuée ' || v_to,
        p_trip_id, v_seat.passenger_id, null, false);
    end loop;
    delete from public.trip_seats where trip_id = p_trip_id and seat_no > v_new.capacity;
    update public.passengers set requested_seat = null where trip_id = p_trip_id and requested_seat > v_new.capacity;
  elsif v_new.capacity > v_old.capacity then
    insert into public.trip_seats (trip_id, seat_no)
    select p_trip_id, g from generate_series(v_old.capacity + 1, v_new.capacity) g;
  end if;

  begin
    update public.trips set
      bus_label = btrim(v_new.bus_label), origin = v_new.origin, departure_at = v_new.departure_at,
      boarding_time = v_new.boarding_time, registration_closes_at = v_new.registration_closes_at,
      deposit_deadline = v_new.deposit_deadline, balance_deadline = v_new.balance_deadline,
      capacity = v_new.capacity, deposit_amount = v_new.deposit_amount,
      payment_window_minutes = v_new.payment_window_minutes, is_published = v_new.is_published,
      version = version + 1, updated_by = v_uid
    where id = p_trip_id;
  exception
    when unique_violation then perform private.fail('BDT_BUS_ALREADY_SCHEDULED');
    when check_violation or not_null_violation then perform private.fail('BDT_INVALID_INPUT');
  end;

  if v_new.origin is distinct from v_old.origin then
    perform private.build_trip_route(p_trip_id);
  end if;
  perform private.fill_alert(p_trip_id, v_before);
  return jsonb_build_object('id', p_trip_id, 'version', v_old.version + 1);
end;
$$;

-- stops = [{ id?, name, fare }] dans l'ordre de la route. Un arrêt absent de la
-- liste est supprimé (refusé s'il est utilisé). Les tarifs des inscrits ne changent pas.
create or replace function public.admin_save_stops(p_trip_id uuid, p_version int, p_stops jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_t public.trips;
  v_old public.trip_stops;
  v_e record;
  v_id uuid;
  v_name text;
  v_fare int;
begin
  perform private.begin_action('Arrêts et tarifs du voyage');
  v_t := private.lock_trip_version(p_trip_id, p_version);
  if v_t.deleted_at is not null then perform private.fail('BDT_TRIP_DELETED'); end if;
  if jsonb_typeof(p_stops) is distinct from 'array' or jsonb_array_length(p_stops) = 0 then
    perform private.fail('BDT_INVALID_INPUT');
  end if;

  -- Suppressions
  for v_old in
    select * from public.trip_stops s where s.trip_id = p_trip_id
      and s.id::text not in (select coalesce(e ->> 'id', '') from jsonb_array_elements(p_stops) e)
  loop
    if exists (select 1 from public.passengers p where p.stop_id = v_old.id) then
      perform private.fail('BDT_STOP_IN_USE', jsonb_build_object('stop', v_old.name));
    end if;
    delete from public.boarding_points where stop_id = v_old.id;
    delete from public.trip_stops where id = v_old.id;
  end loop;

  -- Positions provisoires (contrainte d'unicité différée jusqu'à la fin de la transaction)
  for v_e in select e, ord::int as ord from jsonb_array_elements(p_stops) with ordinality as a(e, ord) loop
    v_name := btrim(coalesce(v_e.e ->> 'name', ''));
    begin
      v_fare := (v_e.e ->> 'fare')::int;
    exception when others then
      perform private.fail('BDT_INVALID_INPUT', jsonb_build_object('stop', v_name));
    end;
    if length(v_name) not between 1 and 70 or v_fare is null or v_fare < 0 then
      perform private.fail('BDT_INVALID_INPUT', jsonb_build_object('stop', v_name));
    end if;
    v_id := nullif(v_e.e ->> 'id', '')::uuid;
    begin
      if v_id is not null then
        select * into v_old from public.trip_stops where id = v_id and trip_id = p_trip_id;
        if not found then perform private.fail('BDT_NOT_FOUND'); end if;
        if v_old.name <> v_name and exists (select 1 from public.passengers p where p.stop_id = v_id) then
          perform private.fail('BDT_STOP_IN_USE', jsonb_build_object('stop', v_old.name));
        end if;
        update public.trip_stops set name = v_name, fare = v_fare, position = v_e.ord where id = v_id;
      else
        insert into public.trip_stops (trip_id, position, name, fare)
        values (p_trip_id, v_e.ord, v_name, v_fare) returning id into v_id;
        if v_t.origin = 'Dakar' then
          insert into public.boarding_points (trip_id, stop_id, name, position) values (p_trip_id, v_id, v_name, 1);
        end if;
      end if;
    exception when unique_violation then
      perform private.fail('BDT_INVALID_INPUT', jsonb_build_object('stop', v_name));
    end;
  end loop;

  update public.trips set version = version + 1, updated_by = v_uid where id = p_trip_id;
  return jsonb_build_object('id', p_trip_id, 'version', v_t.version + 1);
end;
$$;

-- points = [{ id?, stop_id (null depuis Ziguinchor), name, is_active? }].
-- Un point absent de la liste est supprimé ; s'il est utilisé, il faut le désactiver.
create or replace function public.admin_save_boarding_points(p_trip_id uuid, p_version int, p_points jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_t public.trips;
  v_old public.boarding_points;
  v_e record;
  v_id uuid;
  v_stop uuid;
  v_name text;
begin
  perform private.begin_action('Points d''embarquement du voyage');
  v_t := private.lock_trip_version(p_trip_id, p_version);
  if v_t.deleted_at is not null then perform private.fail('BDT_TRIP_DELETED'); end if;
  if jsonb_typeof(p_points) is distinct from 'array' then perform private.fail('BDT_INVALID_INPUT'); end if;

  for v_old in
    select * from public.boarding_points b where b.trip_id = p_trip_id
      and b.id::text not in (select coalesce(e ->> 'id', '') from jsonb_array_elements(p_points) e)
  loop
    if exists (select 1 from public.passengers p where p.boarding_point_id = v_old.id) then
      perform private.fail('BDT_POINT_IN_USE', jsonb_build_object('point', v_old.name));
    end if;
    delete from public.boarding_points where id = v_old.id;
  end loop;

  for v_e in
    select e, row_number() over (partition by e ->> 'stop_id' order by ord)::int as pos
    from jsonb_array_elements(p_points) with ordinality as a(e, ord)
  loop
    v_name := btrim(coalesce(v_e.e ->> 'name', ''));
    v_stop := nullif(v_e.e ->> 'stop_id', '')::uuid;
    if length(v_name) not between 1 and 80
       or (v_t.origin = 'Ziguinchor' and v_stop is not null)
       or (v_t.origin = 'Dakar' and not exists (select 1 from public.trip_stops s where s.id = v_stop and s.trip_id = p_trip_id)) then
      perform private.fail('BDT_INVALID_INPUT', jsonb_build_object('point', v_name));
    end if;
    v_id := nullif(v_e.e ->> 'id', '')::uuid;
    begin
      if v_id is not null then
        select * into v_old from public.boarding_points where id = v_id and trip_id = p_trip_id;
        if not found then perform private.fail('BDT_NOT_FOUND'); end if;
        if v_old.stop_id is distinct from v_stop
           and exists (select 1 from public.passengers p where p.boarding_point_id = v_id) then
          perform private.fail('BDT_POINT_IN_USE', jsonb_build_object('point', v_old.name));
        end if;
        update public.boarding_points
          set stop_id = v_stop, name = v_name, position = v_e.pos,
              is_active = coalesce((v_e.e ->> 'is_active')::boolean, true)
          where id = v_id;
      else
        insert into public.boarding_points (trip_id, stop_id, name, position, is_active)
        values (p_trip_id, v_stop, v_name, v_e.pos, coalesce((v_e.e ->> 'is_active')::boolean, true));
      end if;
    exception when unique_violation then
      perform private.fail('BDT_INVALID_INPUT', jsonb_build_object('point', v_name));
    end;
  end loop;

  update public.trips set version = version + 1, updated_by = v_uid where id = p_trip_id;
  return jsonb_build_object('id', p_trip_id, 'version', v_t.version + 1);
end;
$$;

create or replace function public.admin_set_seat_blocked(p_trip_id uuid, p_seat_no int, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_seat public.trip_seats;
  v_before int;
begin
  perform private.begin_action(case when p_reason is null then 'Siège débloqué' else 'Siège bloqué' end);
  perform private.lock_trips(array[p_trip_id]);
  select * into v_seat from public.trip_seats where trip_id = p_trip_id and seat_no = p_seat_no;
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
  v_before := private.free_seats(p_trip_id);
  if nullif(btrim(p_reason), '') is not null then
    if v_seat.passenger_id is not null then perform private.fail('BDT_SEAT_UNAVAILABLE', jsonb_build_object('seat_no', p_seat_no)); end if;
    update public.trip_seats set blocked_reason = left(btrim(p_reason), 80) where trip_id = p_trip_id and seat_no = p_seat_no;
  else
    update public.trip_seats set blocked_reason = null where trip_id = p_trip_id and seat_no = p_seat_no;
  end if;
  update public.trips set version = version + 1, updated_by = v_uid where id = p_trip_id;
  perform private.fill_alert(p_trip_id, v_before);
end;
$$;

-- Corbeille : un voyage supprimé disparaît du public ; restauré, il redevient privé.
create or replace function public.admin_delete_trip(p_trip_id uuid, p_version int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_t public.trips;
begin
  perform private.begin_action('Voyage mis à la corbeille');
  v_t := private.lock_trip_version(p_trip_id, p_version);
  if v_t.deleted_at is not null then perform private.fail('BDT_VERSION_CONFLICT'); end if;
  update public.trips set deleted_at = now(), is_published = false, version = version + 1, updated_by = v_uid
  where id = p_trip_id;
end;
$$;

create or replace function public.admin_restore_trip(p_trip_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_t public.trips;
begin
  perform private.begin_action('Voyage restauré');
  perform private.lock_trips(array[p_trip_id]);
  select * into v_t from public.trips where id = p_trip_id;
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
  if v_t.deleted_at is null then perform private.fail('BDT_VERSION_CONFLICT'); end if;
  begin
    update public.trips set deleted_at = null, is_published = false, version = version + 1, updated_by = v_uid
    where id = p_trip_id;
  exception when unique_violation then
    perform private.fail('BDT_BUS_ALREADY_SCHEDULED');
  end;
  return jsonb_build_object('id', p_trip_id, 'version', v_t.version + 1);
end;
$$;

-- -----------------------------------------------------------------------------
-- Passagers (agent)
-- -----------------------------------------------------------------------------

-- payload = { full_name, phone, stop_id, boarding_point_id, requested_seat?, method,
--             plan?, booker_name?, booker_phone?,
--             payment?: { reference, paid_at, amount, method? } }
create or replace function public.admin_add_passenger(p_trip_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_t public.trips;
  v_stop public.trip_stops;
  v_name text := btrim(coalesce(p_payload ->> 'full_name', ''));
  v_phone text := p_payload ->> 'phone';
  v_seat int := nullif(p_payload ->> 'requested_seat', '')::int;
  v_method public.payment_method;
  v_code text := private.generate_code();
  v_booking uuid;
  v_pid uuid;
  v_pay jsonb;
begin
  perform private.begin_action('Ajout manuel d''un passager');
  select * into v_t from public.trips where id = p_trip_id;
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
  perform private.lock_trips(private.departure_trip_ids(array[p_trip_id]));
  select * into v_t from public.trips where id = p_trip_id;
  if v_t.deleted_at is not null then perform private.fail('BDT_TRIP_DELETED'); end if;

  begin
    v_method := coalesce(p_payload ->> 'method', 'wave')::public.payment_method;
    select * into v_stop from public.trip_stops where trip_id = p_trip_id and id = (p_payload ->> 'stop_id')::uuid;
  exception when invalid_text_representation then
    perform private.fail('BDT_INVALID_INPUT');
  end;
  if length(v_name) not between 1 and 90 then perform private.fail('BDT_INVALID_NAME'); end if;
  if coalesce(v_phone, '') !~ '^[0-9]{9}$' then perform private.fail('BDT_INVALID_PHONE'); end if;
  if v_stop.id is null or v_stop.fare <= 0 then perform private.fail('BDT_STOP_UNAVAILABLE'); end if;
  if not private.point_valid_for_stop(p_trip_id, v_stop.id, nullif(p_payload ->> 'boarding_point_id', '')::uuid) then
    perform private.fail('BDT_INVALID_BOARDING_POINT');
  end if;
  if private.has_active_duplicate(p_trip_id, v_phone, v_name) then perform private.fail('BDT_DUPLICATE_PASSENGER'); end if;
  if v_seat is not null and not exists (select 1 from public.trip_seats s where s.trip_id = p_trip_id
       and s.seat_no = v_seat and s.passenger_id is null and s.blocked_reason is null) then
    perform private.fail('BDT_SEAT_UNAVAILABLE', jsonb_build_object('seat_no', v_seat));
  end if;

  insert into public.bookings (trip_id, booker_name, booker_phone, code_hash, payment_method, payment_plan,
    policy_version, terms_text, consent_mode, created_by)
  values (p_trip_id, coalesce(nullif(btrim(p_payload ->> 'booker_name'), ''), v_name),
    coalesce(nullif(p_payload ->> 'booker_phone', ''), v_phone), private.hash_code(v_code), v_method,
    coalesce(p_payload ->> 'plan', 'full')::public.payment_plan, 'admin',
    'Ajout manuel par l''administration', 'admin', v_uid)
  returning id into v_booking;

  insert into public.passengers (booking_id, trip_id, full_name, phone, stop_id, boarding_point_id,
    price, state, requested_seat, pay_until)
  values (v_booking, p_trip_id, v_name, v_phone, v_stop.id, (p_payload ->> 'boarding_point_id')::uuid,
    v_stop.fare, 'awaiting_payment', v_seat, now() + make_interval(mins => v_t.payment_window_minutes))
  returning id into v_pid;

  perform private.notify('passenger_added', 'Passager ajouté',
    private.trip_label(p_trip_id) || ' · ' || v_name || ' · ' || v_phone, p_trip_id, v_pid, v_booking, false);

  if p_payload ? 'payment' and jsonb_typeof(p_payload -> 'payment') = 'object' then
    v_pay := private.record_payment('admin', v_booking,
      coalesce(p_payload -> 'payment' ->> 'method', v_method::text)::public.payment_method,
      p_payload -> 'payment' ->> 'reference', (p_payload -> 'payment' ->> 'paid_at')::timestamptz,
      jsonb_build_array(jsonb_build_object('passenger_id', v_pid, 'amount', (p_payload -> 'payment' ->> 'amount')::int)),
      v_uid);
    if (v_pay ->> 'ok')::boolean is not true then
      perform private.fail(v_pay ->> 'error');
    end if;
  end if;

  return jsonb_build_object('booking_id', v_booking, 'passenger_id', v_pid, 'code', v_code, 'payment', v_pay);
end;
$$;

-- payload = { full_name?, phone?, stop_id?, boarding_point_id? }
-- Le tarif suit l'arrêt tant qu'aucun versement n'a été reçu ; ensuite il est figé.
create or replace function public.admin_update_passenger(p_passenger_id uuid, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_p public.passengers;
  v_name text;
  v_phone text;
  v_stop public.trip_stops;
  v_point uuid;
begin
  perform private.begin_action('Fiche passager modifiée');
  v_p := private.lock_passenger(p_passenger_id);
  perform private.lock_trips(private.departure_trip_ids(array[v_p.trip_id]));
  if v_p.state = 'cancelled' then perform private.fail('BDT_PASSENGER_CANCELLED'); end if;

  v_name := btrim(coalesce(p_payload ->> 'full_name', v_p.full_name));
  v_phone := coalesce(p_payload ->> 'phone', v_p.phone);
  begin
    select * into v_stop from public.trip_stops
    where trip_id = v_p.trip_id and id = coalesce((p_payload ->> 'stop_id')::uuid, v_p.stop_id);
    v_point := coalesce((p_payload ->> 'boarding_point_id')::uuid, v_p.boarding_point_id);
  exception when invalid_text_representation then
    perform private.fail('BDT_INVALID_INPUT');
  end;
  if length(v_name) not between 1 and 90 then perform private.fail('BDT_INVALID_NAME'); end if;
  if v_phone !~ '^[0-9]{9}$' then perform private.fail('BDT_INVALID_PHONE'); end if;
  if v_stop.id is null or (v_stop.id <> v_p.stop_id and v_stop.fare <= 0) then perform private.fail('BDT_STOP_UNAVAILABLE'); end if;
  if v_point <> v_p.boarding_point_id or v_stop.id <> v_p.stop_id then
    if not private.point_valid_for_stop(v_p.trip_id, v_stop.id, v_point) then
      perform private.fail('BDT_INVALID_BOARDING_POINT');
    end if;
  end if;
  if (v_phone <> v_p.phone or private.normalize_name(v_name) <> private.normalize_name(v_p.full_name))
     and v_p.state <> 'paid_no_seat'
     and private.has_active_duplicate(v_p.trip_id, v_phone, v_name, v_p.id) then
    perform private.fail('BDT_DUPLICATE_PASSENGER');
  end if;

  update public.passengers set
    full_name = v_name, phone = v_phone, stop_id = v_stop.id, boarding_point_id = v_point,
    price = case when v_p.paid_amount = 0 and v_stop.id <> v_p.stop_id then v_stop.fare else price end
  where id = v_p.id;
end;
$$;

create or replace function public.admin_record_payment(
  p_booking_id uuid,
  p_method public.payment_method,
  p_reference text,
  p_paid_at timestamptz,
  p_allocations jsonb,
  p_declaration_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
begin
  perform private.begin_action('Versement vérifié');
  return private.record_payment('admin', p_booking_id, p_method, p_reference, p_paid_at, p_allocations,
    v_uid, null, p_declaration_id);
end;
$$;

create or replace function public.admin_reject_declaration(p_declaration_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
begin
  perform private.begin_action('Déclaration de paiement rejetée');
  update public.payment_declarations
    set status = 'rejected', handled_by = v_uid, handled_at = now(), reject_reason = left(nullif(btrim(p_reason), ''), 300)
    where id = p_declaration_id and status = 'pending';
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
end;
$$;

-- Annule une saisie erronée (owner). Le passager qui n'a plus rien versé perd son
-- siège et repasse « en attente » avec un délai échu (l'admin peut le relancer).
create or replace function public.admin_void_payment(p_payment_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_pay public.payments;
  v_a record;
  v_released int := 0;
begin
  perform private.begin_action('Versement annulé');
  if length(btrim(coalesce(p_reason, ''))) = 0 then perform private.fail('BDT_INVALID_INPUT', '{"field":"reason"}'); end if;
  select * into v_pay from public.payments where id = p_payment_id;
  if not found or v_pay.voided_at is not null then perform private.fail('BDT_NOT_FOUND'); end if;
  perform private.lock_trips((select array_agg(distinct p.trip_id) from public.payment_allocations a
    join public.passengers p on p.id = a.passenger_id where a.payment_id = p_payment_id));

  for v_a in
    select a.amount, p.* from public.payment_allocations a join public.passengers p on p.id = a.passenger_id
    where a.payment_id = p_payment_id
  loop
    if v_a.boarded_at is not null then perform private.fail('BDT_ALREADY_BOARDED'); end if;
    if v_a.paid_amount - v_a.amount <= 0 and v_a.state in ('seated', 'paid_no_seat') then
      perform private.release_seat(v_a.id);
      update public.passengers set paid_amount = 0, state = 'awaiting_payment', claim_at = null, pay_until = now()
      where id = v_a.id;
      v_released := v_released + 1;
    else
      update public.passengers set paid_amount = greatest(0, paid_amount - v_a.amount) where id = v_a.id;
    end if;
  end loop;

  update public.payments set voided_at = now(), voided_by = v_uid, void_reason = left(btrim(p_reason), 300)
  where id = p_payment_id;

  perform private.notify('payment_voided', 'Versement annulé',
    (select private.trip_label(b.trip_id) from public.bookings b where b.id = v_pay.booking_id)
      || ' · réf. ' || v_pay.reference || ' · ' || v_pay.amount || ' F CFA · ' || btrim(p_reason),
    null, null, v_pay.booking_id, false);
  return jsonb_build_object('released_seats', v_released);
end;
$$;

-- Attribuer ou changer le siège d'un passager qui a déjà versé (assis ou « sans place »).
create or replace function public.admin_assign_seat(p_passenger_id uuid, p_seat_no int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_p public.passengers;
  v_before int;
begin
  perform private.begin_action('Siège attribué par l''administration');
  v_p := private.lock_passenger(p_passenger_id);
  if v_p.state not in ('seated', 'paid_no_seat') or v_p.paid_amount <= 0 then
    perform private.fail('BDT_SEAT_CHOICE_CLOSED');
  end if;
  if not exists (select 1 from public.trip_seats s where s.trip_id = v_p.trip_id and s.seat_no = p_seat_no
                 and s.passenger_id is null and s.blocked_reason is null) then
    perform private.fail('BDT_SEAT_TAKEN', jsonb_build_object('seat_no', p_seat_no));
  end if;
  v_before := private.free_seats(v_p.trip_id);
  perform private.release_seat(v_p.id);
  update public.trip_seats set passenger_id = v_p.id, assigned_at = now()
    where trip_id = v_p.trip_id and seat_no = p_seat_no;
  update public.passengers set state = 'seated', claim_at = coalesce(claim_at, now()) where id = v_p.id;
  perform private.fill_alert(v_p.trip_id, v_before);
end;
$$;

-- Sortie de liste d'attente (ou relance d'une réservation expirée) : nouveau délai de paiement.
create or replace function public.admin_offer_waitlist_seat(p_passenger_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_p public.passengers;
  v_t public.trips;
  v_status text;
  v_until timestamptz;
begin
  perform private.begin_action('Place proposée (nouveau délai de paiement)');
  v_p := private.lock_passenger(p_passenger_id);
  perform private.lock_trips(private.departure_trip_ids(array[v_p.trip_id]));
  select * into v_t from public.trips where id = v_p.trip_id;
  v_status := private.status_of(v_p.id);
  if v_status not in ('waitlisted', 'expired', 'unpaid') then perform private.fail('BDT_INVALID_INPUT', '{"field":"status"}'); end if;
  if private.free_seats(v_t.id) < 1 then perform private.fail('BDT_SEAT_UNAVAILABLE'); end if;
  if private.has_active_duplicate(v_p.trip_id, v_p.phone, v_p.full_name, v_p.id) then
    perform private.fail('BDT_DUPLICATE_PASSENGER');
  end if;
  v_until := now() + make_interval(mins => v_t.payment_window_minutes);
  update public.passengers set state = 'awaiting_payment', pay_until = v_until where id = v_p.id;
  return jsonb_build_object('pay_until', v_until);
end;
$$;

-- Transfert vers un autre bus du même sens (règles de l'ancienne version).
create or replace function public.admin_move_passenger(p_passenger_id uuid, p_to_trip_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_p public.passengers;
  v_a public.trips;
  v_b public.trips;
  v_old_stop public.trip_stops;
  v_old_point public.boarding_points;
  v_stop public.trip_stops;
  v_point uuid;
  v_seat smallint;
  v_before int;
  v_status text;
begin
  perform private.begin_action('Transfert de passager');
  select * into v_p from public.passengers where id = p_passenger_id;
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
  perform private.lock_trips(private.departure_trip_ids(array[v_p.trip_id, p_to_trip_id]));
  select * into v_p from public.passengers where id = p_passenger_id;
  select * into v_a from public.trips where id = v_p.trip_id;
  select * into v_b from public.trips where id = p_to_trip_id;

  if v_b.id is null or v_b.id = v_a.id or v_b.deleted_at is not null or v_b.origin <> v_a.origin
     or v_p.state = 'cancelled' or v_p.boarded_at is not null or private.free_seats(v_b.id) < 1 then
    perform private.fail('BDT_MOVE_IMPOSSIBLE');
  end if;
  select * into v_old_stop from public.trip_stops where id = v_p.stop_id;
  select * into v_old_point from public.boarding_points where id = v_p.boarding_point_id;
  select * into v_stop from public.trip_stops
    where trip_id = v_b.id and lower(btrim(name)) = lower(btrim(v_old_stop.name)) and fare > 0;
  if v_stop.id is null then perform private.fail('BDT_MOVE_IMPOSSIBLE'); end if;

  -- Même point si possible, sinon le premier point actif valable pour l'arrêt.
  select b.id into v_point from public.boarding_points b
  where b.trip_id = v_b.id and b.is_active
    and case when v_b.origin = 'Ziguinchor' then b.stop_id is null else b.stop_id = v_stop.id end
  order by (lower(btrim(b.name)) = lower(btrim(v_old_point.name))) desc, b.position
  limit 1;
  if v_point is null then perform private.fail('BDT_MOVE_IMPOSSIBLE'); end if;

  -- Vers un autre départ : la même personne ne doit pas déjà y être inscrite.
  if v_b.departure_at <> v_a.departure_at
     and private.has_active_duplicate(v_b.id, v_p.phone, v_p.full_name, v_p.id) then
    perform private.fail('BDT_DUPLICATE_PASSENGER');
  end if;

  v_status := private.status_of(v_p.id);
  v_before := private.free_seats(v_b.id);
  perform private.release_seat(v_p.id);

  update public.passengers set
    trip_id = v_b.id, stop_id = v_stop.id, boarding_point_id = v_point,
    price = v_stop.fare, credit = greatest(0, paid_amount - v_stop.fare),
    requested_seat = null,
    state = case when paid_amount > 0 then 'paid_no_seat' else 'awaiting_payment' end::public.passenger_state,
    pay_until = case when paid_amount = 0 and v_status in ('waitlisted', 'expired', 'unpaid')
                     then now() + make_interval(mins => v_b.payment_window_minutes) else pay_until end
  where id = v_p.id;

  if v_p.paid_amount > 0 then
    v_seat := private.first_free_seat(v_b.id);
    update public.trip_seats set passenger_id = v_p.id, assigned_at = now() where trip_id = v_b.id and seat_no = v_seat;
    update public.passengers set state = 'seated', claim_at = coalesce(claim_at, now()) where id = v_p.id;
  end if;

  insert into public.passenger_moves (passenger_id, from_trip_id, to_trip_id, old_price, new_price, moved_by)
  values (v_p.id, v_a.id, v_b.id, v_p.price, v_stop.fare, v_uid);

  perform private.notify('passenger_moved', 'Transfert de passager',
    v_p.full_name || ' · ' || private.trip_label(v_a.id) || ' → ' || private.trip_label(v_b.id)
      || coalesce(' · siège ' || v_seat, ''), v_b.id, v_p.id, v_p.booking_id, false);
  perform private.fill_alert(v_b.id, v_before);
  return jsonb_build_object('trip_id', v_b.id, 'seat_no', v_seat, 'price', v_stop.fare,
    'credit', greatest(0, v_p.paid_amount - v_stop.fare));
end;
$$;

-- Annulation (owner) : libère le siège ; aucun remboursement automatique.
create or replace function public.admin_cancel_passenger(p_passenger_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_p public.passengers;
  v_fee int;
begin
  perform private.begin_action('Réservation annulée');
  v_p := private.lock_passenger(p_passenger_id);
  if v_p.state = 'cancelled' then perform private.fail('BDT_PASSENGER_CANCELLED'); end if;
  if v_p.boarded_at is not null then perform private.fail('BDT_ALREADY_BOARDED'); end if;
  perform private.release_seat(v_p.id);
  update public.passengers set state = 'cancelled', cancelled_at = now(), cancelled_by = v_uid,
    cancel_reason = left(nullif(btrim(p_reason), ''), 300)
  where id = v_p.id;
  select cancellation_fee into v_fee from public.public_settings where id = 1;
  perform private.notify('passenger_cancelled', 'Réservation annulée',
    private.trip_label(v_p.trip_id) || ' · ' || v_p.full_name || ' · versé ' || v_p.paid_amount || ' F CFA',
    v_p.trip_id, v_p.id, v_p.booking_id, false);
  return jsonb_build_object('paid_amount', v_p.paid_amount,
    'suggested_refund', greatest(0, v_p.paid_amount - coalesce(v_fee, 0)));
end;
$$;

-- Remboursement DÉJÀ effectué hors application (owner). Un passager « sans place »
-- remboursé est annulé du même coup.
create or replace function public.admin_record_refund(
  p_passenger_id uuid,
  p_amount int,
  p_method public.payment_method,
  p_reference text,
  p_refunded_at timestamptz,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_p public.passengers;
  v_already int;
begin
  perform private.begin_action('Remboursement consigné');
  v_p := private.lock_passenger(p_passenger_id);
  if v_p.state not in ('cancelled', 'paid_no_seat') then perform private.fail('BDT_INVALID_INPUT', '{"field":"state"}'); end if;
  if p_refunded_at is null or p_refunded_at > now() + interval '5 minutes' then perform private.fail('BDT_PAID_AT_IN_FUTURE'); end if;
  select coalesce(sum(amount), 0) into v_already from public.refunds where passenger_id = v_p.id;
  if p_amount is null or p_amount <= 0 or v_already + p_amount > v_p.paid_amount then
    perform private.fail('BDT_REFUND_TOO_HIGH');
  end if;
  if v_p.state = 'paid_no_seat' then
    update public.passengers set state = 'cancelled', cancelled_at = now(), cancelled_by = v_uid,
      cancel_reason = 'Remboursement : paiement reçu sans place'
    where id = v_p.id;
  end if;
  insert into public.refunds (passenger_id, amount, method, reference, refunded_at, reason, recorded_by)
  values (v_p.id, p_amount, p_method, left(nullif(btrim(p_reference), ''), 90), p_refunded_at,
    left(nullif(btrim(p_reason), ''), 300), v_uid);
end;
$$;

-- Réouvrir (échéance individuelle future) ou suspendre manuellement le solde.
create or replace function public.admin_set_balance_deadline(p_passenger_id uuid, p_until timestamptz, p_hold boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_p public.passengers;
begin
  perform private.begin_action(case when p_hold then 'Solde suspendu' else 'Échéance du solde modifiée' end);
  v_p := private.lock_passenger(p_passenger_id);
  if v_p.state <> 'seated' then perform private.fail('BDT_INVALID_INPUT', '{"field":"state"}'); end if;
  if v_p.paid_amount >= v_p.price then perform private.fail('BDT_ALREADY_PAID'); end if;
  if p_until is not null and p_until <= now() then perform private.fail('BDT_DEADLINE_IN_PAST'); end if;
  update public.passengers set balance_deadline_override = p_until, balance_manual_hold = coalesce(p_hold, false),
    balance_suspension_notified_at = null
  where id = v_p.id;
end;
$$;

-- Pointage. « Embarqué » est irréversible et exige un billet soldé.
create or replace function public.admin_set_attendance(p_passenger_id uuid, p_attendance public.attendance_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_p public.passengers;
begin
  perform private.begin_action(case when p_attendance = 'boarded' then 'Passager embarqué' else 'Pointage' end);
  v_p := private.lock_passenger(p_passenger_id);
  if v_p.state = 'cancelled' then perform private.fail('BDT_PASSENGER_CANCELLED'); end if;
  if v_p.boarded_at is not null then
    if p_attendance is distinct from 'boarded' then perform private.fail('BDT_ALREADY_BOARDED'); end if;
    return;
  end if;
  if p_attendance = 'boarded' then
    if v_p.state <> 'seated' or v_p.paid_amount < v_p.price then perform private.fail('BDT_NOT_PAID_IN_FULL'); end if;
    update public.passengers set attendance = 'boarded', boarded_at = now() where id = v_p.id;
  else
    update public.passengers set attendance = p_attendance where id = v_p.id;
  end if;
end;
$$;

-- Contrôle d'un billet (QR « BDT:<uuid> » ou ancien « BDT:<legacy_id> »). Lecture seule.
-- result : valid | already_used | not_paid | other_bus | cancelled | unknown
create or replace function public.admin_check_ticket(p_token text, p_trip_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_ref text := btrim(regexp_replace(coalesce(p_token, ''), '^\s*BDT:', '', 'i'));
  v_p public.passengers;
  v_result text;
begin
  if v_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into v_p from public.passengers where id = v_ref::uuid;
  end if;
  if v_p.id is null and length(v_ref) between 1 and 100 then
    select * into v_p from public.passengers where legacy_id = v_ref;
  end if;
  if v_p.id is null then return jsonb_build_object('result', 'unknown'); end if;

  v_result := case
    when v_p.state = 'cancelled' then 'cancelled'
    when v_p.boarded_at is not null then 'already_used'
    when p_trip_id is not null and v_p.trip_id <> p_trip_id then 'other_bus'
    when v_p.state <> 'seated' or v_p.paid_amount < v_p.price then 'not_paid'
    else 'valid' end;

  return jsonb_build_object(
    'result', v_result,
    'passenger_id', v_p.id,
    'full_name', v_p.full_name,
    'phone', v_p.phone,
    'trip_id', v_p.trip_id,
    'trip_label', private.trip_label(v_p.trip_id),
    'seat_no', (select s.seat_no from public.trip_seats s where s.passenger_id = v_p.id),
    'stop', (select s.name from public.trip_stops s where s.id = v_p.stop_id),
    'boarding_point', (select b.name from public.boarding_points b where b.id = v_p.boarding_point_id),
    'paid_amount', v_p.paid_amount,
    'price', v_p.price,
    'boarded_at', v_p.boarded_at,
    'status', private.status_of(v_p.id)
  );
end;
$$;

-- Nouveau code (affiché UNE fois à l'admin, après vérification de l'identité).
create or replace function public.admin_rotate_booking_code(p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_code text := private.generate_code();
begin
  perform private.begin_action('Nouveau code confidentiel (administration)');
  update public.bookings set code_hash = private.hash_code(v_code), code_rotated_at = now() where id = p_booking_id;
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
  return jsonb_build_object('booking_id', p_booking_id, 'code', v_code);
end;
$$;

create or replace function public.admin_mark_notifications_read(p_through_id bigint)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_n int;
begin
  update public.notifications set read_at = now(), read_by = v_uid
  where read_at is null and id <= p_through_id;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create or replace function public.admin_retry_message(p_message_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
begin
  update public.outbound_messages
    set status = 'queued', attempts = 0, next_attempt_at = now(), last_error = null
    where id = p_message_id and status in ('failed', 'uncertain');
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Réglages et équipe (owner)
-- -----------------------------------------------------------------------------
create or replace function public.admin_update_public_settings(p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v public.public_settings;
begin
  perform private.begin_action('Réglages publics modifiés');
  select * into v from public.public_settings where id = 1 for update;
  begin
    v := jsonb_populate_record(v, p_payload - array['id', 'updated_at', 'updated_by']);
    update public.public_settings set
      brand_name = btrim(v.brand_name), brand_suffix = v.brand_suffix, tagline = v.tagline,
      manager_last_name = v.manager_last_name, manager_first_name = v.manager_first_name,
      manager_role = v.manager_role, manager_place = v.manager_place, manager_occupation = v.manager_occupation,
      manager_field = v.manager_field, manager_residence = v.manager_residence, manager_city = v.manager_city,
      manager_photo_path = v.manager_photo_path, photo_focus_y = v.photo_focus_y, photo_zoom = v.photo_zoom,
      contact_phone = v.contact_phone, whatsapp_group_url = v.whatsapp_group_url,
      meeting_point_maps_url = v.meeting_point_maps_url, orange_money_number = v.orange_money_number,
      mixx_number = v.mixx_number, commitments_text = v.commitments_text, advantages_text = v.advantages_text,
      advantages_image_url = v.advantages_image_url, advantages_video_url = v.advantages_video_url,
      deposit_amount = v.deposit_amount, cancellation_fee = v.cancellation_fee,
      payment_window_minutes = v.payment_window_minutes, max_seats_per_booker = v.max_seats_per_booker,
      gathering_hours = v.gathering_hours, notice_hours = v.notice_hours, updated_by = v_uid
    where id = 1;
  exception when check_violation or not_null_violation or invalid_text_representation
                 or numeric_value_out_of_range or invalid_datetime_format then
    perform private.fail('BDT_INVALID_INPUT');
  end;
end;
$$;

create or replace function public.admin_update_private_settings(p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v public.private_settings;
begin
  perform private.begin_action('Réglages privés modifiés');
  select * into v from public.private_settings where id = 1 for update;
  begin
    v := jsonb_populate_record(v, p_payload - array['id', 'updated_at', 'updated_by']);
    update public.private_settings set
      admin_whatsapp_phone = v.admin_whatsapp_phone, whatsapp_alerts_enabled = v.whatsapp_alerts_enabled,
      code_delivery_enabled = v.code_delivery_enabled, daily_summary_enabled = v.daily_summary_enabled,
      daily_summary_time = v.daily_summary_time, updated_by = v_uid
    where id = 1;
  exception when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format then
    perform private.fail('BDT_INVALID_INPUT');
  end;
end;
$$;

-- Ajouter ou modifier un membre (le compte Auth est créé par le serveur Next).
create or replace function public.admin_save_team_member(
  p_user_id uuid,
  p_display_name text,
  p_role public.admin_role,
  p_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
begin
  perform private.begin_action('Équipe modifiée');
  perform 1 from public.admins where role = 'owner' for update;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then perform private.fail('BDT_NOT_FOUND'); end if;
  if length(btrim(coalesce(p_display_name, ''))) not between 1 and 80 or p_role is null or p_active is null then
    perform private.fail('BDT_INVALID_INPUT');
  end if;
  insert into public.admins (user_id, role, display_name, is_active)
  values (p_user_id, p_role, btrim(p_display_name), p_active)
  on conflict (user_id) do update set role = excluded.role, display_name = excluded.display_name,
    is_active = excluded.is_active;
  if not exists (select 1 from public.admins where role = 'owner' and is_active) then
    perform private.fail('BDT_LAST_OWNER');
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Indicateurs d'un voyage (même calcul que lib/domain/trips.ts → tripSummary).
-- Encaissé = répartitions des versements non annulés − remboursements ;
-- acomptes = répartitions de type « deposit » (corrige B7).
-- -----------------------------------------------------------------------------
create or replace function private.trip_summary(p_trip_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with t as (select * from public.trips where id = p_trip_id),
  p as (select * from public.passengers where trip_id = p_trip_id),
  a as (
    select pa.* from public.payment_allocations pa
    join public.payments y on y.id = pa.payment_id and y.voided_at is null
    where pa.passenger_id in (select id from p)
  )
  select jsonb_build_object(
    'trip_id', p_trip_id,
    'capacity', t.capacity,
    'blocked', (select count(*) from public.trip_seats s where s.trip_id = p_trip_id and s.blocked_reason is not null),
    'confirmed', (select count(*) from p where state = 'seated' and paid_amount >= price),
    'deposit', (select count(*) from p where state = 'seated' and paid_amount < price),
    'free', private.free_seats(p_trip_id),
    'collected', (select coalesce(sum(amount), 0) from a)
                 - (select coalesce(sum(r.amount), 0) from public.refunds r where r.passenger_id in (select id from p)),
    'deposits', (select coalesce(sum(amount), 0) from a where kind = 'deposit'),
    'balance_due', (select coalesce(sum(greatest(0, price - paid_amount)), 0) from p where state = 'seated'),
    'pending_declarations', (select count(*) from p where state <> 'cancelled' and private.has_pending_declaration(p.id)),
    'waitlisted', (select count(*) from p where state = 'waitlisted'),
    'no_seat', (select count(*) from p where state = 'paid_no_seat')
  )
  from t;
$$;

create or replace function public.admin_trip_summary(p_trip_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
begin
  return private.trip_summary(p_trip_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- Droits : authenticated (le rôle est contrôlé dans chaque fonction)
-- -----------------------------------------------------------------------------
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'admin\_%'
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end;
$$;

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.is_owner() to authenticated;
