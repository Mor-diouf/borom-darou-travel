-- =============================================================================
-- 0018 — Lecture publique et fonctions de l'étudiant, par université
-- Remplace les versions des migrations 0009 à 0011. Mêmes règles qu'avant :
-- aucun nom de passager en public, tarifs relus en base, places verrouillées.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Aides
-- -----------------------------------------------------------------------------

-- Villes traversées, dans l'ordre du voyage : {Dakar,Mbour,Kolda} à l'aller,
-- {Kolda,Mbour,Dakar} au retour.
create function private.trip_cities(p_cities text[], p_campus text, p_direction public.trip_direction)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_direction
    when 'to_campus' then p_cities || p_campus
    else p_campus || array(select c from unnest(p_cities) with ordinality as x(c, o) order by o desc) end;
$$;

-- Le voyage accepte-t-il des réservations ? Son université doit être ouverte.
create or replace function private.trip_is_open(p_trip public.trips, p_now timestamptz default now())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_trip.is_published and p_trip.deleted_at is null
     and p_trip.registration_closes_at > p_now and p_trip.departure_at > p_now
     and exists (select 1 from public.routes r join public.universities u on u.id = r.university_id
                 where r.id = p_trip.route_id and u.is_open);
$$;

create or replace function private.departure_trip_ids(p_trip_ids uuid[])
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(t2.id), '{}')
  from public.trips t2
  where t2.id = any(p_trip_ids)
     or t2.deleted_at is null and (t2.route_id, t2.direction, t2.departure_at) in (
          select t.route_id, t.direction, t.departure_at from public.trips t where t.id = any(p_trip_ids));
$$;

-- « Bus 1 · UASZ · 2 janvier » (heure de Dakar), pour les notifications.
create or replace function private.trip_label(p_trip public.trips)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p_trip.bus_label || ' · '
    || (select u.short_name from public.routes r join public.universities u on u.id = r.university_id
        where r.id = p_trip.route_id) || ' · '
    || case extract(day from d) when 1 then '1er' else extract(day from d)::text end || ' '
    || (array['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août',
              'septembre', 'octobre', 'novembre', 'décembre'])[extract(month from d)::int]
  from (select p_trip.departure_at at time zone 'Africa/Dakar' as d) x;
$$;

-- « 17 000 F »
create function private.money_label(p_amount bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(to_char(p_amount, 'FM999,999,999'), ',', ' ') || ' F';
$$;

-- Heure limite d'une réservation. Paiement automatique : 30 minutes, la durée
-- d'une page de paiement Wave. Manuel : le délai des réglages, le temps que
-- l'organisateur vérifie. Jamais après le départ.
create function private.hold_until(p_now timestamptz, p_departure timestamptz)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select least(p_departure, p_now + case when s.wave_auto then interval '30 minutes'
                                         else make_interval(hours => s.booking_expiry_hours) end)
  from public.public_settings s where s.id = 1;
$$;

-- Tarif d'un passager, d'après son arrêt et ses points. Refuse un choix impossible.
--   aller  : le point de montée appartient à l'arrêt ; on descend à l'université ;
--   retour : on monte au rendez-vous de l'université ; le point de descente
--            appartient à l'arrêt, et est obligatoire s'il en existe.
create function private.fare_for(p_trip public.trips, p_stop_id uuid, p_boarding uuid, p_dropoff uuid)
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_stop public.trip_stops;
  v_point public.boarding_points;   -- le point de l'arrêt : montée ou descente
begin
  select * into v_stop from public.trip_stops s where s.id = p_stop_id and s.trip_id = p_trip.id;
  if v_stop.id is null or v_stop.fare <= 0 then perform private.fail('BDT_STOP_UNAVAILABLE'); end if;

  select * into v_point from public.boarding_points b
  where b.id = case p_trip.direction when 'to_campus' then p_boarding else p_dropoff end
    and b.stop_id = v_stop.id and b.is_active;

  if p_trip.direction = 'to_campus' then
    if v_point.id is null or p_dropoff is not null then perform private.fail('BDT_INVALID_BOARDING_POINT'); end if;
  else
    if not exists (select 1 from public.boarding_points b
                   where b.id = p_boarding and b.trip_id = p_trip.id and b.stop_id is null and b.is_active)
       or (v_point.id is null and (p_dropoff is not null or exists (
             select 1 from public.boarding_points b where b.stop_id = v_stop.id and b.is_active))) then
      perform private.fail('BDT_INVALID_BOARDING_POINT');
    end if;
  end if;
  return coalesce(v_point.fare, v_stop.fare);
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Lecture publique
-- -----------------------------------------------------------------------------
create or replace function private.public_trip_summary(p_trip public.trips)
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
    'university', jsonb_build_object('id', u.id, 'name', u.name, 'short_name', u.short_name),
    'route_id', r.id,
    'direction', p_trip.direction,
    'cities', private.trip_cities(r.cities, u.city, p_trip.direction),
    'departure_at', p_trip.departure_at,
    'boarding_time', to_char(p_trip.boarding_time, 'HH24:MI'),
    'registration_closes_at', p_trip.registration_closes_at,
    'capacity', p_trip.capacity,
    'free_seats', private.free_seats(p_trip.id),
    'min_fare', (select min(coalesce(b.fare, s.fare))
                 from public.trip_stops s
                 left join public.boarding_points b on b.stop_id = s.id and b.is_active
                 where s.trip_id = p_trip.id and s.fare > 0)
  )
  from public.routes r join public.universities u on u.id = r.university_id
  where r.id = p_trip.route_id;
$$;

-- Le lien Wave n'est donné qu'avec une réservation : personne ne paie sans place.
create or replace function public.get_public_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(s) - 'id' - 'updated_at' - 'updated_by' - 'wave_link'
  from public.public_settings s
  where s.id = 1;
$$;

-- Universités et leurs lignes, avec le nombre de départs ouverts.
create function public.get_public_universities()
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
      from public.routes r where r.university_id = u.id),
    'open_trips', (
      select count(*) from public.trips t join public.routes r on r.id = t.route_id
      where r.university_id = u.id and private.trip_is_open(t))
  ) order by u.position), '[]')
  from public.universities u;
$$;

-- Un départ, avec ses arrêts réservables et leurs points. Même contrat qu'avant :
-- null s'il est introuvable, non publié ou à la corbeille.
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
  if v_trip.id is null or v_trip.deleted_at is not null or not v_trip.is_published then
    return null;
  end if;

  return private.public_trip_summary(v_trip) || jsonb_build_object(
    'is_open', private.trip_is_open(v_trip),
    'stops', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', s.id, 'position', s.position, 'name', s.name, 'fare', s.fare)
               order by s.position), '[]')
      from public.trip_stops s where s.trip_id = v_trip.id and s.fare > 0),
    'boarding_points', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', b.id, 'stop_id', b.stop_id, 'name', b.name, 'fare', b.fare, 'position', b.position)
               order by b.stop_id nulls first, b.position), '[]')
      from public.boarding_points b where b.trip_id = v_trip.id and b.is_active)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Réserver
-- -----------------------------------------------------------------------------
create or replace function private.do_reserve(p_payload jsonb, p_session text, p_app boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_people jsonb := p_payload -> 'passengers';
  v_count int;
  v_phone text := p_payload ->> 'booker_phone';
  v_name text := private.clean_name(p_payload ->> 'booker_name');
  v_request uuid := (p_payload ->> 'request_id')::uuid;
  v_settings public.public_settings;
  v_new boolean := false;
  v_trip public.trips;
  v_departure uuid[];
  v_now timestamptz;
  v_booking public.bookings;
  v_code text;
  v_person jsonb;
  v_fare int;
  v_free int;
  v_total int;
  v_deposit int;
begin
  perform private.begin_action('Nouvelle réservation', 'passenger');

  -- 1. La demande elle-même
  -- « website » est un champ invisible du formulaire : seul un robot le remplit.
  if v_request is null or coalesce(p_payload ->> 'website', '') <> ''
     or jsonb_typeof(v_people) is distinct from 'array' then
    perform private.fail('BDT_INVALID_INPUT');
  end if;
  v_count := jsonb_array_length(v_people);
  if v_count not between 1 and 5 then perform private.fail('BDT_TOO_MANY_PASSENGERS'); end if;

  if (p_payload ->> 'accept') is distinct from 'true'
     or coalesce(btrim(p_payload ->> 'policy_version'), '') = ''
     or length(coalesce(btrim(p_payload ->> 'terms_text'), '')) not between 1 and 20000 then
    perform private.fail('BDT_TERMS_REQUIRED');
  end if;
  if v_count > 1 and (p_payload ->> 'collective_consent') is distinct from 'true' then
    perform private.fail('BDT_COLLECTIVE_CONSENT');
  end if;

  for v_person in select e from jsonb_array_elements(v_people) e loop
    if coalesce(v_person ->> 'phone', '') !~ '^[0-9]{9}$' then perform private.fail('BDT_INVALID_PHONE'); end if;
    if length(private.clean_name(v_person ->> 'full_name')) not between 2 and 90 then
      perform private.fail('BDT_INVALID_NAME');
    end if;
  end loop;
  -- Le réservataire est le premier passager.
  if (v_people -> 0 ->> 'phone') is distinct from v_phone
     or private.normalize_name(v_people -> 0 ->> 'full_name') <> private.normalize_name(v_name) then
    perform private.fail('BDT_FIRST_PASSENGER_MISMATCH');
  end if;
  -- Pas deux fois la même personne dans le groupe.
  if (select count(distinct (e ->> 'phone') || '|' || private.normalize_name(e ->> 'full_name'))
      from jsonb_array_elements(v_people) e) < v_count then
    perform private.fail('BDT_DUPLICATE_PASSENGER');
  end if;

  -- 2. Le voyage : on verrouille tous les bus de ce départ, puis on relit
  v_departure := private.departure_trip_ids(array[(p_payload ->> 'trip_id')::uuid]);
  perform private.lock_trips(v_departure);
  v_now := clock_timestamp();
  select * into v_trip from public.trips where id = (p_payload ->> 'trip_id')::uuid;
  if v_trip.id is null then perform private.fail('BDT_NOT_FOUND'); end if;
  select * into v_settings from public.public_settings where id = 1;

  -- 3. Demande déjà reçue (la réponse s'était perdue) : on rend la même
  --    réservation avec un code neuf, sans bloquer d'autres places.
  select * into v_booking from public.bookings where request_id = v_request;
  if v_booking.id is not null then
    if v_booking.booker_phone <> v_phone or v_booking.trip_id <> v_trip.id then
      perform private.fail('BDT_INVALID_INPUT');
    end if;
    v_code := private.rotate_code(v_booking.id);

  else
    if v_trip.deleted_at is not null then perform private.fail('BDT_TRIP_DELETED'); end if;
    if not private.trip_is_open(v_trip, v_now) then perform private.fail('BDT_TRIP_CLOSED'); end if;

    -- 4. Doublons et quota avant les places : quelqu'un déjà inscrit doit
    --    l'apprendre, plutôt que lire « complet ».
    perform private.check_departure(v_departure, v_phone, v_people, '{}', v_now);

    -- 5. Assez de places pour TOUT le groupe, sinon rien n'est créé
    v_free := private.free_seats(v_trip.id, v_now);
    if v_free < v_count then
      perform private.fail('BDT_BUS_FULL', jsonb_build_object('free_seats', v_free));
    end if;

    -- 6. Création. Le tarif est relu en base, jamais pris du navigateur.
    v_new := true;
    v_code := private.generate_code();
    insert into public.bookings (trip_id, booker_name, booker_phone, code_hash, policy_version,
      terms_text, consent_mode, payer_phone, request_id)
    values (v_trip.id, v_name, v_phone, private.hash_code(v_code), left(btrim(p_payload ->> 'policy_version'), 30),
      btrim(p_payload ->> 'terms_text'), case when v_count > 1 then 'collective' else 'self' end::public.consent_mode,
      v_phone, v_request)
    returning * into v_booking;

    for v_person in select e from jsonb_array_elements(v_people) with ordinality as a(e, ord) order by ord loop
      v_fare := private.fare_for(v_trip, (v_person ->> 'stop_id')::uuid,
        (v_person ->> 'boarding_point_id')::uuid, (v_person ->> 'dropoff_point_id')::uuid);
      -- Tarif affiché ≠ tarif actuel : l'étudiant doit revoir le montant.
      if (v_person ->> 'fare')::int is distinct from v_fare then
        perform private.fail('BDT_FARE_CHANGED', jsonb_build_object(
          'stop', (select s.name from public.trip_stops s where s.id = (v_person ->> 'stop_id')::uuid),
          'old_fare', (v_person ->> 'fare')::int, 'new_fare', v_fare));
      end if;

      insert into public.passengers (booking_id, trip_id, full_name, phone, stop_id, boarding_point_id,
        dropoff_point_id, price, deposit_amount, expires_at, created_at)
      values (v_booking.id, v_trip.id, private.clean_name(v_person ->> 'full_name'), v_person ->> 'phone',
        (v_person ->> 'stop_id')::uuid, (v_person ->> 'boarding_point_id')::uuid,
        (v_person ->> 'dropoff_point_id')::uuid, v_fare, v_settings.deposit_amount,
        private.hold_until(v_now, v_trip.departure_at),
        clock_timestamp());   -- garde l'ordre de saisie
    end loop;
  end if;

  select coalesce(sum(p.price), 0), coalesce(sum(private.amount_due(p.price, p.deposit_amount, true)), 0)
  into v_total, v_deposit
  from public.passengers p
  where p.booking_id = v_booking.id and p.state = 'pending';

  -- « Nouvelle réservation · 2 passagers · 17 000 F · Bus 1… » : ni nom, ni téléphone.
  -- Seulement en mode manuel, où il faut valider ; sinon, le message part au paiement.
  if v_new and not v_settings.wave_auto then
    perform private.queue_message(v_booking.id, 'new_booking',
      'Nouvelle réservation · ' || v_count || case when v_count > 1 then ' passagers · ' else ' passager · ' end
      || private.money_label(v_total) || ' · ' || private.trip_label(v_trip));
  end if;

  return jsonb_build_object(
    'ok', true,
    'booking_id', v_booking.id,
    'code', v_code,   -- renvoyé ici seulement : la base n'en garde que l'empreinte
    'session', private.open_session(array[v_booking.id], p_session, p_app),
    'expires_at', (select min(p.expires_at) from public.passengers p where p.booking_id = v_booking.id),
    'total', v_total,
    'deposit_total', v_deposit,
    'payment_url', case when not v_settings.wave_auto then v_settings.wave_link end);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. « Mes billets »
-- -----------------------------------------------------------------------------
create or replace function public.passenger_get_bookings(p_session text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_settings public.public_settings;
begin
  v_ids := private.session_bookings(p_session);
  select * into v_settings from public.public_settings where id = 1;
  return jsonb_build_object('ok', true, 'bookings', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id,
      'booker_name', b.booker_name,
      'booker_phone', b.booker_phone,
      'created_at', b.created_at,
      'payer_phone', b.payer_phone,
      'payment_reference', b.payment_reference,
      'pay_deposit', b.pay_deposit,
      -- Argent reçu par Wave, mais réservation pas encore validée : ne plus payer.
      'payment_in_review', exists (
        select 1 from public.wave_payments w
        where w.booking_id = b.id and w.problem is not null and w.handled_at is null),
      'passengers', (
        select jsonb_agg(jsonb_build_object(
          'id', p.id,
          'full_name', p.full_name,
          'phone', p.phone,
          'status', x.status,
          'expires_at', p.expires_at,
          'price', p.price,
          'deposit', private.amount_due(p.price, p.deposit_amount, true),
          'paid_amount', p.paid_amount,
          'remaining', private.remaining_to_pay(p.price, p.paid_amount),
          'refuse_reason', p.refuse_reason,
          'cancel_reason', p.cancel_reason,
          'boarded_at', p.boarded_at,
          'stop', s.name,
          'boarding_point', bp.name,
          'dropoff_point', dp.name,
          'trip', private.public_trip_summary(t) || jsonb_build_object(
            'deleted', t.deleted_at is not null,
            -- Le lien n'est utile qu'en attente : ensuite, il ne faut plus payer.
            'payment_url', case when x.status = 'pending' and t.deleted_at is null and not v_settings.wave_auto
                                then v_settings.wave_link end)
        ) order by p.created_at, p.id)
        from public.passengers p
        join public.trips t on t.id = p.trip_id
        join public.trip_stops s on s.id = p.stop_id
        join public.boarding_points bp on bp.id = p.boarding_point_id
        left join public.boarding_points dp on dp.id = p.dropoff_point_id
        cross join lateral (select private.passenger_status(p.state, p.expires_at, p.boarded_at, now()) as status) x
        where p.booking_id = b.id)
    ) order by b.created_at desc), '[]')
    from public.bookings b where b.id = any(v_ids)));
exception when raise_exception then
  return private.refusal(sqlerrm);
end;
$$;

-- Au moment de payer : tout le tarif, ou l'acompte. Vaut pour toute la réservation et
-- peut changer tant qu'elle est en attente. Ne valide rien.
create function public.passenger_choose_payment(p_session text, p_booking_id uuid, p_deposit boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (p_booking_id = any(private.session_bookings(p_session))) then
    return private.refusal('BDT_NOT_FOUND');
  end if;
  if not private.allow_attempt('choice', p_booking_id::text, 40, 600) then
    return private.refusal('BDT_RATE_LIMITED');
  end if;
  perform private.begin_action('Choix : acompte ou tarif entier', 'passenger');
  update public.bookings b set pay_deposit = coalesce(p_deposit, false)
  where b.id = p_booking_id
    and exists (select 1 from public.passengers p where p.booking_id = b.id and p.state = 'pending');
  if not found then return private.refusal('BDT_NOT_EDITABLE'); end if;
  return jsonb_build_object('ok', true);
exception when raise_exception then
  return private.refusal(sqlerrm);
end;
$$;

-- Indices FACULTATIFS pour retrouver le paiement en mode manuel. Ne valide rien.
create function public.passenger_update_payment_info(
  p_session text, p_booking_id uuid, p_payer_phone text, p_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (p_booking_id = any(private.session_bookings(p_session))) then
    return private.refusal('BDT_NOT_FOUND');
  end if;
  if not private.allow_attempt('booking', p_booking_id::text, 20, 600) then
    return private.refusal('BDT_RATE_LIMITED');
  end if;
  if nullif(btrim(p_payer_phone), '') !~ '^[0-9]{9}$' then return private.refusal('BDT_INVALID_PHONE'); end if;
  if length(btrim(p_reference)) > 90 then return private.refusal('BDT_INVALID_INPUT'); end if;

  perform private.begin_action('Informations de paiement', 'passenger');
  update public.bookings b
  set payer_phone = nullif(btrim(p_payer_phone), ''),
      payment_reference = nullif(btrim(p_reference), '')
  where b.id = p_booking_id
    and exists (select 1 from public.passengers p where p.booking_id = b.id and p.state = 'pending');
  if not found then return private.refusal('BDT_NOT_EDITABLE'); end if;
  return jsonb_build_object('ok', true);
exception when raise_exception then
  return private.refusal(sqlerrm);
end;
$$;

-- Même fonction que dans la migration 0013 ; le message ne parle plus de validation.
create or replace function public.system_notify_expired()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count int := 0;
begin
  perform private.begin_action('Expiration signalée', 'system');
  for v_id in
    update public.bookings b set expiry_notified_at = now()
    where b.expiry_notified_at is null
      and exists (select 1 from public.passengers p
                  where p.booking_id = b.id and p.state = 'pending' and p.expires_at <= now())
    returning b.id
  loop
    perform private.queue_message(v_id, 'booking_expired',
      'Votre réservation a expiré. Si vous avez payé, contactez l''organisateur.');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

grant execute on function
  public.get_public_universities(),
  public.passenger_choose_payment(text, uuid, boolean),
  public.passenger_update_payment_info(text, uuid, text, text)
  to anon, authenticated;
grant execute on function public.get_public_universities() to service_role;
