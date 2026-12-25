-- =============================================================================
-- 0016 — Une caravane par université (docs/ARCHITECTURE.md, V2)
--
--   université  Ziguinchor, Kolda… ouverte ou « indisponible pour l'instant » ;
--   ligne       Dakar – Mbour – (université), avec ses arrêts, ses points
--               d'embarquement et ses tarifs, valables à l'aller ET au retour ;
--   voyage      un bus, sur une ligne, dans un sens, à une date.
--
-- La ligne remplace les « modèles d'itinéraires » : la modifier met à jour les
-- voyages à venir. Les réservations déjà faites gardent leur prix.
-- =============================================================================

select private.begin_action('Passage aux lignes par université', 'system');

-- Vues et fonctions qui parlaient de la ville de départ (« origin ») ou des
-- modèles : recréées dans les migrations 0018 et 0019.
drop view public.admin_trips;
drop view public.admin_passengers;
drop function public.admin_save_stops(uuid, int, jsonb);
drop function public.admin_save_boarding_points(uuid, int, jsonb);
drop function private.set_trip_route(uuid, public.trip_origin, jsonb, jsonb);
drop function private.build_trip_route(uuid, public.trip_origin);
drop function private.point_valid_for_stop(public.trips, uuid, uuid);

-- -----------------------------------------------------------------------------
-- 1. Universités
-- -----------------------------------------------------------------------------
create table public.universities (
  id            text primary key check (id ~ '^[a-z0-9-]{2,40}$'),   -- dans l'adresse : /universites/kolda
  position      smallint not null unique,
  name          text not null check (length(btrim(name)) between 1 and 80),
  short_name    text not null check (length(btrim(short_name)) between 1 and 20),
  city          text not null check (length(btrim(city)) between 1 and 40),   -- bout de toutes ses lignes
  is_open       boolean not null default false,   -- false = « indisponible pour l'instant »
  -- Lieux de rendez-vous au retour. Vide : le nom de l'université sert de lieu.
  campus_points text[] not null default '{}',
  updated_at    timestamptz not null default now(),
  updated_by    uuid
);

insert into public.universities (position, id, name, short_name, city, is_open, campus_points) values
  (1, 'ziguinchor', 'Université de Ziguinchor', 'UASZ',   'Ziguinchor', true,  '{ENTRE-PAVILLON ABC}'),
  (2, 'kolda',      'Université de Kolda',      'UASZ/K', 'Kolda',      true,  '{}'),
  (3, 'bambey',     'Université de Bambey',     'UABD',   'Bambey',     false, '{}'),
  (4, 'thies',      'Université de Thiès',      'UIDT',   'Thiès',      false, '{}');

-- -----------------------------------------------------------------------------
-- 2. Lignes
--    stops = [{ name, fare, points: [{ name, fare }] }], dans l'ordre de l'ALLER
--    (vers l'université). Au retour, on lit la liste à l'envers.
--      fare d'un arrêt : 0 = « à renseigner », l'arrêt n'est pas réservable ;
--      fare d'un point : vide = le tarif de son arrêt.
--    La ligne n'est qu'un modèle : chaque voyage en garde sa copie (trip_stops,
--    boarding_points), à laquelle les passagers sont rattachés.
-- -----------------------------------------------------------------------------
create type public.trip_direction as enum (
  'to_campus',     -- aller : vers l'université. On MONTE à l'arrêt choisi.
  'from_campus'    -- retour : depuis l'université. On DESCEND à l'arrêt choisi.
);

create table public.routes (
  id                 uuid primary key default gen_random_uuid(),
  university_id      text not null references public.universities,
  position           smallint not null default 1,
  -- Villes du nom de la ligne, sans l'université : {Dakar,Mbour}
  cities             text[] not null check (cardinality(cities) between 1 and 6),
  -- Heure d'embarquement proposée en créant un voyage
  boarding_time_to   time not null default '15:30',
  boarding_time_from time not null default '17:30',
  stops              jsonb not null check (jsonb_typeof(stops) = 'array'),
  version            int not null default 0,   -- évite que deux admins s'écrasent
  updated_at         timestamptz not null default now(),
  updated_by         uuid,
  constraint routes_cities_uq unique (university_id, cities)
);

-- La ligne actuelle, Dakar – Mbour – Ziguinchor : arrêts, tarifs et points connus.
insert into public.routes (university_id, position, cities, stops)
select 'ziguinchor', 1, '{Dakar,Mbour}', jsonb_agg(jsonb_build_object(
    'name', s.name,
    'fare', s.fare,
    'points', (
      select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'fare', null) order by p.position), '[]')
      from public.route_template_points p
      where p.origin = 'Dakar' and lower(btrim(p.stop_name)) = lower(btrim(s.name)))
  ) order by s.position)
from public.route_template_stops s where s.origin = 'Dakar';

-- Point présent dans l'ancienne application, juste après « Bountou Pikine ».
update public.routes set stops = jsonb_insert(stops, '{0,points,1}', '{"name": "Poste Thiaroye", "fare": null}')
where stops -> 0 ->> 'name' = 'Dakar';

-- Les autres lignes. Leurs tarifs ne sont pas connus : 0, à renseigner dans
-- l'administration avant de publier un premier voyage.
insert into public.routes (university_id, position, cities, stops)
select l.university_id, l.position, l.cities, (
  select jsonb_agg(jsonb_build_object('name', c.name, 'fare', 0, 'points',
    -- À Dakar et à Mbour, les mêmes lieux d'embarquement que vers Ziguinchor.
    coalesce((
      select e -> 'points' from public.routes r, jsonb_array_elements(r.stops) e
      where r.university_id = 'ziguinchor' and r.position = 1 and e ->> 'name' = c.name), '[]')
  ) order by c.ord)
  from unnest(l.cities) with ordinality as c(name, ord))
from (values
  ('ziguinchor', 2, '{Saint-Louis,Louga}'::text[]),
  ('ziguinchor', 3, '{Louga}'),
  ('ziguinchor', 4, '{Touba}'),
  ('ziguinchor', 5, '{Thiès,Bambey}'),
  ('kolda',      1, '{Dakar,Mbour}'),
  ('kolda',      2, '{Saint-Louis,Louga}'),
  ('kolda',      3, '{Louga}'),
  ('kolda',      4, '{Touba}'),
  ('kolda',      5, '{Thiès,Bambey}')
) as l(university_id, position, cities);

create trigger universities_touch before update on public.universities
  for each row execute function private.touch_updated_at();
create trigger routes_touch before update on public.routes
  for each row execute function private.touch_updated_at();
create trigger audit_universities after insert or update or delete on public.universities
  for each row execute function audit.capture('id');
create trigger audit_routes after insert or update or delete on public.routes
  for each row execute function audit.capture('id');

-- Mêmes règles que pour les autres tables (migration 0007) : lecture par les
-- admins, aucune écriture directe.
alter table public.universities enable row level security;
alter table public.routes       enable row level security;
grant select on public.universities, public.routes to authenticated;
create policy admin_read_universities on public.universities
  for select to authenticated using ((select private.is_admin()));
create policy admin_read_routes on public.routes
  for select to authenticated using ((select private.is_admin()));

-- -----------------------------------------------------------------------------
-- 3. Voyages : une ligne et un sens, à la place de la ville de départ
-- -----------------------------------------------------------------------------
alter table public.trips
  add column route_id  uuid references public.routes,
  add column direction public.trip_direction;

update public.trips
set route_id = (select r.id from public.routes r where r.university_id = 'ziguinchor' and r.position = 1),
    direction = case origin when 'Dakar' then 'to_campus' else 'from_campus' end::public.trip_direction;

alter table public.trips
  alter column route_id set not null,
  alter column direction set not null;

-- Un même bus ne part pas deux fois à la même heure SUR LA MÊME LIGNE. Le « Bus 1 »
-- de Dakar – Ziguinchor et celui de Dakar – Kolda peuvent partir ensemble à 16 h.
drop index public.trips_bus_departure_uq;
create unique index trips_bus_departure_uq
  on public.trips (route_id, direction, lower(btrim(bus_label)), departure_at)
  where deleted_at is null;

-- « Même départ » = même ligne, même sens, même date et heure (quota et doublons).
drop index public.trips_departure_idx;
create index trips_departure_idx on public.trips (route_id, direction, departure_at)
  where deleted_at is null;

alter table public.trips drop column origin;
drop table public.route_template_points, public.route_template_stops, public.route_templates;
drop type public.trip_origin;

-- -----------------------------------------------------------------------------
-- 4. Points d'un arrêt, avec leur tarif
--    aller  : où l'on monte ;  retour : où l'on descend (dropoff_point_id).
--    Un point sans arrêt (stop_id vide) est le lieu de rendez-vous de l'université.
-- -----------------------------------------------------------------------------
alter table public.boarding_points
  add column fare int check (fare > 0);   -- vide = le tarif de l'arrêt

alter table public.passengers
  add column dropoff_point_id uuid,
  add constraint passengers_dropoff_fk foreign key (trip_id, dropoff_point_id)
    references public.boarding_points (trip_id, id);

-- -----------------------------------------------------------------------------
-- 5. Recopier une ligne dans un voyage : à sa création, puis à chaque
--    modification de la ligne. On retrouve les arrêts et les points par leur nom.
--    Ce qu'un passager a déjà choisi reste sur son billet, mais n'est plus proposé.
-- -----------------------------------------------------------------------------

-- Points d'un arrêt (ou lieux de rendez-vous, si p_stop_id est vide), dans l'ordre
-- du voyage. p_points = [{ name, fare }]
create function private.apply_points(p_trip_id uuid, p_stop_id uuid, p_points jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_names text[] := array(select lower(btrim(e ->> 'name')) from jsonb_array_elements(p_points) e);
begin
  delete from public.boarding_points b
  where b.trip_id = p_trip_id and b.stop_id is not distinct from p_stop_id
    and lower(btrim(b.name)) <> all(v_names)
    and not exists (select 1 from public.passengers p where b.id in (p.boarding_point_id, p.dropoff_point_id));
  update public.boarding_points b set is_active = false
  where b.trip_id = p_trip_id and b.stop_id is not distinct from p_stop_id
    and lower(btrim(b.name)) <> all(v_names);

  insert into public.boarding_points (trip_id, stop_id, position, name, fare)
  select p_trip_id, p_stop_id, ord, btrim(e ->> 'name'), (e ->> 'fare')::int
  from jsonb_array_elements(p_points) with ordinality as a(e, ord)
  on conflict (trip_id, coalesce(stop_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(name)))
  do update set position = excluded.position, name = excluded.name, fare = excluded.fare, is_active = true;
end;
$$;

-- Lieux de rendez-vous de l'université, pour un voyage de retour.
create function private.apply_campus_points(p_trip_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.apply_points(t.id, null, (
    select jsonb_agg(jsonb_build_object('name', c.name) order by c.ord)
    from unnest(case when u.campus_points = '{}' then array[u.name] else u.campus_points end)
      with ordinality as c(name, ord)))
  from public.trips t
  join public.routes r on r.id = t.route_id
  join public.universities u on u.id = r.university_id
  where t.id = p_trip_id and t.direction = 'from_campus';
$$;

create function private.apply_route(p_trip_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_outward boolean;   -- aller
  v_stops jsonb;
  v_stop record;
  v_id uuid;
  v_kept uuid[] := '{}';
begin
  select t.direction = 'to_campus', r.stops into v_outward, v_stops
  from public.trips t join public.routes r on r.id = t.route_id
  where t.id = p_trip_id;

  for v_stop in
    select e ->> 'name' as name, (e ->> 'fare')::int as fare,
           case when v_outward then ord else jsonb_array_length(v_stops) + 1 - ord end as position,
           case
             -- À l'aller, un arrêt sans point précis reçoit un point à son propre nom.
             when v_outward and e -> 'points' = '[]' then jsonb_build_array(jsonb_build_object('name', e ->> 'name'))
             when v_outward then e -> 'points'
             else (select coalesce(jsonb_agg(p order by o desc), '[]')
                   from jsonb_array_elements(e -> 'points') with ordinality as x(p, o))
           end as points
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

  -- Arrêts retirés de la ligne : effacés, ou fermés (tarif 0, en fin de liste)
  -- s'ils figurent sur un billet.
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

  perform private.apply_campus_points(p_trip_id);
end;
$$;

-- Voyages à venir d'une ligne (ou de toutes celles d'une université), verrouillés
-- toujours dans le même ordre.
create function private.lock_upcoming_trips(p_route_id uuid, p_university_id text default null)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select coalesce(array_agg(t.id), '{}') into v_ids
  from public.trips t join public.routes r on r.id = t.route_id
  where (r.id = p_route_id or r.university_id = p_university_id)
    and t.deleted_at is null and t.departure_at > now();
  perform private.lock_trips(v_ids);
  return v_ids;
end;
$$;

-- Les voyages déjà programmés prennent les points de leur ligne.
select private.apply_route(t.id) from public.trips t
where t.deleted_at is null and t.departure_at > now();
