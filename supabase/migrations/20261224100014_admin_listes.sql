-- =============================================================================
-- 0014 — Pages de l'administration (docs/ARCHITECTURE.md, V1.8 « Organisateur »)
--
--   1. créer une caravane d'un seul coup, avec les arrêts et tarifs du formulaire ;
--   2. recherche d'un passager sans tenir compte des accents ;
--   3. admin_trips   : les voyages, avec leurs places et leurs montants ;
--   4. admin_journal : le journal, une ligne par action.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Créer une caravane
--    Le formulaire montre les arrêts, les tarifs et les points avant de créer :
--    ce qui est affiché est exactement ce qui est enregistré. Tout ou rien.
-- -----------------------------------------------------------------------------

-- stops = [{ name, fare }] dans l'ordre de la route ; points = [{ stop, name }],
-- où « stop » est le nom de l'arrêt depuis Dakar, et reste vide depuis Ziguinchor.
create function private.set_trip_route(
  p_trip_id uuid, p_origin public.trip_origin, p_stops jsonb, p_points jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trip_stops (trip_id, position, name, fare)
  select p_trip_id, ord, btrim(e ->> 'name'), (e ->> 'fare')::int
  from jsonb_array_elements(p_stops) with ordinality as a(e, ord);

  insert into public.boarding_points (trip_id, stop_id, name, position)
  select p_trip_id, s.id, btrim(e ->> 'name'), row_number() over (partition by s.id order by ord)
  from jsonb_array_elements(coalesce(p_points, '[]')) with ordinality as a(e, ord)
  left join public.trip_stops s
    on s.trip_id = p_trip_id and lower(s.name) = lower(btrim(e ->> 'stop'));

  if p_origin = 'Dakar' then
    -- Un arrêt sans point précis reçoit un point à son propre nom.
    insert into public.boarding_points (trip_id, stop_id, name, position)
    select p_trip_id, s.id, s.name, 1
    from public.trip_stops s
    where s.trip_id = p_trip_id
      and not exists (select 1 from public.boarding_points b where b.stop_id = s.id);
  end if;

  -- Il faut au moins un arrêt et un point, et chaque point au bon endroit.
  if not exists (select 1 from public.trip_stops s where s.trip_id = p_trip_id)
     or not exists (select 1 from public.boarding_points b where b.trip_id = p_trip_id)
     or exists (select 1 from public.boarding_points b
                where b.trip_id = p_trip_id and (p_origin = 'Dakar') <> (b.stop_id is not null)) then
    perform private.fail('BDT_INVALID_INPUT');
  end if;
exception when unique_violation then   -- deux arrêts, ou deux points, du même nom
  perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- Remplace la version de la migration 0012. Seule nouveauté : « stops » et
-- « points » dans payload. Sans eux, l'itinéraire est recopié du modèle.
create or replace function public.admin_create_trip(p_payload jsonb)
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

  if p_payload ? 'stops' then
    perform private.set_trip_route(v_trip.id, v_trip.origin, p_payload -> 'stops', p_payload -> 'points');
  else
    perform private.build_trip_route(v_trip.id, v_trip.origin);
  end if;
  return jsonb_build_object('id', v_trip.id, 'version', v_trip.version);
exception
  when unique_violation then
    perform private.fail('BDT_BUS_ALREADY_SCHEDULED');
  when data_exception or integrity_constraint_violation then
    perform private.fail('BDT_INVALID_INPUT');
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Rechercher un passager : « ndeye » trouve « Ndèye »
-- -----------------------------------------------------------------------------
create function private.sans_accents(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(lower(p), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy');
$$;

-- Même vue que dans la migration 0012, avec une colonne de plus à la fin :
-- « search » réunit le nom, le réservataire, les numéros et la référence.
create or replace view public.admin_passengers with (security_invoker = true) as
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
  ) as reference_reused,
  private.sans_accents(concat_ws(' ', p.full_name, b.booker_name, p.phone, b.booker_phone,
    b.payer_phone, b.payment_reference)) as search
from public.passengers p
join public.bookings b on b.id = p.booking_id
join public.trips t on t.id = p.trip_id
join public.trip_stops s on s.id = p.stop_id
join public.boarding_points bp on bp.id = p.boarding_point_id;

-- -----------------------------------------------------------------------------
-- 3. Les voyages, avec leurs chiffres. Même règle que private.free_seats : une
--    place est prise par un passager validé, ou en attente et pas encore expiré.
-- -----------------------------------------------------------------------------
create view public.admin_trips with (security_invoker = true) as
select
  t.id, t.bus_label, t.bus_number, t.origin, t.departure_at, t.boarding_time,
  t.registration_closes_at, t.capacity, t.payment_url, t.is_published, t.deleted_at,
  t.version, t.created_at,
  n.pending, n.confirmed, n.boarded, n.expired,
  greatest(t.capacity - n.pending - n.confirmed, 0) as free_seats,
  n.received,     -- acomptes reçus, moins les remboursements
  n.to_collect    -- reste à encaisser le jour du départ
from public.trips t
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

-- -----------------------------------------------------------------------------
-- 4. Le journal, une ligne par ACTION. Une seule action modifie souvent plusieurs
--    lignes (créer un voyage écrit aussi ses arrêts) : elles ont le même txid.
--    Comme pour audit.log, seul l'owner y trouve quelque chose (RLS).
-- -----------------------------------------------------------------------------

-- Ce qui a changé : { "champ": [avant, après] }. Vide pour un ajout ou une suppression.
create function private.changed_fields(p_old jsonb, p_new jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(k, jsonb_build_array(p_old -> k, p_new -> k)), '{}')
  from jsonb_object_keys(p_new) as k
  where p_old is not null and p_old -> k is distinct from p_new -> k
    and k not in ('updated_at', 'updated_by', 'version');
$$;

create view public.admin_journal with (security_invoker = true) as
select
  l.txid, l.at, l.action, l.actor_kind,
  a.display_name as actor,
  jsonb_agg(jsonb_build_object(
    'table', l.table_name,
    'op', l.op,
    -- De qui, ou de quoi, il s'agit
    'name', coalesce(r.ligne ->> 'full_name', r.ligne ->> 'booker_name', r.ligne ->> 'display_name',
                     r.ligne ->> 'name'),
    'bus', coalesce(r.ligne ->> 'bus_label',
                    (select t.bus_label from public.trips t where t.id = (r.ligne ->> 'trip_id')::uuid)),
    'fields', private.changed_fields(l.old_row, l.new_row)
  ) order by l.id) as changes
from audit.log l
cross join lateral (select coalesce(l.new_row, l.old_row) as ligne) r
left join public.admins a on a.user_id = l.actor_id
group by l.txid, l.at, l.action, l.actor_kind, a.display_name;

-- -----------------------------------------------------------------------------
-- Droits : comptes connectés ; les règles de lecture (RLS) font le reste
-- -----------------------------------------------------------------------------
grant select on public.admin_trips, public.admin_journal to authenticated;
grant execute on function private.sans_accents(text), private.changed_fields(jsonb, jsonb)
  to authenticated;
