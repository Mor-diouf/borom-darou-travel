-- =============================================================================
-- 0014 — Fonctions système (service_role : tâches planifiées, serveur Next)
-- ARCHITECTURE §6.4, §11
-- Les tâches pg_cron elles-mêmes sont créées en Phase 6 (migration cron).
-- =============================================================================

-- Vrai s'il existe un message à envoyer maintenant (appelé chaque minute :
-- s'appuie sur l'index partiel outbound_messages_due_idx).
create or replace function public.system_has_due_messages()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.outbound_messages
    where status = 'queued' and coalesce(next_attempt_at, now()) <= now()
  );
$$;

-- Notifications d'échéance : soldes passés en suspension (une seule fois par
-- passager, remise à zéro par admin_set_balance_deadline). Renvoie le nombre traité.
create or replace function public.system_collect_due_notifications()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip record;
  v_n int := 0;
begin
  perform private.begin_action('Échéances des soldes', 'system');
  for v_trip in
    select p.trip_id, array_agg(p.id order by p.full_name) as ids,
           string_agg(p.full_name || ' (reste ' || (p.price - p.paid_amount) || ' F CFA)', ' · ' order by p.full_name) as names
    from public.passengers p
    join public.trips t on t.id = p.trip_id
    where p.state = 'seated' and p.paid_amount > 0 and p.paid_amount < p.price
      and p.balance_suspension_notified_at is null
      and t.deleted_at is null
      and (p.balance_manual_hold or now() >= coalesce(p.balance_deadline_override, t.balance_deadline))
    group by p.trip_id
  loop
    update public.passengers set balance_suspension_notified_at = now() where id = any(v_trip.ids);
    perform private.notify('balance_suspended', 'Paiement du solde suspendu',
      private.trip_label(v_trip.trip_id) || ' · ' || cardinality(v_trip.ids) || ' passager(s) · ' || v_trip.names,
      v_trip.trip_id, null, null, true);
    v_n := v_n + cardinality(v_trip.ids);
  end loop;
  return v_n;
end;
$$;

-- Purge nocturne : compteurs de débit > 1 jour, messages traités > 90 jours.
create or replace function public.system_purge()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rl int;
  v_msg int;
begin
  delete from private.rate_limits where window_start < now() - interval '1 day';
  get diagnostics v_rl = row_count;
  delete from public.outbound_messages
  where created_at < now() - interval '90 days' and status not in ('queued', 'sending');
  get diagnostics v_msg = row_count;
  return jsonb_build_object('rate_limits', v_rl, 'messages', v_msg);
end;
$$;

revoke all on function public.system_has_due_messages(), public.system_collect_due_notifications(),
  public.system_purge() from public, anon, authenticated;
grant execute on function public.system_has_due_messages(), public.system_collect_due_notifications(),
  public.system_purge() to service_role;

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.is_owner() to authenticated;
