-- =============================================================================
-- 0012 — Fonctions de l'administration (docs/ARCHITECTURE.md, V1.6)
--
-- Réservées aux comptes connectés. Chacune commence par require_role :
--   'agent'  valider, refuser, transférer, corriger, scanner ;
--   'owner'  en plus : voyages, réglages, annulation, remboursement.
-- En cas de refus, elles lèvent une erreur « BDT_… » : rien n'est écrit.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Voyages (owner)
--    « version » : numéro lu à l'ouverture du formulaire. S'il a changé, un autre
--    admin a enregistré entre-temps, et on refuse plutôt que d'écraser son travail.
-- -----------------------------------------------------------------------------
create function private.lock_trip_version(p_trip_id uuid, p_version int)
returns public.trips
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip public.trips;
begin
  select * into v_trip from public.trips where id = p_trip_id for update;
  if v_trip.id is null then perform private.fail('BDT_NOT_FOUND'); end if;
  if v_trip.version is distinct from p_version then perform private.fail('BDT_VERSION_CONFLICT'); end if;
  if v_trip.deleted_at is not null then perform private.fail('BDT_TRIP_DELETED'); end if;
  return v_trip;
end;
$$;

-- Recopie dans le voyage les arrêts, tarifs et points du modèle de son sens.
create function private.build_trip_route(p_trip_id uuid, p_origin public.trip_origin)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trip_stops (trip_id, position, name, fare)
  select p_trip_id, s.position, s.name, s.fare
  from public.route_template_stops s where s.origin = p_origin;

  insert into public.boarding_points (trip_id, stop_id, name, position)
  select p_trip_id, s.id, p.name, p.position
  from public.route_template_points p
  left join public.trip_stops s on s.trip_id = p_trip_id and lower(btrim(s.name)) = lower(btrim(p.stop_name))
  where p.origin = p_origin and (p.stop_name is null or s.id is not null);

  -- Depuis Dakar, un arrêt sans point prévu reçoit un point à son propre nom.
  if p_origin = 'Dakar' then
    insert into public.boarding_points (trip_id, stop_id, name, position)
    select p_trip_id, s.id, s.name, 1
    from public.trip_stops s
    where s.trip_id = p_trip_id
      and not exists (select 1 from public.boarding_points b where b.stop_id = s.id);
  end if;
end;
$$;

-- payload = { bus_label, origin, departure_at, capacity, payment_url?, is_published?,
--             boarding_time?, registration_closes_at? }
-- Par défaut : heure d'embarquement du modèle, inscriptions closes 1 h avant.
create function public.admin_create_trip(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_trip public.trips;
begin
  perform private.begin_action('Création d''un voyage');
  v_trip := jsonb_populate_record(null::public.trips, p_payload);
  v_trip.payment_url := nullif(btrim(v_trip.payment_url), '');
  v_trip.is_published := coalesce(v_trip.is_published, false);
  if v_trip.departure_at <= now() then perform private.fail('BDT_DEPARTURE_PAST'); end if;
  if v_trip.is_published and v_trip.payment_url is null then
    perform private.fail('BDT_PAYMENT_LINK_REQUIRED');
  end if;

  insert into public.trips (bus_label, origin, departure_at, boarding_time, registration_closes_at,
    capacity, payment_url, is_published, created_by, updated_by)
  values (btrim(v_trip.bus_label), v_trip.origin, v_trip.departure_at,
    coalesce(v_trip.boarding_time,
             (select r.default_boarding_time from public.route_templates r where r.origin = v_trip.origin)),
    coalesce(v_trip.registration_closes_at, v_trip.departure_at - interval '1 hour'),
    v_trip.capacity, v_trip.payment_url, v_trip.is_published, v_uid, v_uid)
  returning * into v_trip;
  perform private.build_trip_route(v_trip.id, v_trip.origin);
  return jsonb_build_object('id', v_trip.id, 'version', v_trip.version);
exception
  when unique_violation then
    perform private.fail('BDT_BUS_ALREADY_SCHEDULED');
  when data_exception or integrity_constraint_violation then
    perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- payload : seulement les champs à modifier, parmi bus_label, origin, departure_at,
-- boarding_time, registration_closes_at, capacity, payment_url.
create function public.admin_update_trip(p_trip_id uuid, p_version int, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_old public.trips;
  v_new public.trips;
begin
  perform private.begin_action('Modification du voyage');
  v_old := private.lock_trip_version(p_trip_id, p_version);
  v_new := jsonb_populate_record(v_old, p_payload);
  v_new.payment_url := nullif(btrim(v_new.payment_url), '');

  if v_old.is_published and v_new.payment_url is null then
    perform private.fail('BDT_PAYMENT_LINK_REQUIRED');
  end if;
  if v_new.origin is distinct from v_old.origin
     and exists (select 1 from public.passengers p where p.trip_id = p_trip_id) then
    perform private.fail('BDT_ORIGIN_LOCKED');
  end if;
  -- Jamais moins de places que de personnes déjà inscrites.
  if v_new.capacity < v_old.capacity - private.free_seats(p_trip_id, clock_timestamp()) then
    perform private.fail('BDT_CAPACITY_TOO_SMALL');
  end if;

  update public.trips
  set bus_label = btrim(v_new.bus_label), origin = v_new.origin, departure_at = v_new.departure_at,
      boarding_time = v_new.boarding_time, registration_closes_at = v_new.registration_closes_at,
      capacity = v_new.capacity, payment_url = v_new.payment_url,
      version = version + 1, updated_by = v_uid
  where id = p_trip_id;

  if v_new.origin <> v_old.origin then   -- nouvel itinéraire
    delete from public.boarding_points where trip_id = p_trip_id;
    delete from public.trip_stops where trip_id = p_trip_id;
    perform private.build_trip_route(p_trip_id, v_new.origin);
  end if;
  -- Départ avancé : une réservation en attente ne dépasse pas l'heure du départ.
  update public.passengers set expires_at = v_new.departure_at
  where trip_id = p_trip_id and state = 'pending' and expires_at > v_new.departure_at;
  update public.passengers set seat_no = null
  where trip_id = p_trip_id and seat_no > v_new.capacity;
  return jsonb_build_object('id', p_trip_id, 'version', v_old.version + 1);
exception
  when unique_violation then
    perform private.fail('BDT_BUS_ALREADY_SCHEDULED');
  when data_exception or integrity_constraint_violation then
    perform private.fail('BDT_INVALID_INPUT');
end;
$$;

create function public.admin_set_trip_published(p_trip_id uuid, p_version int, p_published boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_trip public.trips;
begin
  perform private.begin_action(case when p_published then 'Voyage publié' else 'Voyage dépublié' end);
  v_trip := private.lock_trip_version(p_trip_id, p_version);
  if p_published and v_trip.payment_url is null then perform private.fail('BDT_PAYMENT_LINK_REQUIRED'); end if;
  update public.trips
  set is_published = coalesce(p_published, false), version = version + 1, updated_by = v_uid
  where id = p_trip_id;
  return jsonb_build_object('id', p_trip_id, 'version', v_trip.version + 1);
end;
$$;

-- stops = [{ id?, name, fare }], dans l'ordre de la route. Un arrêt absent de la
-- liste est supprimé. Les tarifs des passagers déjà inscrits ne changent pas.
create function public.admin_save_stops(p_trip_id uuid, p_version int, p_stops jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_trip public.trips;
  v_used text;
  v_stop record;
  v_id uuid;
begin
  perform private.begin_action('Arrêts et tarifs du voyage');
  v_trip := private.lock_trip_version(p_trip_id, p_version);
  if coalesce(jsonb_array_length(p_stops), 0) = 0 then perform private.fail('BDT_INVALID_INPUT'); end if;

  -- Un arrêt choisi par un passager ne peut être ni supprimé ni renommé.
  select s.name into v_used
  from public.trip_stops s
  left join jsonb_to_recordset(p_stops) as x(id uuid, name text) on x.id = s.id
  where s.trip_id = p_trip_id and s.name is distinct from btrim(x.name)
    and exists (select 1 from public.passengers p where p.stop_id = s.id)
  limit 1;
  if v_used is not null then
    perform private.fail('BDT_STOP_IN_USE', jsonb_build_object('stop', v_used));
  end if;

  delete from public.boarding_points b
  where b.trip_id = p_trip_id and b.stop_id is not null
    and b.stop_id not in (select x.id from jsonb_to_recordset(p_stops) as x(id uuid) where x.id is not null);
  delete from public.trip_stops s
  where s.trip_id = p_trip_id
    and s.id not in (select x.id from jsonb_to_recordset(p_stops) as x(id uuid) where x.id is not null);

  for v_stop in
    select (e ->> 'id')::uuid as id, btrim(e ->> 'name') as name, (e ->> 'fare')::int as fare, ord
    from jsonb_array_elements(p_stops) with ordinality as a(e, ord)
  loop
    if v_stop.id is null then
      insert into public.trip_stops (trip_id, position, name, fare)
      values (p_trip_id, v_stop.ord, v_stop.name, v_stop.fare) returning id into v_id;
      if v_trip.origin = 'Dakar' then
        insert into public.boarding_points (trip_id, stop_id, name, position)
        values (p_trip_id, v_id, v_stop.name, 1);
      end if;
    else
      update public.trip_stops set name = v_stop.name, fare = v_stop.fare, position = v_stop.ord
      where id = v_stop.id and trip_id = p_trip_id;
      if not found then perform private.fail('BDT_NOT_FOUND'); end if;
    end if;
  end loop;

  update public.trips set version = version + 1, updated_by = v_uid where id = p_trip_id;
  return jsonb_build_object('id', p_trip_id, 'version', v_trip.version + 1);
exception when data_exception or integrity_constraint_violation then
  perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- points = [{ id?, stop_id?, name, is_active? }]. stop_id : vide depuis Ziguinchor,
-- obligatoire depuis Dakar. Un point absent est supprimé ; s'il a été choisi par un
-- passager, il faut le désactiver (is_active = false).
create function public.admin_save_boarding_points(p_trip_id uuid, p_version int, p_points jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_trip public.trips;
  v_used text;
  v_point record;
begin
  perform private.begin_action('Points d''embarquement du voyage');
  v_trip := private.lock_trip_version(p_trip_id, p_version);
  if jsonb_typeof(p_points) is distinct from 'array' then perform private.fail('BDT_INVALID_INPUT'); end if;

  select b.name into v_used
  from public.boarding_points b
  left join jsonb_to_recordset(p_points) as x(id uuid, stop_id uuid) on x.id = b.id
  where b.trip_id = p_trip_id and (x.id is null or x.stop_id is distinct from b.stop_id)
    and exists (select 1 from public.passengers p where p.boarding_point_id = b.id)
  limit 1;
  if v_used is not null then
    perform private.fail('BDT_POINT_IN_USE', jsonb_build_object('point', v_used));
  end if;

  delete from public.boarding_points b
  where b.trip_id = p_trip_id
    and b.id not in (select x.id from jsonb_to_recordset(p_points) as x(id uuid) where x.id is not null);

  for v_point in
    select (e ->> 'id')::uuid as id, (e ->> 'stop_id')::uuid as stop_id, btrim(e ->> 'name') as name,
           coalesce((e ->> 'is_active')::boolean, true) as is_active,
           row_number() over (partition by e ->> 'stop_id' order by ord) as pos
    from jsonb_array_elements(p_points) with ordinality as a(e, ord)
  loop
    if (v_trip.origin = 'Dakar') <> (v_point.stop_id is not null) then
      perform private.fail('BDT_INVALID_INPUT');
    end if;
    if v_point.id is null then
      insert into public.boarding_points (trip_id, stop_id, name, position, is_active)
      values (p_trip_id, v_point.stop_id, v_point.name, v_point.pos, v_point.is_active);
    else
      update public.boarding_points
      set stop_id = v_point.stop_id, name = v_point.name, position = v_point.pos, is_active = v_point.is_active
      where id = v_point.id and trip_id = p_trip_id;
      if not found then perform private.fail('BDT_NOT_FOUND'); end if;
    end if;
  end loop;

  update public.trips set version = version + 1, updated_by = v_uid where id = p_trip_id;
  return jsonb_build_object('id', p_trip_id, 'version', v_trip.version + 1);
exception when data_exception or integrity_constraint_violation then
  perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- Corbeille : le voyage disparaît du site ; ses réservations sont conservées.
create function public.admin_delete_trip(p_trip_id uuid, p_version int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
begin
  perform private.begin_action('Voyage mis à la corbeille');
  perform private.lock_trip_version(p_trip_id, p_version);
  update public.trips
  set deleted_at = now(), is_published = false, version = version + 1, updated_by = v_uid
  where id = p_trip_id;
end;
$$;

-- Le voyage restauré revient en brouillon : à republier après vérification.
create function public.admin_restore_trip(p_trip_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
begin
  perform private.begin_action('Voyage restauré');
  update public.trips set deleted_at = null, version = version + 1, updated_by = v_uid
  where id = p_trip_id and deleted_at is not null;
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
exception when unique_violation then
  perform private.fail('BDT_BUS_ALREADY_SCHEDULED');
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Valider, refuser (agent)
-- -----------------------------------------------------------------------------

-- « Valider » : l'organisateur a vu l'argent dans Wave. Porte sur toute la
-- réservation, ou seulement sur p_passenger_ids (« Valider une partie »).
-- Renvoie { validated, already } ; already = true : quelqu'un l'avait déjà fait,
-- et l'étudiant ne reçoit pas un second message.
create function public.admin_validate(p_booking_id uuid, p_passenger_ids uuid[] default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_booking public.bookings;
  v_now timestamptz;
  v_total int;
  v_blocked int;
  v_pending uuid[];
  v_bus record;
  v_free int;
begin
  perform private.begin_action('Réservation validée');
  v_booking := private.lock_booking(p_booking_id);
  v_now := clock_timestamp();

  select count(*), count(*) filter (where p.state in ('cancelled', 'refused')),
         array_agg(p.id) filter (where p.state = 'pending')
  into v_total, v_blocked, v_pending
  from public.passengers p
  where p.booking_id = p_booking_id and (p_passenger_ids is null or p.id = any(p_passenger_ids));

  if v_total = 0 or v_total < cardinality(p_passenger_ids) then perform private.fail('BDT_NOT_FOUND'); end if;
  -- Toute la réservation : les passagers annulés sont ignorés, sauf si tous le sont.
  if v_blocked = v_total or (v_blocked > 0 and p_passenger_ids is not null) then
    perform private.fail('BDT_NOT_VALIDABLE');
  end if;
  if v_pending is null then return jsonb_build_object('validated', 0, 'already', true); end if;

  -- Dans l'ordre : le voyage existe encore, puis, pour les passagers EXPIRÉS dont
  -- la place a été libérée, on revérifie doublons, quota et places. (Ceux encore
  -- en attente ont déjà leur place : rien à revérifier.)
  for v_bus in
    select p.trip_id, t.deleted_at,
           array_agg(p.id) filter (where p.expires_at <= v_now) as expired,
           jsonb_agg(jsonb_build_object('phone', p.phone, 'full_name', p.full_name))
             filter (where p.expires_at <= v_now) as people
    from public.passengers p join public.trips t on t.id = p.trip_id
    where p.id = any(v_pending)
    group by p.trip_id, t.deleted_at
  loop
    if v_bus.deleted_at is not null then perform private.fail('BDT_TRIP_DELETED'); end if;
    if v_bus.expired is not null then
      perform private.check_departure(private.departure_trip_ids(array[v_bus.trip_id]),
        v_booking.booker_phone, v_bus.people, v_bus.expired, v_now);
      v_free := private.free_seats(v_bus.trip_id, v_now);
      if v_free < cardinality(v_bus.expired) then
        perform private.fail('BDT_BUS_FULL', jsonb_build_object('free_seats', v_free));
      end if;
    end if;
  end loop;

  update public.passengers
  set state = 'confirmed', paid_amount = deposit_amount, confirmed_at = v_now, confirmed_by = v_uid
  where id = any(v_pending);
  perform private.queue_message(p_booking_id, 'booking_validated',
    'Votre réservation est validée ! Votre billet est prêt.');
  return jsonb_build_object('validated', cardinality(v_pending), 'already', false);
end;
$$;

-- « Refuser » : libère les places tout de suite. Plusieurs réservations à la fois,
-- pour traiter un abus d'un coup. Ne touche pas aux passagers déjà validés.
create function public.admin_refuse(p_booking_ids uuid[], p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_id uuid;
begin
  perform private.require_role('agent');
  perform private.begin_action('Réservation refusée');
  -- Verrou des réservations seulement, dans l'ordre : libérer une place ne peut
  -- pas créer de surnombre, inutile de bloquer les voyages.
  perform 1 from public.bookings b where b.id = any(p_booking_ids) order by b.id for update;

  with refused as (
    update public.passengers
    set state = 'refused', refuse_reason = left(nullif(btrim(p_reason), ''), 300)
    where booking_id = any(p_booking_ids) and state = 'pending'
    returning booking_id
  )
  select array_agg(distinct booking_id) into v_ids from refused;
  if v_ids is null then perform private.fail('BDT_NOT_EDITABLE'); end if;

  foreach v_id in array v_ids loop
    perform private.queue_message(v_id, 'booking_refused', 'Votre réservation a été refusée.');
  end loop;
  return jsonb_build_object('refused', cardinality(v_ids));
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Passagers (agent)
-- -----------------------------------------------------------------------------

-- Transfert vers un autre bus, dans le même sens et s'il reste une place. L'arrêt
-- et le point sont retrouvés par leur nom ; l'acompte suit, le tarif est celui du
-- nouveau bus. Une réservation expirée reste expirée : on la valide ensuite.
create function public.admin_move_passenger(p_passenger_id uuid, p_to_trip_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_p public.passengers;
  v_from public.trips;
  v_to public.trips;
  v_stop public.trip_stops;
  v_point uuid;
  v_now timestamptz;
begin
  perform private.begin_action('Transfert de passager');
  v_p := private.lock_passenger(p_passenger_id, p_to_trip_id);
  v_now := clock_timestamp();
  select * into v_from from public.trips where id = v_p.trip_id;
  select * into v_to from public.trips where id = p_to_trip_id;

  if v_p.boarded_at is not null then perform private.fail('BDT_ALREADY_BOARDED'); end if;
  if v_p.state in ('cancelled', 'refused') then perform private.fail('BDT_NOT_EDITABLE'); end if;
  if v_to.id is null or v_to.id = v_from.id or v_to.origin <> v_from.origin
     or v_to.deleted_at is not null or v_to.departure_at <= v_now then
    perform private.fail('BDT_MOVE_IMPOSSIBLE');
  end if;
  if private.free_seats(v_to.id, v_now) < 1 then
    perform private.fail('BDT_BUS_FULL', jsonb_build_object('free_seats', 0));
  end if;

  select s.* into v_stop
  from public.trip_stops s
  join public.trip_stops old on old.id = v_p.stop_id
  where s.trip_id = v_to.id and lower(btrim(s.name)) = lower(btrim(old.name)) and s.fare > 0;
  -- Même point si possible, sinon le premier qui convient à cet arrêt.
  select b.id into v_point
  from public.boarding_points b
  join public.boarding_points old on old.id = v_p.boarding_point_id
  where b.trip_id = v_to.id and private.point_valid_for_stop(v_to, v_stop.id, b.id)
  order by lower(btrim(b.name)) = lower(btrim(old.name)) desc, b.position
  limit 1;
  if v_stop.id is null or v_point is null then perform private.fail('BDT_MOVE_IMPOSSIBLE'); end if;

  perform private.check_duplicates(private.departure_trip_ids(array[v_to.id]),
    jsonb_build_array(to_jsonb(v_p)), array[v_p.id], v_now);

  update public.passengers
  set trip_id = v_to.id, stop_id = v_stop.id, boarding_point_id = v_point, price = v_stop.fare,
      seat_no = null, expires_at = least(expires_at, v_to.departure_at)
  where id = v_p.id;
  insert into public.passenger_moves (passenger_id, from_trip_id, to_trip_id, old_price, new_price, moved_by)
  values (v_p.id, v_from.id, v_to.id, v_p.price, v_stop.fare, v_uid);
  return jsonb_build_object('trip_id', v_to.id, 'old_price', v_p.price, 'new_price', v_stop.fare,
    'remaining', private.remaining_to_pay(v_stop.fare, v_p.deposit_amount, v_p.paid_amount));
end;
$$;

-- Corriger une fiche. payload : seulement les champs à modifier, parmi full_name,
-- phone, stop_id, boarding_point_id, seat_no. Changer d'arrêt change le tarif.
create function public.admin_update_passenger(p_passenger_id uuid, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.passengers;
  v_new public.passengers;
  v_trip public.trips;
  v_stop public.trip_stops;
  v_now timestamptz;
begin
  perform private.require_role('agent');
  perform private.begin_action('Fiche passager modifiée');
  v_old := private.lock_passenger(p_passenger_id);
  v_now := clock_timestamp();
  if v_old.state in ('cancelled', 'refused') then perform private.fail('BDT_NOT_EDITABLE'); end if;
  select * into v_trip from public.trips where id = v_old.trip_id;
  v_new := jsonb_populate_record(v_old, p_payload);
  v_new.full_name := private.clean_name(v_new.full_name);

  if length(v_new.full_name) not between 2 and 90 then perform private.fail('BDT_INVALID_NAME'); end if;
  if coalesce(v_new.phone, '') !~ '^[0-9]{9}$' then perform private.fail('BDT_INVALID_PHONE'); end if;

  if v_new.stop_id is distinct from v_old.stop_id then
    select * into v_stop from public.trip_stops where id = v_new.stop_id and trip_id = v_trip.id and fare > 0;
    if v_stop.id is null then perform private.fail('BDT_STOP_UNAVAILABLE'); end if;
    v_new.price := v_stop.fare;
  else
    v_new.price := v_old.price;
  end if;
  if (v_new.stop_id, v_new.boarding_point_id) is distinct from (v_old.stop_id, v_old.boarding_point_id)
     and not private.point_valid_for_stop(v_trip, v_new.stop_id, v_new.boarding_point_id) then
    perform private.fail('BDT_INVALID_BOARDING_POINT');
  end if;
  -- La place numérotée est facultative et réservée aux passagers validés.
  if v_new.seat_no is not null and v_old.state <> 'confirmed' then perform private.fail('BDT_NOT_CONFIRMED'); end if;
  if v_new.seat_no not between 1 and v_trip.capacity then perform private.fail('BDT_INVALID_INPUT'); end if;

  if private.is_active(v_old, v_now) then
    perform private.check_duplicates(private.departure_trip_ids(array[v_trip.id]),
      jsonb_build_array(to_jsonb(v_new)), array[v_old.id], v_now);
  end if;

  update public.passengers
  set full_name = v_new.full_name, phone = v_new.phone, stop_id = v_new.stop_id,
      boarding_point_id = v_new.boarding_point_id, price = v_new.price, seat_no = v_new.seat_no
  where id = v_old.id;
  -- Le passager est aussi le réservataire : on corrige les deux, car c'est avec ce
  -- numéro qu'il ouvre « Mes billets ».
  update public.bookings b
  set booker_name = v_new.full_name, booker_phone = v_new.phone
  where b.id = v_old.booking_id and b.booker_phone = v_old.phone
    and private.normalize_name(b.booker_name) = private.normalize_name(v_old.full_name);
exception
  when unique_violation then
    perform private.fail('BDT_SEAT_TAKEN');
  when data_exception or integrity_constraint_violation then
    perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- Code perdu : un nouveau, affiché UNE fois à l'admin, qui le transmet.
create function public.admin_rotate_booking_code(p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_role('agent');
  perform private.begin_action('Nouveau code confidentiel');
  return jsonb_build_object('code', private.rotate_code(p_booking_id));
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Embarquement (agent)
-- -----------------------------------------------------------------------------

-- Lit un QR « BDT:<identifiant> » sans rien modifier. result = valid,
-- already_boarded, other_bus, not_confirmed, cancelled ou unknown.
create function public.admin_check_ticket(p_token text, p_trip_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ref text := btrim(regexp_replace(coalesce(p_token, ''), '^ *BDT:', '', 'i'));
  v_p public.passengers;
begin
  perform private.require_role('agent');
  select * into v_p from public.passengers where id::text = lower(v_ref) or legacy_id = v_ref;
  if v_p.id is null then return jsonb_build_object('result', 'unknown'); end if;

  return (
    select jsonb_build_object(
      'result', case
        when v_p.state in ('cancelled', 'refused') then 'cancelled'
        when v_p.state <> 'confirmed' then 'not_confirmed'
        when v_p.boarded_at is not null then 'already_boarded'
        when v_p.trip_id <> p_trip_id then 'other_bus'
        else 'valid' end,
      'passenger_id', v_p.id,
      'full_name', v_p.full_name,
      'phone', v_p.phone,
      'seat_no', v_p.seat_no,
      'boarded_at', v_p.boarded_at,
      'remaining', private.remaining_to_pay(v_p.price, v_p.deposit_amount, v_p.paid_amount),
      'stop', s.name,
      'boarding_point', b.name,
      'trip_id', t.id,
      'bus_label', t.bus_label,
      'origin', t.origin,
      'departure_at', t.departure_at)
    from public.trips t, public.trip_stops s, public.boarding_points b
    where t.id = v_p.trip_id and s.id = v_p.stop_id and b.id = v_p.boarding_point_id);
end;
$$;

-- « Embarqué », une seule fois. Le reste à payer n'est jamais bloquant.
create function public.admin_board_passenger(p_passenger_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_p public.passengers;
begin
  perform private.begin_action('Passager embarqué');
  -- La condition « boarded_at is null » suffit : si deux agents scannent le même
  -- billet en même temps, une seule des deux mises à jour trouve la ligne.
  update public.passengers set boarded_at = now(), boarded_by = v_uid
  where id = p_passenger_id and state = 'confirmed' and boarded_at is null
  returning * into v_p;
  if v_p.id is not null then return jsonb_build_object('boarded_at', v_p.boarded_at); end if;

  select * into v_p from public.passengers where id = p_passenger_id;
  if v_p.id is null then perform private.fail('BDT_NOT_FOUND'); end if;
  if v_p.boarded_at is not null then perform private.fail('BDT_ALREADY_BOARDED'); end if;
  perform private.fail('BDT_NOT_CONFIRMED');
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Téléphone ou ordinateur prévenu des nouvelles réservations (agent)
-- -----------------------------------------------------------------------------
create function public.admin_register_device(p_device_token text, p_platform public.device_platform)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
begin
  -- Appareil partagé : il ne suit que le dernier admin connecté.
  delete from private.device_tokens where token = p_device_token and admin_id is not null;
  insert into private.device_tokens (token, platform, admin_id) values (p_device_token, p_platform, v_uid);
exception when integrity_constraint_violation then
  perform private.fail('BDT_INVALID_INPUT');
end;
$$;

create function public.admin_unregister_device(p_device_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_role('agent');
  delete from private.device_tokens where token = p_device_token and admin_id is not null;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Annulation, remboursement, correction, réglages (owner)
-- -----------------------------------------------------------------------------

-- Annule un passager validé : la place se libère, l'acompte reste enregistré.
create function public.admin_cancel_passenger(p_passenger_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_p public.passengers;
begin
  perform private.begin_action('Réservation annulée');
  v_p := private.lock_passenger(p_passenger_id);
  if v_p.boarded_at is not null then perform private.fail('BDT_ALREADY_BOARDED'); end if;
  if v_p.state <> 'confirmed' then perform private.fail('BDT_NOT_CONFIRMED'); end if;
  update public.passengers
  set state = 'cancelled', cancelled_at = now(), cancelled_by = v_uid, seat_no = null,
      cancel_reason = left(nullif(btrim(p_reason), ''), 300)
  where id = v_p.id;
end;
$$;

-- Note un remboursement DÉJÀ fait (l'application n'envoie pas d'argent).
create function public.admin_record_refund(
  p_passenger_id uuid, p_amount int, p_method public.payment_method default null,
  p_reference text default null, p_refunded_at timestamptz default now(), p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_p public.passengers;
begin
  perform private.begin_action('Remboursement noté');
  v_p := private.lock_passenger(p_passenger_id);
  if coalesce(p_amount, 0) <= 0 or p_refunded_at is null or p_refunded_at > now() + interval '5 minutes' then
    perform private.fail('BDT_INVALID_INPUT');
  end if;
  if p_amount + (select coalesce(sum(r.amount), 0) from public.refunds r where r.passenger_id = v_p.id)
     > v_p.paid_amount then
    perform private.fail('BDT_REFUND_TOO_HIGH');
  end if;
  insert into public.refunds (passenger_id, amount, method, reference, refunded_at, reason, recorded_by)
  values (v_p.id, p_amount, p_method, left(nullif(btrim(p_reference), ''), 90), p_refunded_at,
    left(nullif(btrim(p_reason), ''), 300), v_uid);
end;
$$;

-- Validation faite par erreur : retour « en attente », avec un nouveau délai. Le
-- motif figure dans le journal.
create function public.admin_void_validation(p_booking_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz;
  v_count int;
begin
  perform private.require_role('owner');
  perform private.begin_action('Validation retirée' || coalesce(' : ' || nullif(btrim(p_reason), ''), ''));
  perform private.lock_booking(p_booking_id);
  v_now := clock_timestamp();
  if exists (select 1 from public.passengers p where p.booking_id = p_booking_id and p.boarded_at is not null) then
    perform private.fail('BDT_ALREADY_BOARDED');
  end if;

  update public.passengers p
  set state = 'pending', paid_amount = 0, confirmed_at = null, confirmed_by = null, seat_no = null,
      expires_at = least(v_now + make_interval(hours => s.booking_expiry_hours), t.departure_at)
  from public.trips t, public.public_settings s
  where p.booking_id = p_booking_id and p.state = 'confirmed' and t.id = p.trip_id and s.id = 1;
  get diagnostics v_count = row_count;
  if v_count = 0 then perform private.fail('BDT_NOT_CONFIRMED'); end if;
  update public.bookings set expiry_notified_at = null where id = p_booking_id;
  return jsonb_build_object('voided', v_count);
end;
$$;

-- payload : seulement les réglages à modifier.
create function public.admin_update_settings(p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v public.public_settings;
begin
  perform private.begin_action('Réglages modifiés');
  select * into v from public.public_settings where id = 1 for update;
  v := jsonb_populate_record(v, p_payload);
  update public.public_settings
  set brand_name = btrim(v.brand_name), brand_suffix = v.brand_suffix, tagline = v.tagline,
      manager_last_name = v.manager_last_name, manager_first_name = v.manager_first_name,
      manager_role = v.manager_role, manager_place = v.manager_place,
      manager_occupation = v.manager_occupation, manager_field = v.manager_field,
      manager_residence = v.manager_residence, manager_city = v.manager_city,
      manager_photo_path = v.manager_photo_path, photo_focus_y = v.photo_focus_y, photo_zoom = v.photo_zoom,
      contact_phone = v.contact_phone, whatsapp_phone = v.whatsapp_phone,
      whatsapp_group_url = v.whatsapp_group_url, meeting_point_maps_url = v.meeting_point_maps_url,
      orange_money_number = v.orange_money_number, mixx_number = v.mixx_number,
      commitments_text = v.commitments_text, advantages_text = v.advantages_text,
      advantages_image_url = v.advantages_image_url, advantages_video_url = v.advantages_video_url,
      deposit_amount = v.deposit_amount, booking_expiry_hours = v.booking_expiry_hours,
      max_seats_per_booker = v.max_seats_per_booker, gathering_hours = v.gathering_hours,
      notice_hours = v.notice_hours, whatsapp_enabled = v.whatsapp_enabled, updated_by = v_uid
  where id = 1;
exception when data_exception or integrity_constraint_violation then
  perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. La vue lue par toutes les listes de l'administration : « À valider »,
--    passagers d'un bus, export. Une ligne par passager, statut et reste à payer
--    déjà calculés. security_invoker : les règles de lecture (RLS) s'appliquent.
-- -----------------------------------------------------------------------------
create view public.admin_passengers with (security_invoker = true) as
select
  p.id, p.booking_id, p.trip_id, p.full_name, p.phone,
  private.passenger_status(p.state, p.expires_at, p.boarded_at, now()) as status,
  p.expires_at, p.price, p.deposit_amount, p.paid_amount,
  private.remaining_to_pay(p.price, p.deposit_amount, p.paid_amount) as remaining,
  (select coalesce(sum(r.amount), 0)::int from public.refunds r where r.passenger_id = p.id) as refunded,
  p.stop_id, s.name as stop, s.position as stop_position,
  p.boarding_point_id, bp.name as boarding_point,
  p.seat_no, p.confirmed_at, p.refuse_reason, p.cancelled_at, p.cancel_reason, p.boarded_at, p.created_at,
  t.bus_label, t.bus_number, t.origin, t.departure_at,
  b.booker_name, b.booker_phone, b.payment_method, b.payer_phone, b.payment_reference,
  -- Simple avertissement : cette référence figure aussi sur une autre réservation.
  b.payment_reference is not null and exists (
    select 1 from public.bookings o
    where lower(btrim(o.payment_reference)) = lower(btrim(b.payment_reference)) and o.id <> b.id
  ) as reference_reused
from public.passengers p
join public.bookings b on b.id = p.booking_id
join public.trips t on t.id = p.trip_id
join public.trip_stops s on s.id = p.stop_id
join public.boarding_points bp on bp.id = p.boarding_point_id;

create index bookings_reference_idx on public.bookings (lower(btrim(payment_reference)))
  where payment_reference is not null;

-- -----------------------------------------------------------------------------
-- Droits : comptes connectés seulement (chaque fonction vérifie ensuite le rôle)
-- -----------------------------------------------------------------------------
grant select on public.admin_passengers to authenticated;
grant execute on function
  private.passenger_status(public.passenger_state, timestamptz, timestamptz, timestamptz),
  private.remaining_to_pay(int, int, int)
  to authenticated;
grant execute on function
  public.admin_create_trip(jsonb),
  public.admin_update_trip(uuid, int, jsonb),
  public.admin_set_trip_published(uuid, int, boolean),
  public.admin_save_stops(uuid, int, jsonb),
  public.admin_save_boarding_points(uuid, int, jsonb),
  public.admin_delete_trip(uuid, int),
  public.admin_restore_trip(uuid),
  public.admin_validate(uuid, uuid[]),
  public.admin_refuse(uuid[], text),
  public.admin_move_passenger(uuid, uuid),
  public.admin_update_passenger(uuid, jsonb),
  public.admin_rotate_booking_code(uuid),
  public.admin_check_ticket(text, uuid),
  public.admin_board_passenger(uuid),
  public.admin_register_device(text, public.device_platform),
  public.admin_unregister_device(text),
  public.admin_cancel_passenger(uuid, text),
  public.admin_record_refund(uuid, int, public.payment_method, text, timestamptz, text),
  public.admin_void_validation(uuid, text),
  public.admin_update_settings(jsonb)
  to authenticated;
