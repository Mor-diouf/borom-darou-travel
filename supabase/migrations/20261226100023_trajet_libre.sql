-- =============================================================================
-- 0023 — L'organisateur définit le trajet en créant la caravane
--
-- Avant : des lignes toutes faites (« Dakar – Mbour »), avec leurs arrêts, recopiées
-- dans chaque voyage. Maintenant, chaque voyage a son propre trajet : un lieu de
-- départ, un lieu d'arrivée (l'un des deux est l'université), des arrêts entre les
-- deux, et pour chacun ses lieux de montée et son prix.
--
-- Une « ligne » (table routes) n'est plus qu'un nom, « Dakar – Ziguinchor », créé tout
-- seul. Il réunit les bus d'un même trajet. Les voyages existants gardent leurs arrêts.
-- =============================================================================

select private.begin_action('Trajet défini par caravane', 'system');

-- Bambey et Thiès ouvrent aussi.
update public.universities set is_open = true where not is_open;

-- -----------------------------------------------------------------------------
-- 1. Les lignes toutes faites disparaissent
-- -----------------------------------------------------------------------------
drop function public.admin_save_route(uuid, int, jsonb);
drop function public.admin_delete_route(uuid);
drop function private.apply_route(uuid);
drop function private.apply_campus_points(uuid);
drop function private.lock_upcoming_trips(uuid, text);

-- Deux lignes qui partent du même lieu n'en font plus qu'une.
update public.trips t set route_id = c.garde
from (
  select r.id, first_value(r.id) over (
    partition by r.university_id, lower(btrim(r.cities[1])) order by r.position, r.id) as garde
  from public.routes r
  where exists (select 1 from public.trips x where x.route_id = r.id)
) c
where c.id = t.route_id and c.garde <> c.id;

-- Le journal garde ce qui est effacé ici, arrêts et tarifs compris.
delete from public.routes r where not exists (select 1 from public.trips t where t.route_id = r.id);
update public.routes set cities = array[btrim(cities[1])];
alter table public.routes
  drop column stops, drop column version, drop column boarding_time_to, drop column boarding_time_from;

-- La ligne d'un voyage, d'après le bout qui n'est pas l'université. Créée au besoin.
create function private.route_for(p_university_id text, p_end text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  for i in 1..2 loop
    select r.id into v_id from public.routes r
    where r.university_id = p_university_id and lower(r.cities[1]) = lower(btrim(p_end))
    order by r.position limit 1;
    exit when v_id is not null or i = 2;
    insert into public.routes (university_id, position, cities)
    select p_university_id, coalesce(max(r.position), 0) + 1, array[btrim(p_end)]
    from public.routes r where r.university_id = p_university_id
    on conflict (university_id, cities) do nothing;
  end loop;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Écrire le trajet d'un voyage
-- -----------------------------------------------------------------------------

-- Un arrêt simplement renommé garde ses passagers. « was » = son nom à l'ouverture
-- du formulaire. Même règle que private.rename_points().
create function private.rename_stops(p_trip_id uuid, p_stops jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.trip_stops s set name = btrim(e ->> 'name')
  from jsonb_array_elements(p_stops) e
  where s.trip_id = p_trip_id
    and lower(btrim(s.name)) = lower(btrim(e ->> 'was'))
    and lower(btrim(e ->> 'was')) <> lower(btrim(e ->> 'name'))
    and not exists (select 1 from public.trip_stops o
                    where o.trip_id = p_trip_id and lower(btrim(o.name)) = lower(btrim(e ->> 'name')));
$$;

-- p_stops : dans l'ordre du voyage, sans l'université :
--   [{ name, fare, was?, points: [{ name, fare?, was? }] }]
--   aller  : le départ, puis les arrêts. On y MONTE.
--   retour : les arrêts, puis l'arrivée. On y DESCEND.
-- p_campus : au retour, où l'on monte à l'université, [{ name, was? }]. Vide : les
--   lieux proposés pour cette université, ou son nom.
-- Un arrêt ou un point retiré qui figure sur un billet y reste, mais n'est plus proposé.
create function private.apply_trip_route(p_trip_id uuid, p_stops jsonb, p_campus jsonb default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_outward boolean;
  v_stops   jsonb := private.clean_stops(p_stops);
  v_campus  jsonb;
  v_stop    record;
  v_id      uuid;
  v_kept    uuid[] := '{}';
begin
  select t.direction = 'to_campus' into v_outward from public.trips t where t.id = p_trip_id;

  perform private.rename_stops(p_trip_id, p_stops);
  perform private.rename_points(array[p_trip_id], e ->> 'name', e -> 'points')
  from jsonb_array_elements(p_stops) e
  where jsonb_typeof(e -> 'points') = 'array';

  for v_stop in
    select e ->> 'name' as name, (e ->> 'fare')::int as fare, ord as position,
           -- À l'aller, un arrêt sans lieu précis reçoit un point à son propre nom.
           case when v_outward and e -> 'points' = '[]'
                then jsonb_build_array(jsonb_build_object('name', e ->> 'name'))
                else e -> 'points' end as points
    from jsonb_array_elements(v_stops) with ordinality as a(e, ord)
  loop
    insert into public.trip_stops (trip_id, position, name, fare)
    values (p_trip_id, v_stop.position, v_stop.name, v_stop.fare)
    on conflict (trip_id, lower(btrim(name)))
    do update set position = excluded.position, name = excluded.name, fare = excluded.fare
    returning id into v_id;
    v_kept := v_kept || v_id;
    perform private.apply_points(p_trip_id, v_id, v_stop.points);
  end loop;

  -- Arrêts retirés : effacés, ou fermés (tarif 0, en fin de liste) s'ils figurent sur un billet.
  for v_stop in
    select s.id, exists (select 1 from public.passengers p where p.stop_id = s.id) as used,
           row_number() over (order by s.position) as rang
    from public.trip_stops s where s.trip_id = p_trip_id and s.id <> all(v_kept)
  loop
    perform private.apply_points(p_trip_id, v_stop.id, '[]');
    if v_stop.used then
      update public.trip_stops set fare = 0, position = jsonb_array_length(v_stops) + v_stop.rang
      where id = v_stop.id;
    else
      delete from public.trip_stops where id = v_stop.id;
    end if;
  end loop;

  if v_outward then return; end if;
  -- Mêmes contrôles que pour les points d'un arrêt : noms remplis, pas de doublon.
  v_campus := private.clean_stops(jsonb_build_array(
    jsonb_build_object('name', '-', 'fare', 0, 'points', coalesce(p_campus, '[]')))) -> 0 -> 'points';
  if v_campus = '[]' then
    select jsonb_agg(jsonb_build_object('name', c.name) order by c.ord) into v_campus
    from public.trips t
    join public.routes r on r.id = t.route_id
    join public.universities u on u.id = r.university_id,
      unnest(case when u.campus_points = '{}' then array[u.name] else u.campus_points end)
        with ordinality as c(name, ord)
    where t.id = p_trip_id;
  else
    perform private.rename_points(array[p_trip_id], null, p_campus);
  end if;
  perform private.apply_points(p_trip_id, null, v_campus);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Créer et modifier une caravane (owner)
-- -----------------------------------------------------------------------------

-- payload = { bus_label, university_id, direction, stops, campus_points?, departure_at,
--             boarding_time, capacity, is_published?, registration_closes_at? }
-- stops et campus_points : voir private.apply_trip_route(). Par défaut, les
-- inscriptions ferment 1 h avant le départ.
create or replace function public.admin_create_trip(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v_trip public.trips;
  v_stops jsonb;
begin
  perform private.begin_action('Création d''un voyage');
  v_trip := jsonb_populate_record(null::public.trips, p_payload);
  if v_trip.departure_at <= now() then perform private.fail('BDT_DEPARTURE_PAST'); end if;
  v_stops := private.clean_stops(p_payload -> 'stops');

  insert into public.trips (bus_label, route_id, direction, departure_at, boarding_time, registration_closes_at,
    capacity, is_published, created_by, updated_by)
  values (btrim(v_trip.bus_label),
    private.route_for(p_payload ->> 'university_id',
                      v_stops -> case v_trip.direction when 'to_campus' then 0 else -1 end ->> 'name'),
    v_trip.direction, v_trip.departure_at, v_trip.boarding_time,
    coalesce(v_trip.registration_closes_at, v_trip.departure_at - interval '1 hour'),
    v_trip.capacity, coalesce(v_trip.is_published, false), v_uid, v_uid)
  returning * into v_trip;

  perform private.apply_trip_route(v_trip.id, p_payload -> 'stops', p_payload -> 'campus_points');
  if v_trip.is_published then perform private.check_publishable(v_trip.id); end if;
  return jsonb_build_object('id', v_trip.id, 'version', v_trip.version);
exception
  when unique_violation then
    perform private.fail('BDT_BUS_ALREADY_SCHEDULED');
  when data_exception or integrity_constraint_violation then
    perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- payload : seulement ce qui change. Le trajet se donne en entier : university_id,
-- direction, stops et campus_points ensemble. Les réservations existantes gardent
-- leur prix et leurs paiements.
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
  v_stops jsonb;
  v_moved boolean;
begin
  perform private.begin_action('Modification du voyage');
  v_old := private.lock_trip_version(p_trip_id, p_version);
  v_new := jsonb_populate_record(v_old, p_payload - 'route_id');
  if p_payload ? 'stops' then
    v_stops := private.clean_stops(p_payload -> 'stops');
    v_new.route_id := private.route_for(p_payload ->> 'university_id',
      v_stops -> case v_new.direction when 'to_campus' then 0 else -1 end ->> 'name');
  elsif v_new.direction is distinct from v_old.direction then
    perform private.fail('BDT_INVALID_INPUT');   -- un autre sens demande un autre trajet
  end if;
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

  if v_moved then   -- autre trajet : on repart de zéro
    delete from public.boarding_points where trip_id = p_trip_id;
    delete from public.trip_stops where trip_id = p_trip_id;
  end if;
  if v_stops is not null then
    perform private.apply_trip_route(p_trip_id, p_payload -> 'stops', p_payload -> 'campus_points');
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

-- payload : seulement ce qui change, parmi name, short_name, is_open et campus_points
-- (lieux de rendez-vous proposés dans les nouvelles caravanes de retour).
create or replace function public.admin_save_university(p_id text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('owner');
  v public.universities;
begin
  perform private.begin_action('Université modifiée');
  select * into v from public.universities where id = p_id for no key update;
  if v.id is null then perform private.fail('BDT_NOT_FOUND'); end if;
  v := jsonb_populate_record(v, p_payload - 'id');
  v.campus_points := array(select btrim(c) from unnest(v.campus_points) with ordinality as x(c, o) order by o);
  if exists (select 1 from unnest(v.campus_points) c where length(coalesce(c, '')) not between 1 and 80)
     or (select count(*) > count(distinct lower(c)) from unnest(v.campus_points) c) then
    perform private.fail('BDT_INVALID_INPUT');
  end if;

  update public.universities
  set name = btrim(v.name), short_name = btrim(v.short_name), is_open = v.is_open,
      campus_points = v.campus_points, updated_by = v_uid
  where id = p_id;
exception when data_exception or integrity_constraint_violation then
  perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Site public : les trajets d'une université sont ceux des caravanes publiées
-- -----------------------------------------------------------------------------
create or replace function public.get_public_universities()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', u.id,
    'name', u.name,
    'short_name', u.short_name,
    'city', u.city,
    'is_open', u.is_open,
    'routes', (
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'cities', r.cities) order by r.position), '[]')
      from public.routes r
      where r.university_id = u.id
        and exists (select 1 from public.trips t
                    where t.route_id = r.id and t.is_published and t.deleted_at is null)),
    'open_trips', (
      select count(*) from public.trips t join public.routes r on r.id = t.route_id
      where r.university_id = u.id and private.trip_is_open(t))
  ) order by u.position), '[]')
  from public.universities u;
$$;
