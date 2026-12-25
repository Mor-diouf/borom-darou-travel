-- =============================================================================
-- 0019 — Administration par université : lignes, voyages, passagers, listes
-- Remplace les fonctions de la migration 0012 qui parlaient de ville de départ, de
-- numéro de place ou de lien par voyage. Mêmes règles : rôle vérifié d'abord, verrous
-- dans le même ordre, erreurs « BDT_… ».
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Lignes et universités (owner)
-- -----------------------------------------------------------------------------

-- Vérifie et nettoie la liste envoyée par le formulaire « Arrêts et tarifs ».
create function private.clean_stops(p_stops jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_stops jsonb;
begin
  select jsonb_agg(jsonb_build_object(
      'name', btrim(e ->> 'name'),
      'fare', (e ->> 'fare')::int,
      'points', (
        select coalesce(jsonb_agg(jsonb_build_object('name', btrim(p ->> 'name'), 'fare', (p ->> 'fare')::int)
                        order by o), '[]')
        from jsonb_array_elements(coalesce(e -> 'points', '[]')) with ordinality as y(p, o))
    ) order by ord)
  into v_stops
  from jsonb_array_elements(p_stops) with ordinality as x(e, ord);

  if v_stops is null or jsonb_array_length(v_stops) > 60
     or exists (
       select 1 from jsonb_array_elements(v_stops) e
       where length(coalesce(e ->> 'name', '')) not between 1 and 70
          or (e ->> 'fare') is null or (e ->> 'fare')::int not between 0 and 1000000
          or exists (select 1 from jsonb_array_elements(e -> 'points') p
                     where length(coalesce(p ->> 'name', '')) not between 1 and 80
                        or (p ->> 'fare')::int not between 1 and 1000000)
          -- deux points du même nom à cet arrêt
          or (select count(*) > count(distinct lower(p ->> 'name')) from jsonb_array_elements(e -> 'points') p))
     -- deux arrêts du même nom
     or (select count(*) > count(distinct lower(e ->> 'name')) from jsonb_array_elements(v_stops) e) then
    perform private.fail('BDT_INVALID_INPUT');
  end if;
  return v_stops;
end;
$$;

-- Un point simplement renommé garde ses passagers : leur billet montre le nouveau
-- nom. « was » = son nom à l'ouverture du formulaire.
create function private.rename_points(p_trip_ids uuid[], p_stop text, p_points jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.boarding_points b set name = btrim(e ->> 'name')
  from jsonb_array_elements(p_points) e
  where b.trip_id = any(p_trip_ids)
    and lower(btrim(b.name)) = lower(btrim(e ->> 'was'))
    and lower(btrim(e ->> 'was')) <> lower(btrim(e ->> 'name'))
    and case when p_stop is null then b.stop_id is null
             else b.stop_id = (select s.id from public.trip_stops s
                               where s.trip_id = b.trip_id and lower(btrim(s.name)) = lower(btrim(p_stop))) end
    and not exists (select 1 from public.boarding_points o
                    where o.trip_id = b.trip_id and o.stop_id is not distinct from b.stop_id
                      and lower(btrim(o.name)) = lower(btrim(e ->> 'name')));
$$;

-- « Arrêts et tarifs ». p_route_id vide = nouvelle ligne.
-- payload = { university_id, cities, boarding_time_to?, boarding_time_from?,
--             stops: [{ name, fare, points: [{ name, fare?, was? }] }] }
-- L'enregistrement met à jour les voyages à venir, dans les deux sens. Les
-- réservations existantes gardent leur prix et leurs paiements.
create function public.admin_save_route(p_route_id uuid, p_version int, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v public.routes;
  v_stops jsonb;
  v_trips uuid[] := '{}';
  v_id uuid;
begin
  perform private.begin_action('Arrêts et tarifs d''une ligne');
  if p_route_id is not null then
    select * into v from public.routes where id = p_route_id for no key update;
    if v.id is null then perform private.fail('BDT_NOT_FOUND'); end if;
    if v.version is distinct from p_version then perform private.fail('BDT_VERSION_CONFLICT'); end if;
  end if;
  v_stops := private.clean_stops(p_payload -> 'stops');
  v := jsonb_populate_record(v, p_payload - 'id' - 'version' - 'stops');
  v.cities := array(select btrim(c) from unnest(v.cities) with ordinality as x(c, o) where btrim(c) <> '' order by o);

  if p_route_id is null then
    insert into public.routes (university_id, position, cities, boarding_time_to, boarding_time_from, stops, updated_by)
    values (v.university_id,
      (select coalesce(max(r.position), 0) + 1 from public.routes r where r.university_id = v.university_id),
      v.cities, coalesce(v.boarding_time_to, '15:30'), coalesce(v.boarding_time_from, '17:30'), v_stops, v_uid)
    returning * into v;
  else
    update public.routes
    set cities = v.cities, boarding_time_to = v.boarding_time_to, boarding_time_from = v.boarding_time_from,
        stops = v_stops, version = version + 1, updated_by = v_uid
    where id = p_route_id
    returning * into v;

    v_trips := private.lock_upcoming_trips(p_route_id);
    perform private.rename_points(v_trips, e ->> 'name', e -> 'points')
    from jsonb_array_elements(p_payload -> 'stops') e
    where jsonb_typeof(e -> 'points') = 'array';
    foreach v_id in array v_trips loop
      perform private.apply_route(v_id);
    end loop;
  end if;
  return jsonb_build_object('id', v.id, 'version', v.version, 'trips', cardinality(v_trips));
exception
  when unique_violation then
    perform private.fail('BDT_ROUTE_EXISTS');
  when data_exception or integrity_constraint_violation then
    perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- Une ligne qui a servi à un voyage est conservée : ses billets en dépendent.
create function public.admin_delete_route(p_route_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_role('owner');
  perform private.begin_action('Ligne supprimée');
  delete from public.routes where id = p_route_id;
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
exception when foreign_key_violation then
  perform private.fail('BDT_ROUTE_IN_USE');
end;
$$;

-- payload : seulement ce qui change, parmi name, short_name, is_open et
-- campus_points = [{ name, was? }] (lieux de rendez-vous au retour).
create function public.admin_save_university(p_id text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v public.universities;
  v_points jsonb := p_payload -> 'campus_points';
  v_trips uuid[];
  v_trip uuid;
begin
  perform private.begin_action('Université modifiée');
  select * into v from public.universities where id = p_id for no key update;
  if v.id is null then perform private.fail('BDT_NOT_FOUND'); end if;
  v := jsonb_populate_record(v, p_payload - 'id' - 'campus_points');
  if v_points is not null then
    v.campus_points := array(
      select btrim(e ->> 'name') from jsonb_array_elements(v_points) with ordinality as x(e, o) order by o);
    if exists (select 1 from unnest(v.campus_points) c where length(coalesce(c, '')) not between 1 and 80)
       or (select count(*) > count(distinct lower(c)) from unnest(v.campus_points) c) then
      perform private.fail('BDT_INVALID_INPUT');
    end if;
  end if;

  update public.universities
  set name = btrim(v.name), short_name = btrim(v.short_name), is_open = v.is_open,
      campus_points = v.campus_points, updated_by = v_uid
  where id = p_id;

  if v_points is not null then
    v_trips := private.lock_upcoming_trips(null, p_id);
    perform private.rename_points(v_trips, null, v_points);
    foreach v_trip in array v_trips loop
      perform private.apply_campus_points(v_trip);
    end loop;
  end if;
exception when data_exception or integrity_constraint_violation then
  perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Voyages (owner)
-- -----------------------------------------------------------------------------

-- Un voyage publié doit pouvoir être payé : au moins un tarif et, en mode manuel,
-- le lien Wave des réglages.
create function private.check_publishable(p_trip_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.trip_stops s where s.trip_id = p_trip_id and s.fare > 0) then
    perform private.fail('BDT_FARES_MISSING');
  end if;
  if exists (select 1 from public.public_settings s
             where s.id = 1 and not s.wave_auto and s.wave_link is null) then
    perform private.fail('BDT_PAYMENT_LINK_REQUIRED');
  end if;
end;
$$;

-- payload = { bus_label, route_id, direction, departure_at, capacity, is_published?,
--             boarding_time?, registration_closes_at? }
-- Par défaut : heure d'embarquement de la ligne, inscriptions closes 1 h avant.
create or replace function public.admin_create_trip(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_trip public.trips;
  v_route public.routes;
begin
  perform private.begin_action('Création d''un voyage');
  v_trip := jsonb_populate_record(null::public.trips, p_payload);
  if v_trip.departure_at <= now() then perform private.fail('BDT_DEPARTURE_PAST'); end if;
  -- « for share » : la ligne ne change pas pendant qu'on la recopie.
  select * into v_route from public.routes where id = v_trip.route_id for share;

  insert into public.trips (bus_label, route_id, direction, departure_at, boarding_time, registration_closes_at,
    capacity, is_published, created_by, updated_by)
  values (btrim(v_trip.bus_label), v_trip.route_id, v_trip.direction, v_trip.departure_at,
    coalesce(v_trip.boarding_time, case v_trip.direction when 'to_campus' then v_route.boarding_time_to
                                                         else v_route.boarding_time_from end),
    coalesce(v_trip.registration_closes_at, v_trip.departure_at - interval '1 hour'),
    v_trip.capacity, coalesce(v_trip.is_published, false), v_uid, v_uid)
  returning * into v_trip;

  perform private.apply_route(v_trip.id);
  if v_trip.is_published then perform private.check_publishable(v_trip.id); end if;
  return jsonb_build_object('id', v_trip.id, 'version', v_trip.version);
exception
  when unique_violation then
    perform private.fail('BDT_BUS_ALREADY_SCHEDULED');
  when data_exception or integrity_constraint_violation then
    perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- payload : seulement les champs à modifier, parmi bus_label, route_id, direction,
-- departure_at, boarding_time, registration_closes_at, capacity.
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
  v_moved boolean;
begin
  perform private.begin_action('Modification du voyage');
  v_old := private.lock_trip_version(p_trip_id, p_version);
  v_new := jsonb_populate_record(v_old, p_payload);
  v_moved := (v_new.route_id, v_new.direction) is distinct from (v_old.route_id, v_old.direction);

  if v_moved and exists (select 1 from public.passengers p where p.trip_id = p_trip_id) then
    perform private.fail('BDT_ORIGIN_LOCKED');
  end if;
  -- Jamais moins de places que de personnes déjà inscrites.
  if v_new.capacity < v_old.capacity - private.free_seats(p_trip_id, clock_timestamp()) then
    perform private.fail('BDT_CAPACITY_TOO_SMALL');
  end if;

  update public.trips
  set bus_label = btrim(v_new.bus_label), route_id = v_new.route_id, direction = v_new.direction,
      departure_at = v_new.departure_at, boarding_time = v_new.boarding_time,
      registration_closes_at = v_new.registration_closes_at, capacity = v_new.capacity,
      version = version + 1, updated_by = v_uid
  where id = p_trip_id;

  if v_moved then   -- nouvel itinéraire
    delete from public.boarding_points where trip_id = p_trip_id;
    delete from public.trip_stops where trip_id = p_trip_id;
    perform private.apply_route(p_trip_id);
  end if;
  if v_old.is_published then perform private.check_publishable(p_trip_id); end if;
  -- Départ avancé : une réservation en attente ne dépasse pas l'heure du départ.
  update public.passengers set expires_at = v_new.departure_at
  where trip_id = p_trip_id and state = 'pending' and expires_at > v_new.departure_at;
  return jsonb_build_object('id', p_trip_id, 'version', v_old.version + 1);
exception
  when unique_violation then
    perform private.fail('BDT_BUS_ALREADY_SCHEDULED');
  when data_exception or integrity_constraint_violation then
    perform private.fail('BDT_INVALID_INPUT');
end;
$$;

create or replace function public.admin_set_trip_published(p_trip_id uuid, p_version int, p_published boolean)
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
  if p_published then perform private.check_publishable(p_trip_id); end if;
  update public.trips
  set is_published = coalesce(p_published, false), version = version + 1, updated_by = v_uid
  where id = p_trip_id;
  return jsonb_build_object('id', p_trip_id, 'version', v_trip.version + 1);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Valider
-- -----------------------------------------------------------------------------

-- Le travail commun à l'organisateur (« Valider ») et à Wave (migration 0020).
-- p_ids : passagers EN ATTENTE de cette réservation, déjà verrouillée. Pour ceux
-- dont l'heure est passée, la place a été libérée : on revérifie doublons, quota
-- et places. Refuse sans rien écrire si l'un d'eux ne passe pas.
-- p_deposit : on a reçu l'acompte de chacun, et non son tarif entier.
create function private.confirm_passengers(
  p_booking public.bookings, p_ids uuid[], p_deposit boolean, p_by uuid, p_now timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bus record;
  v_free int;
begin
  for v_bus in
    select p.trip_id, t.deleted_at,
           array_agg(p.id) filter (where p.expires_at <= p_now) as expired,
           jsonb_agg(jsonb_build_object('phone', p.phone, 'full_name', p.full_name))
             filter (where p.expires_at <= p_now) as people
    from public.passengers p join public.trips t on t.id = p.trip_id
    where p.id = any(p_ids)
    group by p.trip_id, t.deleted_at
  loop
    if v_bus.deleted_at is not null then perform private.fail('BDT_TRIP_DELETED'); end if;
    if v_bus.expired is not null then
      perform private.check_departure(private.departure_trip_ids(array[v_bus.trip_id]),
        p_booking.booker_phone, v_bus.people, v_bus.expired, p_now);
      v_free := private.free_seats(v_bus.trip_id, p_now);
      if v_free < cardinality(v_bus.expired) then
        perform private.fail('BDT_BUS_FULL', jsonb_build_object('free_seats', v_free));
      end if;
    end if;
  end loop;

  update public.passengers
  set state = 'confirmed', paid_amount = private.amount_due(price, deposit_amount, p_deposit),
      confirmed_at = p_now, confirmed_by = p_by
  where id = any(p_ids);
  perform private.queue_message(p_booking.id, 'booking_validated',
    'Votre réservation est validée ! Votre billet est prêt.');
end;
$$;

-- « Valider » : l'organisateur a vu l'argent dans Wave. Porte sur toute la
-- réservation, ou seulement sur p_passenger_ids (« Valider une partie »).
-- p_deposit : acompte ou tarif entier reçu ; vide = ce que l'étudiant a choisi.
-- Renvoie { validated, already } ; already = true : quelqu'un l'avait déjà fait,
-- et l'étudiant ne reçoit pas un second message.
drop function public.admin_validate(uuid, uuid[]);
create function public.admin_validate(
  p_booking_id uuid, p_passenger_ids uuid[] default null, p_deposit boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
  v_booking public.bookings;
  v_total int;
  v_blocked int;
  v_pending uuid[];
begin
  perform private.begin_action('Réservation validée');
  v_booking := private.lock_booking(p_booking_id);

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

  perform private.confirm_passengers(v_booking, v_pending, coalesce(p_deposit, v_booking.pay_deposit),
    v_uid, clock_timestamp());
  -- Un paiement Wave resté en suspens sur cette réservation est donc réglé.
  update public.wave_payments set handled_at = now(), handled_by = v_uid
  where booking_id = p_booking_id and problem is not null and handled_at is null;
  return jsonb_build_object('validated', cardinality(v_pending), 'already', false);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Passagers (agent)
-- -----------------------------------------------------------------------------

-- Transfert vers un autre bus de la même université, dans le même sens, s'il reste
-- une place. L'arrêt et les points sont retrouvés par leur nom ; l'argent versé
-- suit, le tarif est celui du nouveau bus.
create or replace function public.admin_move_passenger(p_passenger_id uuid, p_to_trip_id uuid)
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
  v_stop uuid;
  v_boarding uuid;
  v_dropoff uuid;
  v_price int;
  v_now timestamptz;
begin
  perform private.begin_action('Transfert de passager');
  v_p := private.lock_passenger(p_passenger_id, p_to_trip_id);
  v_now := clock_timestamp();
  select * into v_from from public.trips where id = v_p.trip_id;
  select * into v_to from public.trips where id = p_to_trip_id;

  if v_p.boarded_at is not null then perform private.fail('BDT_ALREADY_BOARDED'); end if;
  if v_p.state in ('cancelled', 'refused') then perform private.fail('BDT_NOT_EDITABLE'); end if;
  if v_to.id is null or v_to.id = v_from.id or v_to.direction <> v_from.direction
     or v_to.deleted_at is not null or v_to.departure_at <= v_now
     or (select count(distinct r.university_id) from public.routes r where r.id in (v_from.route_id, v_to.route_id)) > 1 then
    perform private.fail('BDT_MOVE_IMPOSSIBLE');
  end if;
  if private.free_seats(v_to.id, v_now) < 1 then
    perform private.fail('BDT_BUS_FULL', jsonb_build_object('free_seats', 0));
  end if;

  select s.id into v_stop
  from public.trip_stops s
  join public.trip_stops old on old.id = v_p.stop_id
  where s.trip_id = v_to.id and lower(btrim(s.name)) = lower(btrim(old.name)) and s.fare > 0;
  if v_stop is null then perform private.fail('BDT_MOVE_IMPOSSIBLE'); end if;
  -- Même point si possible, sinon le premier qui convient.
  v_boarding := private.similar_point(v_to.id, case when v_to.direction = 'to_campus' then v_stop end,
                                      v_p.boarding_point_id);
  if v_to.direction = 'from_campus' then
    v_dropoff := private.similar_point(v_to.id, v_stop, v_p.dropoff_point_id);
  end if;
  v_price := private.fare_for(v_to, v_stop, v_boarding, v_dropoff);

  perform private.check_duplicates(private.departure_trip_ids(array[v_to.id]),
    jsonb_build_array(to_jsonb(v_p)), array[v_p.id], v_now);

  update public.passengers
  set trip_id = v_to.id, stop_id = v_stop, boarding_point_id = v_boarding, dropoff_point_id = v_dropoff,
      price = v_price, expires_at = least(expires_at, v_to.departure_at)
  where id = v_p.id;
  insert into public.passenger_moves (passenger_id, from_trip_id, to_trip_id, old_price, new_price, moved_by)
  values (v_p.id, v_from.id, v_to.id, v_p.price, v_price, v_uid);
  return jsonb_build_object('trip_id', v_to.id, 'old_price', v_p.price, 'new_price', v_price,
    'remaining', private.remaining_to_pay(v_price, v_p.paid_amount));
end;
$$;

create function private.similar_point(p_trip_id uuid, p_stop_id uuid, p_old uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id
  from public.boarding_points b
  left join public.boarding_points old on old.id = p_old
  where b.trip_id = p_trip_id and b.stop_id is not distinct from p_stop_id and b.is_active
  order by coalesce(lower(btrim(b.name)) = lower(btrim(old.name)), false) desc, b.position
  limit 1;
$$;

-- Corriger une fiche. payload : seulement les champs à modifier, parmi full_name,
-- phone, stop_id, boarding_point_id, dropoff_point_id. Changer d'arrêt ou de point
-- remet le tarif en vigueur.
create or replace function public.admin_update_passenger(p_passenger_id uuid, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.passengers;
  v_new public.passengers;
  v_trip public.trips;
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

  if (v_new.stop_id, v_new.boarding_point_id, v_new.dropoff_point_id)
     is distinct from (v_old.stop_id, v_old.boarding_point_id, v_old.dropoff_point_id) then
    v_new.price := private.fare_for(v_trip, v_new.stop_id, v_new.boarding_point_id, v_new.dropoff_point_id);
  else
    v_new.price := v_old.price;
  end if;

  if private.is_active(v_old, v_now) then
    perform private.check_duplicates(private.departure_trip_ids(array[v_trip.id]),
      jsonb_build_array(to_jsonb(v_new)), array[v_old.id], v_now);
  end if;

  update public.passengers
  set full_name = v_new.full_name, phone = v_new.phone, stop_id = v_new.stop_id,
      boarding_point_id = v_new.boarding_point_id, dropoff_point_id = v_new.dropoff_point_id, price = v_new.price
  where id = v_old.id;
  -- Le passager est aussi le réservataire : on corrige les deux, car c'est avec ce
  -- numéro qu'il ouvre « Mes billets ».
  update public.bookings b
  set booker_name = v_new.full_name, booker_phone = v_new.phone
  where b.id = v_old.booking_id and b.booker_phone = v_old.phone
    and private.normalize_name(b.booker_name) = private.normalize_name(v_old.full_name);
exception when data_exception or integrity_constraint_violation then
  perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- Lit un QR « BDT:<identifiant> » sans rien modifier. result = valid,
-- already_boarded, other_bus, not_confirmed, cancelled ou unknown.
create or replace function public.admin_check_ticket(p_token text, p_trip_id uuid default null)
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
      'boarded_at', v_p.boarded_at,
      'remaining', private.remaining_to_pay(v_p.price, v_p.paid_amount),
      'stop', s.name,
      'boarding_point', b.name,
      'trip_id', t.id,
      'bus_label', t.bus_label,
      'cities', private.trip_cities(r.cities, u.city, t.direction),
      'departure_at', t.departure_at)
    from public.trips t
    join public.routes r on r.id = t.route_id
    join public.universities u on u.id = r.university_id,
      public.trip_stops s, public.boarding_points b
    where t.id = v_p.trip_id and s.id = v_p.stop_id and b.id = v_p.boarding_point_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Annulation, correction, réglages (owner)
-- -----------------------------------------------------------------------------

-- Annule un passager validé : la place se libère, le montant versé reste enregistré.
create or replace function public.admin_cancel_passenger(p_passenger_id uuid, p_reason text default null)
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
  set state = 'cancelled', cancelled_at = now(), cancelled_by = v_uid,
      cancel_reason = left(nullif(btrim(p_reason), ''), 300)
  where id = v_p.id;
end;
$$;

-- Validation faite par erreur : retour « en attente », avec un nouveau délai. Le
-- motif figure dans le journal.
create or replace function public.admin_void_validation(p_booking_id uuid, p_reason text default null)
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
  set state = 'pending', paid_amount = 0, confirmed_at = null, confirmed_by = null,
      expires_at = private.hold_until(v_now, t.departure_at)
  from public.trips t
  where p.booking_id = p_booking_id and p.state = 'confirmed' and t.id = p.trip_id;
  get diagnostics v_count = row_count;
  if v_count = 0 then perform private.fail('BDT_NOT_CONFIRMED'); end if;
  update public.bookings set expiry_notified_at = null where id = p_booking_id;
  return jsonb_build_object('voided', v_count);
end;
$$;

-- payload : seulement les réglages à modifier.
create or replace function public.admin_update_settings(p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v public.public_settings;
  v_payable boolean;   -- les étudiants pouvaient-ils payer avant ce changement ?
begin
  perform private.begin_action('Réglages modifiés');
  select * into v from public.public_settings where id = 1 for update;
  v_payable := v.wave_auto or v.wave_link is not null;
  v := jsonb_populate_record(v, p_payload);
  -- Collé avec « ?amount=… » : on garde le lien seul.
  v.wave_link := nullif(split_part(btrim(v.wave_link), '?', 1), '');

  -- Des caravanes sont en vente : il doit rester un moyen de payer.
  if v_payable and not v.wave_auto and v.wave_link is null and exists (
       select 1 from public.trips t
       where t.is_published and t.deleted_at is null and t.departure_at > now()) then
    perform private.fail('BDT_PAYMENT_LINK_REQUIRED');
  end if;

  update public.public_settings
  set brand_name = btrim(v.brand_name), brand_suffix = v.brand_suffix, tagline = v.tagline,
      manager_last_name = v.manager_last_name, manager_first_name = v.manager_first_name,
      manager_role = v.manager_role, manager_place = v.manager_place,
      manager_occupation = v.manager_occupation, manager_field = v.manager_field,
      manager_residence = v.manager_residence, manager_city = v.manager_city,
      manager_photo_path = v.manager_photo_path, photo_focus_y = v.photo_focus_y, photo_zoom = v.photo_zoom,
      contact_phone = v.contact_phone, whatsapp_phone = v.whatsapp_phone,
      whatsapp_group_url = v.whatsapp_group_url, meeting_point_maps_url = v.meeting_point_maps_url,
      commitments_text = v.commitments_text, advantages_text = v.advantages_text,
      advantages_image_url = v.advantages_image_url, advantages_video_url = v.advantages_video_url,
      booking_expiry_hours = v.booking_expiry_hours, max_seats_per_booker = v.max_seats_per_booker,
      gathering_hours = v.gathering_hours, notice_hours = v.notice_hours,
      deposit_amount = v.deposit_amount, wave_link = v.wave_link, wave_auto = v.wave_auto,
      whatsapp_enabled = v.whatsapp_enabled, updated_by = v_uid
  where id = 1;
exception when data_exception or integrity_constraint_violation then
  perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Vues lues par les listes. security_invoker : les règles de lecture (RLS)
--    s'appliquent à celui qui lit.
-- -----------------------------------------------------------------------------

-- Une ligne par passager, statut et reste à payer déjà calculés.
create view public.admin_passengers with (security_invoker = true) as
select
  p.id, p.booking_id, p.trip_id, p.full_name, p.phone,
  private.passenger_status(p.state, p.expires_at, p.boarded_at, now()) as status,
  p.expires_at, p.price, p.paid_amount,
  least(p.price, p.deposit_amount) as deposit,
  private.remaining_to_pay(p.price, p.paid_amount) as remaining,
  (select coalesce(sum(r.amount), 0)::int from public.refunds r where r.passenger_id = p.id) as refunded,
  p.stop_id, s.name as stop, s.position as stop_position,
  p.boarding_point_id, bp.name as boarding_point,
  p.dropoff_point_id, dp.name as dropoff_point,
  p.confirmed_at, p.refuse_reason, p.cancelled_at, p.cancel_reason, p.boarded_at, p.created_at,
  t.bus_label, t.bus_number, t.direction, t.departure_at,
  u.id as university_id, u.short_name as university,
  b.booker_name, b.booker_phone, b.payer_phone, b.payment_reference, b.pay_deposit,
  -- Payé par Wave, sans intervention : numéro de la transaction.
  (select w.transaction_id from public.wave_payments w
   where w.booking_id = p.booking_id and w.status = 'paid' and p.id = any(w.passenger_ids)
   order by w.paid_at desc limit 1) as wave_transaction,
  -- Simple avertissement : cette référence figure aussi sur une autre réservation.
  b.payment_reference is not null and exists (
    select 1 from public.bookings o
    where lower(btrim(o.payment_reference)) = lower(btrim(b.payment_reference)) and o.id <> b.id
  ) as reference_reused,
  private.sans_accents(concat_ws(' ', p.full_name, b.booker_name, p.phone, b.booker_phone,
    b.payer_phone, b.payment_reference)) as search
from public.passengers p
join public.bookings b on b.id = p.booking_id
join public.trips t on t.id = p.trip_id
join public.routes ro on ro.id = t.route_id
join public.universities u on u.id = ro.university_id
join public.trip_stops s on s.id = p.stop_id
join public.boarding_points bp on bp.id = p.boarding_point_id
left join public.boarding_points dp on dp.id = p.dropoff_point_id;

-- Les voyages, avec leurs chiffres. Même règle que private.free_seats : une place
-- est prise par un passager validé, ou en attente et pas encore expiré.
create view public.admin_trips with (security_invoker = true) as
select
  t.id, t.bus_label, t.bus_number, t.route_id, t.direction,
  u.id as university_id, u.short_name as university,
  private.trip_cities(r.cities, u.city, t.direction) as cities,
  t.departure_at, t.boarding_time, t.registration_closes_at, t.capacity,
  t.is_published, t.deleted_at, t.version, t.created_at,
  n.pending, n.confirmed, n.boarded, n.expired,
  greatest(t.capacity - n.pending - n.confirmed, 0) as free_seats,
  n.received,     -- montants reçus, moins les remboursements
  n.to_collect    -- reste à encaisser le jour du départ
from public.trips t
join public.routes r on r.id = t.route_id
join public.universities u on u.id = r.university_id
cross join lateral (
  select
    (count(*) filter (where p.status = 'pending'))::int as pending,
    (count(*) filter (where p.status in ('confirmed', 'boarded')))::int as confirmed,
    (count(*) filter (where p.status = 'boarded'))::int as boarded,
    (count(*) filter (where p.status = 'expired'))::int as expired,
    coalesce(sum(p.paid_amount - p.refunded), 0)::int as received,
    coalesce(sum(p.remaining) filter (where p.status in ('confirmed', 'boarded')), 0)::int as to_collect
  from public.admin_passengers p
  where p.trip_id = t.id
) n;

-- Même vue que dans la migration 0015 ; seule la ligne « name » change : une ligne
-- porte le nom de ses villes, un paiement Wave celui du réservataire.
create or replace view public.admin_journal with (security_invoker = true) as
select
  l.txid, l.at, l.action, l.actor_kind,
  a.display_name as actor,
  jsonb_agg(jsonb_build_object(
    'table', l.table_name,
    'op', l.op,
    'name', coalesce(r.ligne ->> 'full_name', r.ligne ->> 'booker_name', r.ligne ->> 'display_name',
                     r.ligne ->> 'name',
                     (select p.full_name from public.passengers p
                      where p.id = (r.ligne ->> 'passenger_id')::uuid),
                     (select b.booker_name from public.bookings b
                      where b.id = (r.ligne ->> 'booking_id')::uuid),
                     (select string_agg(c, ' – ') from jsonb_array_elements_text(r.ligne -> 'cities') c)
                       || ' (' || (r.ligne ->> 'university_id') || ')'),
    'bus', coalesce(r.ligne ->> 'bus_label',
                    (select t.bus_label from public.trips t where t.id = (r.ligne ->> 'trip_id')::uuid)),
    'fields', private.changed_fields(l.old_row, l.new_row)
  ) order by l.id) as changes
from audit.log l
cross join lateral (select coalesce(l.new_row, l.old_row) as ligne) r
left join public.admins a on a.user_id = l.actor_id
group by l.txid, l.at, l.action, l.actor_kind, a.display_name;

-- -----------------------------------------------------------------------------
-- Droits
-- -----------------------------------------------------------------------------
grant select on public.admin_passengers, public.admin_trips to authenticated;
grant execute on function
  private.remaining_to_pay(int, int),
  private.trip_cities(text[], text, public.trip_direction)
  to authenticated;
grant execute on function
  public.admin_validate(uuid, uuid[], boolean),
  public.admin_save_route(uuid, int, jsonb),
  public.admin_delete_route(uuid),
  public.admin_save_university(text, jsonb)
  to authenticated;
