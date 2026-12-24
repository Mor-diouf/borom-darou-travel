-- =============================================================================
-- 0006 — Journal : qui a fait quoi, quand, et l'état avant / après
-- Rempli automatiquement par des déclencheurs ; lisible par l'owner seulement.
-- =============================================================================

create table audit.log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  txid       bigint not null default txid_current(),   -- même numéro = même action
  actor_id   uuid,             -- compte admin ; vide = étudiant ou tâche automatique
  actor_kind text not null check (actor_kind in ('admin', 'passenger', 'system')),
  action     text not null,    -- libellé lisible : « Réservation validée »…
  table_name text not null,
  row_pk     text not null,    -- clé de la ligne modifiée
  op         text not null check (op in ('INSERT', 'UPDATE', 'DELETE')),
  old_row    jsonb,
  new_row    jsonb             -- sans code_hash
);
create index audit_log_txid_idx on audit.log (txid);
create index audit_log_row_idx on audit.log (table_name, row_pk, at desc);
create index audit_log_at_idx on audit.log (at desc);

-- -----------------------------------------------------------------------------
-- private.begin_action(libellé, acteur)
-- À appeler au début de chaque fonction qui écrit, pour que le journal porte
-- un libellé clair. Ne vaut que pour l'action en cours.
-- -----------------------------------------------------------------------------
create function private.begin_action(p_action text, p_actor_kind text default 'admin')
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_actor_kind not in ('admin', 'passenger', 'system') then
    raise exception 'BDT_INVALID_ACTOR: type d''acteur inconnu (%)', p_actor_kind;
  end if;
  perform set_config('bdt.action', left(coalesce(nullif(btrim(p_action), ''), 'Action'), 200), true);
  perform set_config('bdt.actor_kind', p_actor_kind, true);
end;
$$;

-- -----------------------------------------------------------------------------
-- audit.capture() : écrit une ligne de journal après chaque modification.
-- Arguments du déclencheur : les colonnes de la clé primaire.
-- Une mise à jour qui ne change rien n'est pas enregistrée.
-- -----------------------------------------------------------------------------
create function audit.capture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old  jsonb;
  v_new  jsonb;
  v_pk   text;
begin
  -- L'empreinte du code confidentiel n'entre jamais dans le journal.
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old) - 'code_hash'; end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new) - 'code_hash'; end if;
  if tg_op = 'UPDATE' and v_old = v_new then return null; end if;

  select string_agg(coalesce(coalesce(v_new, v_old) ->> col, ''), ':' order by ord)
    into v_pk
    from unnest(tg_argv) with ordinality as a(col, ord);

  insert into audit.log (actor_id, actor_kind, action, table_name, row_pk, op, old_row, new_row)
  values (
    (select auth.uid()),
    coalesce(nullif(current_setting('bdt.actor_kind', true), ''),
             case when (select auth.uid()) is not null then 'admin' else 'system' end),
    coalesce(nullif(current_setting('bdt.action', true), ''), 'Modification directe'),
    tg_table_name, coalesce(v_pk, ''), tg_op, v_old, v_new
  );
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Tables suivies. Les tables techniques (messages, sessions, appareils,
-- compteurs) ne le sont pas : elles changent sans arrêt et se vident seules.
-- -----------------------------------------------------------------------------
create trigger audit_admins after insert or update or delete on public.admins
  for each row execute function audit.capture('user_id');
create trigger audit_public_settings after insert or update or delete on public.public_settings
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
create trigger audit_bookings after insert or update or delete on public.bookings
  for each row execute function audit.capture('id');
create trigger audit_passengers after insert or update or delete on public.passengers
  for each row execute function audit.capture('id');
create trigger audit_refunds after insert or update or delete on public.refunds
  for each row execute function audit.capture('id');
create trigger audit_passenger_moves after insert or update or delete on public.passenger_moves
  for each row execute function audit.capture('id');
