-- =============================================================================
-- 0020 — Paiement automatique par Wave
--
-- Deux Edge Functions (supabase/functions/) parlent à Wave et appellent ces
-- fonctions avec la clé secrète. Le site n'y a pas accès.
--
--   1. l'étudiant appuie sur « Payer avec Wave »  → system_wave_prepare
--   2. Wave donne l'adresse de la page à payer    → system_wave_opened
--   3. Wave confirme (webhook), ou l'étudiant revient et on interroge Wave
--                                                 → system_wave_paid
--
-- L'argent reçu est TOUJOURS enregistré, même si la réservation ne peut plus être
-- validée : le paiement apparaît alors dans « À valider », à régler à la main.
-- =============================================================================

-- La demande de paiement d'une réservation en attente, pour le montant exact de ce
-- que l'étudiant a choisi : l'acompte ou le tarif entier.
-- Renvoie { ok, amount, url } si une page encore valable existe déjà, sinon
-- { ok, amount, payment_id }. « close » : anciennes pages à fermer chez Wave.
create function public.system_wave_prepare(p_session text, p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz;
  v_ids uuid[];
  v_deposit boolean;
  v_amount int;
  v_until timestamptz;
  v_deleted boolean;
  v_url text;
  v_close jsonb;
  v_payment uuid;
begin
  if not (p_booking_id = any(private.session_bookings(p_session))) then
    return private.refusal('BDT_NOT_FOUND');
  end if;
  if not private.allow_attempt('wave', p_booking_id::text, 10, 600) then
    return private.refusal('BDT_RATE_LIMITED');
  end if;
  if not (select s.wave_auto from public.public_settings s where s.id = 1) then
    return private.refusal('BDT_WAVE_OFF');
  end if;
  perform private.begin_action('Page de paiement Wave demandée', 'passenger');
  perform private.lock_booking(p_booking_id);
  v_now := clock_timestamp();

  if exists (select 1 from public.wave_payments w
             where w.booking_id = p_booking_id and w.problem is not null and w.handled_at is null) then
    return private.refusal('BDT_PAYMENT_IN_REVIEW');   -- déjà payé : ne pas payer deux fois
  end if;
  select b.pay_deposit into v_deposit from public.bookings b where b.id = p_booking_id;
  select array_agg(p.id order by p.created_at, p.id),
         sum(private.amount_due(p.price, p.deposit_amount, v_deposit)),
         min(p.expires_at), bool_or(t.deleted_at is not null)
  into v_ids, v_amount, v_until, v_deleted
  from public.passengers p join public.trips t on t.id = p.trip_id
  where p.booking_id = p_booking_id and p.state = 'pending';
  if v_ids is null then
    return private.refusal(case when exists (
      select 1 from public.passengers p where p.booking_id = p_booking_id and p.state = 'confirmed')
      then 'BDT_ALREADY_CONFIRMED' else 'BDT_NOT_EDITABLE' end);
  end if;
  if v_deleted then return private.refusal('BDT_TRIP_DELETED'); end if;
  if v_until <= v_now then return private.refusal('BDT_BOOKING_EXPIRED'); end if;

  -- Même montant, mêmes passagers, encore 2 minutes devant soi : même page.
  select w.launch_url into v_url from public.wave_payments w
  where w.booking_id = p_booking_id and w.status = 'open' and w.amount = v_amount
    and w.passenger_ids = v_ids and w.expires_at > v_now + interval '2 minutes'
  order by w.created_at desc limit 1;
  if v_url is not null then
    return jsonb_build_object('ok', true, 'amount', v_amount, 'url', v_url, 'close', '[]'::jsonb);
  end if;

  with closed as (
    update public.wave_payments set status = 'closed'
    where booking_id = p_booking_id and status in ('creating', 'open')
    returning session_id
  )
  select coalesce(jsonb_agg(session_id) filter (where session_id is not null), '[]') into v_close from closed;
  insert into public.wave_payments (booking_id, passenger_ids, deposit, amount)
  values (p_booking_id, v_ids, v_deposit, v_amount) returning id into v_payment;
  return jsonb_build_object('ok', true, 'amount', v_amount, 'payment_id', v_payment, 'close', v_close);
exception when raise_exception then
  return private.refusal(sqlerrm);
end;
$$;

-- La page de paiement est prête. Les places sont gardées tant qu'on peut y payer,
-- sans dépasser une heure depuis la réservation ni l'heure du départ : rouvrir la
-- page sans payer ne bloque pas un bus.
create function public.system_wave_opened(
  p_payment_id uuid, p_session_id text, p_launch_url text, p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking uuid;
begin
  perform private.begin_action('Page de paiement Wave ouverte', 'system');
  select w.booking_id into v_booking from public.wave_payments w where w.id = p_payment_id;
  perform private.lock_booking(v_booking);
  update public.wave_payments
  set status = 'open', session_id = p_session_id, launch_url = p_launch_url, expires_at = p_expires_at
  where id = p_payment_id and status = 'creating';
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;

  update public.passengers p
  set expires_at = greatest(p.expires_at,
        least(p_expires_at + interval '1 minute', b.created_at + interval '1 hour', t.departure_at))
  from public.bookings b, public.trips t
  where p.booking_id = v_booking and b.id = p.booking_id and t.id = p.trip_id
    and p.state = 'pending' and p.expires_at > clock_timestamp();
end;
$$;

-- Wave a refusé d'ouvrir la page, ou elle a expiré sans paiement.
create function public.system_wave_closed(p_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_action('Page de paiement Wave fermée', 'system');
  update public.wave_payments set status = 'closed'
  where id = p_payment_id and status in ('creating', 'open');
end;
$$;

-- Pages à vérifier auprès de Wave quand l'étudiant revient sur le site : celles de
-- sa réservation, ouvertes depuis moins de 24 h et pas encore connues comme payées.
create function public.system_wave_sessions(p_session text, p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (p_booking_id = any(private.session_bookings(p_session))) then
    return private.refusal('BDT_NOT_FOUND');
  end if;
  if not private.allow_attempt('wave-check', p_booking_id::text, 60, 600) then
    return private.refusal('BDT_RATE_LIMITED');
  end if;
  return jsonb_build_object('ok', true,
    -- Déjà signalé par Wave (son message est arrivé avant l'étudiant)
    'paid', exists (select 1 from public.wave_payments w where w.booking_id = p_booking_id and w.status = 'paid'),
    'sessions', (
    select coalesce(jsonb_agg(jsonb_build_object('payment_id', w.id, 'session_id', w.session_id)
                    order by w.created_at desc), '[]')
    from public.wave_payments w
    where w.booking_id = p_booking_id and w.status <> 'paid' and w.session_id is not null
      and w.created_at > now() - interval '24 hours'));
exception when raise_exception then
  return private.refusal(sqlerrm);
end;
$$;

-- Wave a reçu l'argent. Peut être appelée plusieurs fois pour le même paiement :
-- seule la première compte. Renvoie { known, already, problem }.
create function public.system_wave_paid(
  p_payment_id uuid, p_session_id text, p_amount int, p_transaction_id text, p_paid_at timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_pay public.wave_payments;
  v_states public.passenger_state[];
  v_due int;
  v_problem text;
begin
  perform private.begin_action('Paiement Wave reçu', 'system');
  select * into v_pay from public.wave_payments where id = p_payment_id;
  if v_pay.id is null then return jsonb_build_object('known', false); end if;
  v_booking := private.lock_booking(v_pay.booking_id);
  select * into v_pay from public.wave_payments where id = p_payment_id;   -- relu après le verrou
  if v_pay.status = 'paid' then
    return jsonb_build_object('known', true, 'already', true, 'problem', v_pay.problem);
  end if;

  begin
    select array_agg(distinct p.state), sum(private.amount_due(p.price, p.deposit_amount, v_pay.deposit))
    into v_states, v_due
    from public.passengers p where p.id = any(v_pay.passenger_ids);
    if v_states = '{confirmed}' then perform private.fail('BDT_ALREADY_CONFIRMED'); end if;   -- payé deux fois
    if v_states <> '{pending}' then perform private.fail('BDT_NOT_VALIDABLE'); end if;        -- annulée, refusée
    if v_due <> p_amount or v_pay.amount <> p_amount then perform private.fail('BDT_AMOUNT_MISMATCH'); end if;
    perform private.confirm_passengers(v_booking, v_pay.passenger_ids, v_pay.deposit, null, clock_timestamp());
  exception when raise_exception then
    v_problem := sqlerrm;   -- rien n'est validé, mais le paiement est gardé ci-dessous
  end;

  update public.wave_payments
  set status = 'paid', paid_at = p_paid_at, amount = p_amount, transaction_id = p_transaction_id,
      session_id = coalesce(session_id, p_session_id), problem = v_problem
  where id = p_payment_id;

  perform private.queue_message(v_booking.id, 'new_booking',
    case when v_problem is null then 'Paiement Wave reçu · ' else 'Paiement Wave à traiter · ' end
    || private.money_label(p_amount) || ' · ' || private.trip_label(t))
  from public.trips t where t.id = v_booking.trip_id;
  return jsonb_build_object('known', true, 'already', false, 'problem', v_problem);
end;
$$;

-- -----------------------------------------------------------------------------
-- Côté organisateur : paiements reçus dont la réservation n'a pas pu être validée
-- -----------------------------------------------------------------------------
create view public.admin_wave_alerts with (security_invoker = true) as
select
  w.id, w.booking_id, w.amount, w.problem, w.paid_at, w.transaction_id,
  b.booker_name, b.booker_phone, b.trip_id, t.bus_label, t.departure_at,
  (select p.id from public.passengers p where p.id = any(w.passenger_ids) order by p.created_at limit 1) as passenger_id
from public.wave_payments w
join public.bookings b on b.id = w.booking_id
join public.trips t on t.id = b.trip_id
where w.problem is not null and w.handled_at is null;

-- « C'est réglé » : remboursé dans Wave, ou étudiant placé dans un autre bus.
create function public.admin_handle_wave_payment(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_role('agent');
begin
  perform private.begin_action('Paiement Wave réglé à la main');
  update public.wave_payments set handled_at = now(), handled_by = v_uid
  where id = p_id and problem is not null and handled_at is null;
  if not found then perform private.fail('BDT_NOT_FOUND'); end if;
end;
$$;

grant select on public.admin_wave_alerts to authenticated;
grant execute on function public.admin_handle_wave_payment(uuid) to authenticated;
grant execute on function
  public.system_wave_prepare(text, uuid),
  public.system_wave_opened(uuid, text, text, timestamptz),
  public.system_wave_closed(uuid),
  public.system_wave_sessions(text, uuid),
  public.system_wave_paid(uuid, text, int, text, timestamptz)
  to service_role;
