-- =============================================================================
-- 0011 — Fonctions internes (schéma private) : erreurs, rôles, codes,
--        statuts dérivés, notifications, sièges et enregistrement des versements
-- ARCHITECTURE §5, §6, §8.2, §10.2
--
-- Règles communes : security definer, search_path vide, noms qualifiés.
-- Les erreurs métier sont des codes « BDT_… » (traduits par lib/domain/errors.ts).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Erreurs
-- -----------------------------------------------------------------------------
create or replace function private.fail(p_code text, p_details jsonb default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_details is null then
    raise exception using errcode = 'P0001', message = p_code;
  else
    raise exception using errcode = 'P0001', message = p_code, detail = p_details::text;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Rôles : admin actif (agent ou owner) ; renvoie l'identifiant de l'utilisateur
-- -----------------------------------------------------------------------------
create or replace function private.require_role(p_min public.admin_role default 'agent')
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
  if v_uid is null or v_role is null then
    perform private.fail('BDT_FORBIDDEN');
  end if;
  if p_min = 'owner' and v_role <> 'owner' then
    perform private.fail('BDT_OWNER_ONLY');
  end if;
  return v_uid;
end;
$$;

-- -----------------------------------------------------------------------------
-- Normalisations (mêmes règles que lib/domain)
-- -----------------------------------------------------------------------------
create or replace function private.normalize_code(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(upper(regexp_replace(coalesce(p, ''), '[[:space:]-]', '', 'g')), 'OIL', '011');
$$;

create or replace function private.normalize_name(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(regexp_replace(regexp_replace(coalesce(p, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'),
                              '[[:space:]]+', ' ', 'g'));
$$;

create or replace function private.hash_code(p text)
returns text
language sql
volatile
set search_path = ''
as $$
  select extensions.crypt(private.normalize_code(p), extensions.gen_salt('bf', 8));
$$;

create or replace function private.code_matches(p_code text, p_hash text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_hash is not null and extensions.crypt(private.normalize_code(p_code), p_hash) = p_hash;
$$;

-- Code « XXXX-XXXX » : 40 bits aléatoires, alphabet Crockford base 32.
create or replace function private.generate_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_bytes bytea := extensions.gen_random_bytes(5);
  v_n bigint := 0;
  v_s text := '';
  i int;
begin
  for i in 0..4 loop
    v_n := (v_n << 8) | get_byte(v_bytes, i);
  end loop;
  for i in 1..8 loop
    v_s := substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', (v_n & 31)::int + 1, 1) || v_s;
    v_n := v_n >> 5;
  end loop;
  return substr(v_s, 1, 4) || '-' || substr(v_s, 5, 4);
end;
$$;

-- -----------------------------------------------------------------------------
-- Statut dérivé — MÊME table de décision que lib/domain/status.ts
-- -----------------------------------------------------------------------------
create or replace function private.passenger_status(
  p_state public.passenger_state,
  p_paid int,
  p_price int,
  p_pay_until timestamptz,
  p_manual_hold boolean,
  p_deadline_override timestamptz,
  p_trip_balance_deadline timestamptz,
  p_has_refund boolean,
  p_has_pending boolean,
  p_now timestamptz
)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_state = 'cancelled' then case when p_has_refund then 'refunded' else 'cancelled' end
    when p_state = 'paid_no_seat' then 'paid_no_seat'
    when p_state = 'waitlisted' then 'waitlisted'
    when p_state = 'seated' and p_paid > 0 and p_paid < p_price
         and (p_manual_hold or p_now >= coalesce(p_deadline_override, p_trip_balance_deadline))
      then 'balance_suspended'
    when p_state = 'awaiting_payment' and p_paid = 0 and not p_has_pending
         and p_pay_until is not null and p_pay_until <= p_now
      then 'expired'
    when p_has_pending then 'payment_to_verify'
    when p_state = 'seated' then case when p_paid >= p_price then 'paid_confirmed' else 'deposit_confirmed' end
    when p_state = 'awaiting_payment' and p_pay_until is not null and p_pay_until > p_now then 'awaiting_payment'
    else 'unpaid'
  end;
$$;

create or replace function private.has_pending_declaration(p_passenger_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.declaration_passengers dp
    join public.payment_declarations d on d.id = dp.declaration_id
    where dp.passenger_id = p_passenger_id and d.status = 'pending'
  );
$$;

create or replace function private.status_of(p_passenger_id uuid, p_now timestamptz default now())
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select private.passenger_status(
    p.state, p.paid_amount, p.price, p.pay_until, p.balance_manual_hold,
    p.balance_deadline_override, t.balance_deadline,
    exists (select 1 from public.refunds r where r.passenger_id = p.id),
    private.has_pending_declaration(p.id),
    p_now)
  from public.passengers p
  join public.trips t on t.id = p.trip_id
  where p.id = p_passenger_id;
$$;

-- Actif = ni annulé ni expiré (quotas et doublons).
create or replace function private.is_active(p_passenger_id uuid, p_now timestamptz default now())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.status_of(p_passenger_id, p_now) not in ('cancelled', 'refunded', 'expired'), false);
$$;

-- -----------------------------------------------------------------------------
-- Voyages : verrous, places libres, libellés
-- -----------------------------------------------------------------------------

-- Verrouille un ensemble de voyages TOUJOURS dans l'ordre des id (pas d'interblocage).
create or replace function private.lock_trips(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.trips t where t.id = any(p_ids) order by t.id for update;
end;
$$;

-- Identifiants des voyages du même départ (même origine, même date et heure).
create or replace function private.departure_trip_ids(p_trip_ids uuid[])
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(t2.id order by t2.id), '{}')
  from public.trips t2
  where (t2.origin, t2.departure_at) in (
    select t.origin, t.departure_at from public.trips t where t.id = any(p_trip_ids)
  );
$$;

create or replace function private.free_seats(p_trip_id uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from public.trip_seats s
  where s.trip_id = p_trip_id and s.passenger_id is null and s.blocked_reason is null;
$$;

create or replace function private.first_free_seat(p_trip_id uuid)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select min(s.seat_no) from public.trip_seats s
  where s.trip_id = p_trip_id and s.passenger_id is null and s.blocked_reason is null;
$$;

-- « Bus 1 · 10/01/2027 à 18:00 » (heure de Dakar)
create or replace function private.trip_label(p_trip_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select t.bus_label || ' · ' || to_char(t.departure_at at time zone 'Africa/Dakar', 'DD/MM/YYYY "à" HH24:MI')
  from public.trips t where t.id = p_trip_id;
$$;

-- -----------------------------------------------------------------------------
-- Notifications (+ alerte WhatsApp mise en file si activée)
-- -----------------------------------------------------------------------------
create or replace function private.notify(
  p_kind text,
  p_title text,
  p_body text,
  p_trip_id uuid default null,
  p_passenger_id uuid default null,
  p_booking_id uuid default null,
  p_alert boolean default false
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_settings public.private_settings;
  v_line text;
begin
  insert into public.notifications (kind, title, body, trip_id, passenger_id, booking_id)
  values (p_kind, left(p_title, 120), left(p_body, 2000), p_trip_id, p_passenger_id, p_booking_id)
  returning id into v_id;

  if p_alert then
    select * into v_settings from public.private_settings where id = 1;
    if v_settings.whatsapp_alerts_enabled and v_settings.admin_whatsapp_phone is not null then
      -- Contraintes Meta : pas de retour à la ligne dans un paramètre, 1 000 caractères au plus.
      v_line := left(regexp_replace(p_body, '[[:space:]]+', ' ', 'g'), 1000);
      insert into public.outbound_messages
        (purpose, notification_id, to_phone, template, params, status, next_attempt_at)
      values
        ('admin_alert', v_id, v_settings.admin_whatsapp_phone, 'admin_alert',
         jsonb_build_array(left(p_title, 120), v_line), 'queued', now());
    end if;
  end if;
  return v_id;
end;
$$;

-- Alerte de remplissage quand les places libres franchissent un seuil (10, 5, 2, 0).
create or replace function private.fill_alert(p_trip_id uuid, p_before int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_after int := private.free_seats(p_trip_id);
  v_title text;
begin
  v_title := case
    when p_before > 0 and v_after <= 0 then 'Bus complet'
    when p_before > 2 and v_after <= 2 then 'Dernières places'
    when p_before > 5 and v_after <= 5 then 'Dernières disponibilités'
    when p_before > 10 and v_after <= 10 then 'Bus bientôt complet'
  end;
  if v_title is not null then
    perform private.notify('fill_alert', v_title,
      private.trip_label(p_trip_id) || ' · ' || v_after || ' place(s) restante(s)',
      p_trip_id, null, null, v_title = 'Bus complet');
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Attribution d'un siège au PREMIER versement vérifié (ARCHITECTURE §10.2, étape 4)
-- Le voyage doit être verrouillé par l'appelant.
-- Renvoie {seat_no, outcome, displaced_passenger_id?}
--   outcome : 'seated' (siège demandé ou aucun demandé), 'seat_changed', 'no_seat'
-- -----------------------------------------------------------------------------
create or replace function private.assign_first_seat(
  p_passenger_id uuid,
  p_claim_at timestamptz,
  p_force_no_seat boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.passengers;
  v_t public.trips;
  v_seat public.trip_seats;
  v_holder public.passengers;
  v_target smallint;
  v_to smallint;
  v_displaced uuid;
  v_outcome text;
begin
  select * into v_p from public.passengers where id = p_passenger_id;
  select * into v_t from public.trips where id = v_p.trip_id;

  if not p_force_no_seat and v_p.requested_seat is not null then
    select * into v_seat from public.trip_seats
    where trip_id = v_t.id and seat_no = v_p.requested_seat;
    if found and v_seat.blocked_reason is null then
      if v_seat.passenger_id is null then
        v_target := v_seat.seat_no;
      else
        select * into v_holder from public.passengers where id = v_seat.passenger_id;
        if v_holder.boarded_at is null
           and v_holder.requested_seat = v_seat.seat_no
           and v_holder.claim_at is not null
           and v_holder.claim_at > p_claim_at
           and v_t.departure_at > now() then
          v_to := private.first_free_seat(v_t.id);
          if v_to is not null then
            update public.trip_seats set passenger_id = null, assigned_at = null
              where trip_id = v_t.id and seat_no = v_seat.seat_no;
            update public.trip_seats set passenger_id = v_holder.id, assigned_at = now()
              where trip_id = v_t.id and seat_no = v_to;
            v_displaced := v_holder.id;
            v_target := v_seat.seat_no;
            perform private.notify('seat_review', 'Siège à revoir',
              private.trip_label(v_t.id) || ' · ' || v_holder.full_name || ' · Siège demandé '
                || v_seat.seat_no || ' · Place attribuée ' || v_to
                || '. Un paiement antérieur réclamait ce siège. Le passager peut choisir une autre place dans Mes billets.',
              v_t.id, v_holder.id, v_holder.booking_id, false);
          end if;
        end if;
      end if;
    end if;
  end if;

  if v_target is null and not p_force_no_seat then
    v_target := private.first_free_seat(v_t.id);
  end if;

  if v_target is null then
    update public.passengers set state = 'paid_no_seat' where id = v_p.id;
    perform private.notify('payment_no_seat', 'Paiement reçu sans place disponible',
      private.trip_label(v_t.id) || ' · ' || v_p.full_name || ' · ' || v_p.phone
        || '. Proposez un transfert ou traitez le remboursement.',
      v_t.id, v_p.id, v_p.booking_id, true);
    return jsonb_build_object('seat_no', null, 'outcome', 'no_seat');
  end if;

  update public.trip_seats set passenger_id = v_p.id, assigned_at = now()
    where trip_id = v_t.id and seat_no = v_target;
  update public.passengers set state = 'seated' where id = v_p.id;

  v_outcome := case
    when v_p.requested_seat is not null and v_p.requested_seat <> v_target then 'seat_changed'
    else 'seated' end;
  if v_outcome = 'seat_changed' then
    perform private.notify('seat_review', 'Siège à revoir',
      private.trip_label(v_t.id) || ' · ' || v_p.full_name || ' · Siège demandé ' || v_p.requested_seat
        || ' · Place attribuée ' || v_target || '. Le passager peut choisir une autre place dans Mes billets.',
      v_t.id, v_p.id, v_p.booking_id, false);
  end if;

  return jsonb_build_object('seat_no', v_target, 'outcome', v_outcome, 'displaced_passenger_id', v_displaced);
end;
$$;

-- Même personne (téléphone + nom) active sur le même départ, hors « sans place ».
create or replace function private.has_active_duplicate(
  p_trip_id uuid,
  p_phone text,
  p_name text,
  p_exclude uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.passengers q
    where q.trip_id = any(private.departure_trip_ids(array[p_trip_id]))
      and q.id is distinct from p_exclude
      and q.state not in ('cancelled', 'paid_no_seat')
      and q.phone = p_phone
      and private.normalize_name(q.full_name) = private.normalize_name(p_name)
      and private.is_active(q.id)
  );
$$;

-- -----------------------------------------------------------------------------
-- private.record_payment — SEUL chemin d'enregistrement d'un versement vérifié
-- (admin, fournisseur de paiement en Phase 8, import de l'ancien site).
-- p_allocations : [{"passenger_id": "...", "amount": 1500}, ...]
-- Renvoie {ok, payment_id, results[], warnings[]} ou {ok:false, error} pour une
-- référence déjà utilisée (la notification « Tentative de double paiement » est conservée).
-- -----------------------------------------------------------------------------
create or replace function private.record_payment(
  p_source public.payment_source,
  p_booking_id uuid,
  p_method public.payment_method,
  p_reference text,
  p_paid_at timestamptz,
  p_allocations jsonb,
  p_verified_by uuid,
  p_intent_id uuid default null,
  p_declaration_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_ref text := btrim(coalesce(p_reference, ''));
  v_pids uuid[];
  v_trip_ids uuid[];
  v_before jsonb := '{}';
  v_alloc record;
  v_p public.passengers;
  v_t public.trips;
  v_status text;
  v_due int;
  v_kind public.allocation_kind;
  v_expected int[];
  v_total int := 0;
  v_payment_id uuid;
  v_first uuid[] := '{}';
  v_expired_ids uuid[] := '{}';
  v_seat jsonb;
  v_results jsonb := '[]';
  v_warnings jsonb := '[]';
  v_title text;
  v_body text;
  v_booking public.bookings;
  v_trip_id uuid;
  v_kinds public.allocation_kind[] := '{}';
begin
  if length(v_ref) not between 1 and 90 then
    perform private.fail('BDT_INVALID_INPUT', '{"field":"reference"}');
  end if;
  if p_paid_at is null or p_paid_at > v_now + interval '5 minutes' then
    perform private.fail('BDT_PAID_AT_IN_FUTURE');
  end if;
  if jsonb_typeof(p_allocations) is distinct from 'array' or jsonb_array_length(p_allocations) = 0 then
    perform private.fail('BDT_INVALID_INPUT', '{"field":"allocations"}');
  end if;

  select array_agg((e ->> 'passenger_id')::uuid) into v_pids from jsonb_array_elements(p_allocations) e;
  if cardinality(v_pids) <> (select count(distinct x) from unnest(v_pids) x) then
    perform private.fail('BDT_INVALID_INPUT', '{"field":"allocations"}');
  end if;

  select * into v_booking from public.bookings where id = p_booking_id;
  if not found
     or (select count(*) from public.passengers p where p.id = any(v_pids) and p.booking_id = p_booking_id)
        <> cardinality(v_pids) then
    perform private.fail('BDT_NOT_FOUND');
  end if;

  -- Verrou : tous les voyages des départs concernés (doublons inter-bus).
  select private.departure_trip_ids(array_agg(distinct p.trip_id)) into v_trip_ids
  from public.passengers p where p.id = any(v_pids);
  perform private.lock_trips(v_trip_ids);

  select coalesce(jsonb_object_agg(x::text, private.free_seats(x)), '{}') into v_before
  from (select distinct p.trip_id x from public.passengers p where p.id = any(v_pids)) s;

  -- Contrôles de chaque répartition (montant exact : acompte ou reste dû).
  for v_alloc in
    select (e ->> 'passenger_id')::uuid as pid, (e ->> 'amount')::int as amount, ord
    from jsonb_array_elements(p_allocations) with ordinality as a(e, ord) order by ord
  loop
    select * into v_p from public.passengers where id = v_alloc.pid;
    select * into v_t from public.trips where id = v_p.trip_id;
    if v_p.state = 'cancelled' then perform private.fail('BDT_PASSENGER_CANCELLED'); end if;
    if v_p.state = 'waitlisted' then perform private.fail('BDT_PASSENGER_WAITLISTED'); end if;
    if v_p.state = 'paid_no_seat' then perform private.fail('BDT_NO_SEAT'); end if;
    v_status := private.status_of(v_p.id, v_now);
    if v_status = 'balance_suspended' then perform private.fail('BDT_BALANCE_SUSPENDED'); end if;
    v_due := greatest(0, v_p.price - v_p.paid_amount);
    if v_due = 0 then perform private.fail('BDT_ALREADY_PAID'); end if;
    v_expected := case
      when v_p.paid_amount = 0 and v_due > v_t.deposit_amount then array[v_t.deposit_amount, v_due]
      else array[v_due] end;
    if v_alloc.amount is null or not (v_alloc.amount = any(v_expected)) then
      perform private.fail('BDT_INVALID_AMOUNT',
        jsonb_build_object('expected', to_jsonb(v_expected), 'passenger_id', v_p.id));
    end if;
    v_kinds := v_kinds || case
      when v_alloc.amount = v_due then (case when v_p.paid_amount = 0 then 'full' else 'balance' end)::public.allocation_kind
      else 'deposit'::public.allocation_kind end;
    v_total := v_total + v_alloc.amount;
    if v_p.paid_amount = 0 and v_p.state = 'awaiting_payment' then
      v_first := v_first || v_p.id;
      if v_status = 'expired' then v_expired_ids := v_expired_ids || v_p.id; end if;
    end if;
  end loop;

  -- Insertion du versement : la référence est unique tous moyens confondus.
  begin
    insert into public.payments
      (booking_id, method, reference, amount, paid_at, source, verified_by, intent_id, declaration_id)
    values
      (p_booking_id, p_method, v_ref, v_total, p_paid_at, p_source, p_verified_by, p_intent_id, p_declaration_id)
    returning id into v_payment_id;
  exception when unique_violation then
    perform private.notify('duplicate_reference', 'Tentative de double paiement',
      private.trip_label(v_t.id) || ' · ' || v_booking.booker_name || ' · référence ' || v_ref,
      v_t.id, null, p_booking_id, true);
    return jsonb_build_object('ok', false, 'error', 'BDT_DUPLICATE_REFERENCE');
  end;

  for v_alloc in
    select (e ->> 'passenger_id')::uuid as pid, (e ->> 'amount')::int as amount, ord
    from jsonb_array_elements(p_allocations) with ordinality as a(e, ord) order by ord
  loop
    insert into public.payment_allocations (payment_id, passenger_id, amount, kind)
    values (v_payment_id, v_alloc.pid, v_alloc.amount, v_kinds[v_alloc.ord::int]);
    update public.passengers
      set paid_amount = paid_amount + v_alloc.amount,
          claim_at = coalesce(claim_at, p_paid_at),
          balance_manual_hold = case when paid_amount + v_alloc.amount >= price then false else balance_manual_hold end
      where id = v_alloc.pid;
  end loop;

  -- Attribution des sièges aux premiers versements.
  for v_alloc in
    select (e ->> 'passenger_id')::uuid as pid, ord
    from jsonb_array_elements(p_allocations) with ordinality as a(e, ord) order by ord
  loop
    select * into v_p from public.passengers where id = v_alloc.pid;
    if v_p.id = any(v_first) then
      -- Doublon actif sur le même départ (ex. réservation expirée payée en retard
      -- alors que la personne s'est réinscrite) : pas de second siège.
      v_seat := private.assign_first_seat(
        v_p.id, p_paid_at,
        private.has_active_duplicate(v_p.trip_id, v_p.phone, v_p.full_name, v_p.id));
      if v_p.id = any(v_expired_ids) then
        perform private.notify('payment_after_expiry', 'Paiement vérifié après expiration',
          private.trip_label(v_p.trip_id) || ' · ' || v_p.full_name, v_p.trip_id, v_p.id, v_p.booking_id, false);
      end if;
    else
      v_seat := jsonb_build_object('seat_no',
        (select s.seat_no from public.trip_seats s where s.passenger_id = v_p.id), 'outcome', 'balance');
    end if;
    select * into v_p from public.passengers where id = v_alloc.pid;
    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'passenger_id', v_p.id, 'full_name', v_p.full_name, 'kind', v_kinds[v_alloc.ord::int],
      'paid_amount', v_p.paid_amount, 'price', v_p.price, 'requested_seat', v_p.requested_seat
    ) || v_seat);
    if v_seat ->> 'outcome' = 'seat_changed' then
      v_warnings := v_warnings || to_jsonb(v_p.full_name || ' · Place ' || (v_seat ->> 'seat_no')
        || ' au lieu de ' || v_p.requested_seat || '. Prévenez le passager.');
    elsif v_seat ->> 'outcome' = 'no_seat' then
      v_warnings := v_warnings || to_jsonb(v_p.full_name
        || ' · Paiement enregistré sans attribution de place. Vérifiez les doublons, proposez un transfert ou traitez le remboursement.');
    end if;
  end loop;

  -- Déclaration liée (ou déclaration en attente portant la même référence).
  update public.payment_declarations d
    set status = 'accepted', handled_by = p_verified_by, handled_at = v_now
    where d.status = 'pending'
      and d.booking_id = p_booking_id
      and (d.id = p_declaration_id or upper(btrim(d.reference)) = upper(v_ref));

  if p_intent_id is not null then
    update public.payment_intents set status = 'succeeded', completed_at = v_now where id = p_intent_id;
  end if;

  -- Notification (mêmes libellés que l'ancienne version).
  v_title := case
    when exists (select 1 from jsonb_array_elements(v_results) r where r ->> 'outcome' = 'no_seat')
      then 'Paiement reçu sans place disponible'
    when jsonb_array_length(v_results) > 1 then 'Réservation collective confirmée'
    when v_kinds[1] = 'balance' then 'Complément confirmé'
    when v_kinds[1] = 'deposit' then 'Nouvel acompte confirmé'
    else 'Paiement intégral confirmé' end;
  select string_agg(r ->> 'full_name' || ' · ' || (r ->> 'paid_amount') || '/' || (r ->> 'price') || ' F CFA'
           || coalesce(' · siège ' || (r ->> 'seat_no'), ' · sans place'), ' · ')
    into v_body from jsonb_array_elements(v_results) r;
  perform private.notify('payment_verified', v_title,
    private.trip_label(v_t.id) || ' · Contact ' || v_booking.booker_phone || ' · ' || v_body
      || ' · réf. ' || v_ref,
    v_t.id, null, p_booking_id, true);

  for v_trip_id in select (jsonb_object_keys(v_before))::uuid loop
    perform private.fill_alert(v_trip_id, (v_before ->> v_trip_id::text)::int);
  end loop;

  return jsonb_build_object('ok', true, 'payment_id', v_payment_id, 'total', v_total,
    'results', v_results, 'warnings', v_warnings);
end;
$$;

-- -----------------------------------------------------------------------------
-- Limitation de débit : compteur par fenêtre fixe. Vrai = autorisé.
-- -----------------------------------------------------------------------------
create or replace function private.hit_rate_limit(p_bucket text, p_max int, p_window_seconds int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits int;
begin
  insert into private.rate_limits as r (bucket, window_start, hits)
  values (left(p_bucket, 200), v_start, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  return v_hits <= p_max;
end;
$$;

-- Aucun droit d'exécution public sur le schéma private (sauf is_admin / is_owner).
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.is_owner() to authenticated;
