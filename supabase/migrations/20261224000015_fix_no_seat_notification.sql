-- =============================================================================
-- 0015 — Correctif : un paiement reçu sans place créait DEUX notifications
-- « Paiement reçu sans place disponible » (et donc deux alertes WhatsApp) :
-- l'une dans assign_first_seat, l'autre dans le récapitulatif de record_payment.
-- Désormais seule la notification de record_payment subsiste ; elle reprend le
-- conseil « Proposez un transfert ou traitez le remboursement ».
-- Détecté par tests/db/concurrency.test.ts (cas 27).
-- =============================================================================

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
    -- La notification (et l'alerte WhatsApp) est faite UNE fois par record_payment.
    update public.passengers set state = 'paid_no_seat' where id = v_p.id;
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
      || ' · réf. ' || v_ref
      || case when v_title = 'Paiement reçu sans place disponible'
              then '. Proposez un transfert ou traitez le remboursement.' else '' end,
    v_t.id, null, p_booking_id, true);

  for v_trip_id in select (jsonb_object_keys(v_before))::uuid loop
    perform private.fill_alert(v_trip_id, (v_before ->> v_trip_id::text)::int);
  end loop;

  return jsonb_build_object('ok', true, 'payment_id', v_payment_id, 'total', v_total,
    'results', v_results, 'warnings', v_warnings);
end;
$$;

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.is_owner() to authenticated;
