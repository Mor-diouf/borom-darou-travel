-- =============================================================================
-- 0009 — Lecture publique : réglages, départs, fiche d'un départ
-- Appelables sans compte. Ne renvoient jamais un nom ou un téléphone de
-- passager, ni le lien de paiement d'un voyage.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Places disponibles = capacité − (validés + en attente non expirés).
-- C'est ICI, et seulement ici, que se fait ce calcul. Une réservation expirée
-- libère sa place à la seconde près : il suffit que l'heure soit passée.
-- -----------------------------------------------------------------------------
create function private.free_seats(p_trip_id uuid, p_now timestamptz default now())
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0, t.capacity - (
    select count(*) from public.passengers p
    where p.trip_id = t.id
      and (p.state = 'confirmed' or (p.state = 'pending' and p.expires_at > p_now))
  ))::int
  from public.trips t
  where t.id = p_trip_id;
$$;

-- Le voyage accepte-t-il des réservations ? (un bus complet reste « ouvert » :
-- une place peut se libérer)
create function private.trip_is_open(p_trip public.trips, p_now timestamptz default now())
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_trip.is_published and p_trip.deleted_at is null
     and p_trip.registration_closes_at > p_now and p_trip.departure_at > p_now;
$$;

-- Ce que le public voit d'un voyage. Les colonnes sont citées une par une :
-- payment_url n'y est pas, et une future colonne n'y entrera pas par erreur.
create function private.public_trip_summary(p_trip public.trips)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_trip.id,
    'bus_label', p_trip.bus_label,
    'bus_number', p_trip.bus_number,
    'origin', p_trip.origin,
    'departure_at', p_trip.departure_at,
    'boarding_time', to_char(p_trip.boarding_time, 'HH24:MI'),
    'registration_closes_at', p_trip.registration_closes_at,
    'capacity', p_trip.capacity,
    'free_seats', private.free_seats(p_trip.id),
    'min_fare', (select min(s.fare) from public.trip_stops s
                 where s.trip_id = p_trip.id and s.fare > 0)
  );
$$;

-- -----------------------------------------------------------------------------
-- get_public_settings() : marque, contacts, textes, règles
-- -----------------------------------------------------------------------------
create function public.get_public_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(s) - 'id' - 'updated_at' - 'updated_by'
  from public.public_settings s
  where s.id = 1;
$$;

-- -----------------------------------------------------------------------------
-- get_public_trips() : départs ouverts, par numéro de bus (Bus 2 avant Bus 10)
-- puis par date
-- -----------------------------------------------------------------------------
create function public.get_public_trips()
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

-- -----------------------------------------------------------------------------
-- get_public_trip(ref) : un départ, avec ses arrêts et ses points.
-- ref = identifiant du voyage, ou identifiant de l'ancienne version (vieux liens).
-- Renvoie null s'il est introuvable, non publié ou à la corbeille ; un voyage
-- aux inscriptions closes est renvoyé avec is_open = false.
-- -----------------------------------------------------------------------------
create function public.get_public_trip(p_trip_ref text)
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
  if v_trip.id is null or v_trip.deleted_at is not null or not v_trip.is_published then
    return null;
  end if;

  return private.public_trip_summary(v_trip) || jsonb_build_object(
    'is_open', private.trip_is_open(v_trip),
    'stops', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', s.id, 'position', s.position, 'name', s.name, 'fare', s.fare)
               order by s.position), '[]')
      from public.trip_stops s where s.trip_id = v_trip.id),
    'boarding_points', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', b.id, 'stop_id', b.stop_id, 'name', b.name, 'position', b.position)
               order by b.stop_id nulls first, b.position), '[]')
      from public.boarding_points b where b.trip_id = v_trip.id and b.is_active)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Droits : ces trois fonctions, et rien d'autre, sont ouvertes au public.
-- -----------------------------------------------------------------------------
grant execute on function
  public.get_public_settings(), public.get_public_trips(), public.get_public_trip(text)
  to anon, authenticated, service_role;
