-- =============================================================================
-- 0011 — Fonctions de l'étudiant : réserver, se connecter, « Mes billets »
--
-- Appelables par tout le monde (clé publique du site) : chacune fait donc
-- ELLE-MÊME toutes les vérifications.
--
-- Elles ne lèvent pas d'erreur vers l'extérieur : elles renvoient
--   { ok: true, … }   ou   { ok: false, code: 'BDT_…', details }.
-- Pourquoi ? Une erreur annulerait tout ce que l'appel a écrit, y compris le
-- compteur d'essais : un robot pourrait alors essayer des codes sans limite.
-- D'où leur forme commune : compter l'essai, puis faire le travail dans un
-- sous-bloc ; en cas de refus, seul ce sous-bloc est annulé.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Réserver — le travail, une fois l'essai compté
-- -----------------------------------------------------------------------------
create function private.do_reserve(p_payload jsonb, p_session text, p_app boolean)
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
  v_trip public.trips;
  v_departure uuid[];
  v_now timestamptz;
  v_booking public.bookings;
  v_code text;
  v_person jsonb;
  v_stop public.trip_stops;
  v_free int;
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

    -- 6. Création. Tarif et acompte sont relus en base, jamais pris du navigateur.
    select * into v_settings from public.public_settings where id = 1;
    v_code := private.generate_code();
    insert into public.bookings (trip_id, booker_name, booker_phone, code_hash, policy_version,
      terms_text, consent_mode, payer_phone, request_id)
    values (v_trip.id, v_name, v_phone, private.hash_code(v_code), left(btrim(p_payload ->> 'policy_version'), 30),
      btrim(p_payload ->> 'terms_text'), case when v_count > 1 then 'collective' else 'self' end::public.consent_mode,
      v_phone, v_request)
    returning * into v_booking;

    for v_person in select e from jsonb_array_elements(v_people) with ordinality as a(e, ord) order by ord loop
      select * into v_stop from public.trip_stops
      where trip_id = v_trip.id and id = (v_person ->> 'stop_id')::uuid;
      if v_stop.id is null or v_stop.fare <= 0 then perform private.fail('BDT_STOP_UNAVAILABLE'); end if;
      -- Tarif affiché ≠ tarif actuel : l'étudiant doit revoir le montant.
      if (v_person ->> 'fare')::int is distinct from v_stop.fare then
        perform private.fail('BDT_FARE_CHANGED', jsonb_build_object(
          'stop', v_stop.name, 'old_fare', (v_person ->> 'fare')::int, 'new_fare', v_stop.fare));
      end if;
      if not private.point_valid_for_stop(v_trip, v_stop.id, (v_person ->> 'boarding_point_id')::uuid) then
        perform private.fail('BDT_INVALID_BOARDING_POINT');
      end if;

      insert into public.passengers (booking_id, trip_id, full_name, phone, stop_id, boarding_point_id,
        price, deposit_amount, expires_at, created_at)
      values (v_booking.id, v_trip.id, private.clean_name(v_person ->> 'full_name'), v_person ->> 'phone',
        v_stop.id, (v_person ->> 'boarding_point_id')::uuid, v_stop.fare, v_settings.deposit_amount,
        least(v_now + make_interval(hours => v_settings.booking_expiry_hours), v_trip.departure_at),
        clock_timestamp());   -- garde l'ordre de saisie
    end loop;

    -- « Nouvelle réservation · 2 passagers · 3 000 F · Bus 1 · 2 janvier » : ni nom, ni téléphone.
    perform private.queue_message(v_booking.id, 'new_booking',
      'Nouvelle réservation · ' || v_count || case when v_count > 1 then ' passagers · ' else ' passager · ' end
      || replace(to_char(v_count * v_settings.deposit_amount, 'FM999,999,999'), ',', ' ') || ' F · '
      || private.trip_label(v_trip));
  end if;

  select sum(p.deposit_amount) into v_deposit from public.passengers p
  where p.booking_id = v_booking.id and p.state = 'pending';
  return jsonb_build_object(
    'ok', true,
    'booking_id', v_booking.id,
    'code', v_code,   -- renvoyé ici seulement : la base n'en garde que l'empreinte
    'session', private.open_session(array[v_booking.id], p_session, p_app),
    'expires_at', (select min(p.expires_at) from public.passengers p where p.booking_id = v_booking.id),
    'deposit_total', coalesce(v_deposit, 0),
    'payment_url', v_trip.payment_url);
end;
$$;

-- -----------------------------------------------------------------------------
-- passenger_reserve(payload, session, app)
-- payload = { request_id, trip_id, booker_name, booker_phone, accept,
--   policy_version, terms_text, collective_consent, website,
--   passengers: [{ full_name, phone, stop_id, boarding_point_id, fare }] }
-- session = jeton actuel si l'étudiant est déjà connecté ; app = application Android
-- -----------------------------------------------------------------------------
create function public.passenger_reserve(p_payload jsonb, p_session text default null, p_app boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_detail text;
begin
  -- Limite par IP large : tout le campus peut sortir par la même adresse.
  if not private.allow_attempt('reserve:ip', private.client_ip(), 30, 600)
     or not private.allow_attempt('reserve:phone', p_payload ->> 'booker_phone', 10, 3600) then
    return private.refusal('BDT_RATE_LIMITED');
  end if;
  begin
    return private.do_reserve(p_payload, p_session, p_app);
  exception
    when raise_exception then
      get stacked diagnostics v_detail = pg_exception_detail;
      return private.refusal(sqlerrm, v_detail);
    when data_exception or integrity_constraint_violation then   -- valeur mal formée
      return private.refusal('BDT_INVALID_INPUT');
  end;
end;
$$;

-- -----------------------------------------------------------------------------
-- passenger_login(phone, code, session, app) → { ok, session }
-- Ouvre les réservations de ce numéro dont c'est le code. La réponse est la même
-- que le numéro soit inconnu ou le code faux.
-- -----------------------------------------------------------------------------
create function public.passenger_login(
  p_phone text, p_code text, p_session text default null, p_app boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  if not private.allow_attempt('login:ip', private.client_ip(), 60, 900)
     or not private.allow_attempt('login:phone', p_phone, 6, 900) then
    return private.refusal('BDT_RATE_LIMITED');
  end if;

  select array_agg(b.id) into v_ids
  from (select id, code_hash from public.bookings where booker_phone = p_phone
        order by created_at desc limit 20) b
  where private.code_matches(p_code, b.code_hash);

  if v_ids is null then
    -- Numéro inconnu : même durée de calcul, pour ne pas révéler qui a réservé.
    if not exists (select 1 from public.bookings where booker_phone = p_phone) then
      perform private.hash_code(p_code);
    end if;
    return private.refusal('BDT_LOGIN_FAILED');
  end if;
  return jsonb_build_object('ok', true, 'session', private.open_session(v_ids, p_session, p_app));
end;
$$;

create function public.passenger_logout(p_session text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  delete from private.passenger_sessions where token_hash = private.sha256_hex(p_session);
  select jsonb_build_object('ok', true);
$$;

-- -----------------------------------------------------------------------------
-- passenger_get_bookings(session) : « Mes billets ». Lecture seule.
-- -----------------------------------------------------------------------------
create function public.passenger_get_bookings(p_session text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  v_ids := private.session_bookings(p_session);
  return jsonb_build_object('ok', true, 'bookings', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id,
      'booker_name', b.booker_name,
      'booker_phone', b.booker_phone,
      'created_at', b.created_at,
      'payment_method', b.payment_method,
      'payer_phone', b.payer_phone,
      'payment_reference', b.payment_reference,
      'passengers', (
        select jsonb_agg(jsonb_build_object(
          'id', p.id,
          'full_name', p.full_name,
          'phone', p.phone,
          'status', x.status,
          'expires_at', p.expires_at,
          'price', p.price,
          'deposit_amount', p.deposit_amount,
          'paid_amount', p.paid_amount,
          'remaining', private.remaining_to_pay(p.price, p.deposit_amount, p.paid_amount),
          'seat_no', p.seat_no,
          'refuse_reason', p.refuse_reason,
          'cancel_reason', p.cancel_reason,
          'boarded_at', p.boarded_at,
          'stop', s.name,
          'boarding_point', bp.name,
          'trip', private.public_trip_summary(t) || jsonb_build_object(
            'deleted', t.deleted_at is not null,
            -- Le lien n'est utile qu'en attente : ensuite, il ne faut plus payer.
            'payment_url', case when x.status = 'pending' and t.deleted_at is null then t.payment_url end)
        ) order by p.created_at, p.id)
        from public.passengers p
        join public.trips t on t.id = p.trip_id
        join public.trip_stops s on s.id = p.stop_id
        join public.boarding_points bp on bp.id = p.boarding_point_id
        cross join lateral (select private.passenger_status(p.state, p.expires_at, p.boarded_at, now()) as status) x
        where p.booking_id = b.id)
    ) order by b.created_at desc), '[]')
    from public.bookings b where b.id = any(v_ids)));
exception when raise_exception then
  return private.refusal(sqlerrm);
end;
$$;

-- -----------------------------------------------------------------------------
-- passenger_update_payment_info : indices FACULTATIFS pour l'organisateur
-- (moyen utilisé, numéro qui a payé, référence). Ne valide rien.
-- -----------------------------------------------------------------------------
create function public.passenger_update_payment_info(
  p_session text, p_booking_id uuid, p_method public.payment_method, p_payer_phone text, p_reference text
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
  set payment_method = p_method,
      payer_phone = nullif(btrim(p_payer_phone), ''),
      payment_reference = nullif(btrim(p_reference), '')
  where b.id = p_booking_id
    and exists (select 1 from public.passengers p where p.booking_id = b.id and p.state = 'pending');
  if not found then return private.refusal('BDT_NOT_EDITABLE'); end if;
  return jsonb_build_object('ok', true);
exception when raise_exception then
  return private.refusal(sqlerrm);
end;
$$;

-- -----------------------------------------------------------------------------
-- passenger_cancel : « Annuler ma demande », tant que rien n'est validé.
-- Libère les places tout de suite.
-- -----------------------------------------------------------------------------
create function public.passenger_cancel(p_session text, p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz;
begin
  if not (p_booking_id = any(private.session_bookings(p_session))) then
    return private.refusal('BDT_NOT_FOUND');
  end if;
  if not private.allow_attempt('booking', p_booking_id::text, 20, 600) then
    return private.refusal('BDT_RATE_LIMITED');
  end if;
  perform private.begin_action('Demande annulée par l''étudiant', 'passenger');
  perform private.lock_booking(p_booking_id);
  v_now := clock_timestamp();

  if exists (select 1 from public.passengers p where p.booking_id = p_booking_id and p.state = 'confirmed') then
    return private.refusal('BDT_ALREADY_CONFIRMED');
  end if;
  -- Expirée : on n'annule pas, l'organisateur peut encore la valider si elle est payée.
  update public.passengers set state = 'cancelled', cancelled_at = v_now
  where booking_id = p_booking_id and state = 'pending' and expires_at > v_now;
  if not found then return private.refusal('BDT_NOT_EDITABLE'); end if;
  return jsonb_build_object('ok', true);
exception when raise_exception then
  return private.refusal(sqlerrm);
end;
$$;

-- -----------------------------------------------------------------------------
-- passenger_register_device : ce téléphone sera prévenu pour les réservations de
-- la session. Il reste lié à la réservation même après la fin de la session.
-- -----------------------------------------------------------------------------
create function public.passenger_register_device(
  p_session text, p_device_token text, p_platform public.device_platform
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if length(coalesce(p_device_token, '')) not between 10 and 4096 then
    return private.refusal('BDT_INVALID_INPUT');
  end if;
  foreach v_id in array private.session_bookings(p_session) loop
    insert into private.device_tokens (token, platform, booking_id)
    values (p_device_token, p_platform, v_id)
    on conflict (booking_id, token) where booking_id is not null do nothing;
    -- 5 appareils au plus par réservation : les plus récents.
    delete from private.device_tokens d where d.booking_id = v_id and d.id not in (
      select k.id from private.device_tokens k where k.booking_id = v_id order by k.id desc limit 5);
  end loop;
  return jsonb_build_object('ok', true);
exception when raise_exception then
  return private.refusal(sqlerrm);
end;
$$;

-- -----------------------------------------------------------------------------
-- Droits : ouvertes à tous. Tout le reste est fermé par défaut (migration 0007).
-- -----------------------------------------------------------------------------
grant execute on function
  public.passenger_reserve(jsonb, text, boolean),
  public.passenger_login(text, text, text, boolean),
  public.passenger_logout(text),
  public.passenger_get_bookings(text),
  public.passenger_update_payment_info(text, uuid, public.payment_method, text, text),
  public.passenger_cancel(text, uuid),
  public.passenger_register_device(text, text, public.device_platform)
  to anon, authenticated;
