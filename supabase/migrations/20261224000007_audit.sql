-- =============================================================================
-- 0007 — Journal d'audit
-- ARCHITECTURE §4.10 et §12
-- v1 : tout est enregistré dès maintenant ; la page Journal est en lecture seule.
-- v2 : annulation d'une action (admin_revert_action) et historique à une date.
-- =============================================================================

create table audit.log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  txid       bigint not null default txid_current(),   -- regroupe les lignes d'une même action
  actor_id   uuid,             -- admin (auth.uid()) ; null = public ou système
  actor_kind text not null check (actor_kind in ('admin', 'passenger', 'system', 'provider')),
  action     text not null,    -- libellé métier : « Versement vérifié »…
  table_name text not null,
  row_pk     text not null,
  op         text not null check (op in ('INSERT', 'UPDATE', 'DELETE')),
  old_row    jsonb,
  new_row    jsonb             -- code_hash toujours retiré
);
create index audit_log_txid_idx on audit.log (txid);
create index audit_log_row_idx on audit.log (table_name, row_pk, at desc);
create index audit_log_at_idx on audit.log (at desc);

-- -----------------------------------------------------------------------------
-- private.begin_action(libellé, type d'acteur)
-- Appelée en tête de chaque fonction d'écriture. Les valeurs valent pour la
-- transaction en cours uniquement (set_config(..., true)).
-- -----------------------------------------------------------------------------
create or replace function private.begin_action(p_action text, p_actor_kind text default 'admin')
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_actor_kind not in ('admin', 'passenger', 'system', 'provider') then
    raise exception 'BDT_INVALID_ACTOR: type d''acteur inconnu (%)', p_actor_kind;
  end if;
  perform set_config('bdt.action', left(coalesce(nullif(btrim(p_action), ''), 'Action'), 200), true);
  perform set_config('bdt.actor_kind', p_actor_kind, true);
end;
$$;

-- -----------------------------------------------------------------------------
-- audit.capture() : déclencheur AFTER INSERT/UPDATE/DELETE, FOR EACH ROW.
-- Arguments : les colonnes de la clé primaire (ex. 'trip_id', 'seat_no').
-- Une mise à jour qui ne change rien n'est pas enregistrée.
-- -----------------------------------------------------------------------------
create or replace function audit.capture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old  jsonb;
  v_new  jsonb;
  v_row  jsonb;
  v_pk   text;
  v_kind text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old := to_jsonb(old) - 'code_hash';
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_new := to_jsonb(new) - 'code_hash';
  end if;

  if tg_op = 'UPDATE' and v_old = v_new then
    return null;
  end if;

  v_row := coalesce(v_new, v_old);
  select string_agg(coalesce(v_row ->> col, ''), ':' order by ord)
    into v_pk
    from unnest(tg_argv) with ordinality as a(col, ord);

  v_kind := coalesce(
    nullif(current_setting('bdt.actor_kind', true), ''),
    case when (select auth.uid()) is not null then 'admin' else 'system' end
  );

  insert into audit.log (actor_id, actor_kind, action, table_name, row_pk, op, old_row, new_row)
  values (
    (select auth.uid()),
    v_kind,
    coalesce(nullif(current_setting('bdt.action', true), ''), 'Modification directe'),
    tg_table_name,
    coalesce(v_pk, ''),
    tg_op,
    v_old,
    v_new
  );
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Déclencheurs sur toutes les tables métier.
-- Non journalisées (volumineuses ou elles-mêmes des journaux) : notifications,
-- outbound_messages, daily_summaries, ratings, payment_provider_events,
-- private.rate_limits.
-- -----------------------------------------------------------------------------
create trigger audit_admins after insert or update or delete on public.admins
  for each row execute function audit.capture('user_id');
create trigger audit_public_settings after insert or update or delete on public.public_settings
  for each row execute function audit.capture('id');
create trigger audit_private_settings after insert or update or delete on public.private_settings
  for each row execute function audit.capture('id');
create trigger audit_route_templates after insert or update or delete on public.route_templates
  for each row execute function audit.capture('origin');
create trigger audit_route_template_stops after insert or update or delete on public.route_template_stops
  for each row execute function audit.capture('origin', 'position');
create trigger audit_route_template_points after insert or update or delete on public.route_template_points
  for each row execute function audit.capture('id');

create trigger audit_trips after insert or update or delete on public.trips
  for each row execute function audit.capture('id');
create trigger audit_trip_stops after insert or update or delete on public.trip_stops
  for each row execute function audit.capture('id');
create trigger audit_boarding_points after insert or update or delete on public.boarding_points
  for each row execute function audit.capture('id');
create trigger audit_trip_seats after insert or update or delete on public.trip_seats
  for each row execute function audit.capture('trip_id', 'seat_no');

create trigger audit_bookings after insert or update or delete on public.bookings
  for each row execute function audit.capture('id');
create trigger audit_passengers after insert or update or delete on public.passengers
  for each row execute function audit.capture('id');
create trigger audit_passenger_moves after insert or update or delete on public.passenger_moves
  for each row execute function audit.capture('id');

create trigger audit_payment_declarations after insert or update or delete on public.payment_declarations
  for each row execute function audit.capture('id');
create trigger audit_declaration_passengers after insert or update or delete on public.declaration_passengers
  for each row execute function audit.capture('declaration_id', 'passenger_id');
create trigger audit_payment_intents after insert or update or delete on public.payment_intents
  for each row execute function audit.capture('id');
create trigger audit_payments after insert or update or delete on public.payments
  for each row execute function audit.capture('id');
create trigger audit_payment_allocations after insert or update or delete on public.payment_allocations
  for each row execute function audit.capture('payment_id', 'passenger_id');
create trigger audit_refunds after insert or update or delete on public.refunds
  for each row execute function audit.capture('id');
