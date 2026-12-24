-- =============================================================================
-- 0015 — Journal : nommer aussi le passager d'un remboursement ou d'un transfert
-- Même vue que dans la migration 0014 ; seule la ligne « name » change.
-- =============================================================================
create or replace view public.admin_journal with (security_invoker = true) as
select
  l.txid, l.at, l.action, l.actor_kind,
  a.display_name as actor,
  jsonb_agg(jsonb_build_object(
    'table', l.table_name,
    'op', l.op,
    'name', coalesce(r.ligne ->> 'full_name', r.ligne ->> 'booker_name', r.ligne ->> 'display_name',
                     r.ligne ->> 'name',
                     (select p.full_name from public.passengers p
                      where p.id = (r.ligne ->> 'passenger_id')::uuid)),
    'bus', coalesce(r.ligne ->> 'bus_label',
                    (select t.bus_label from public.trips t where t.id = (r.ligne ->> 'trip_id')::uuid)),
    'fields', private.changed_fields(l.old_row, l.new_row)
  ) order by l.id) as changes
from audit.log l
cross join lateral (select coalesce(l.new_row, l.old_row) as ligne) r
left join public.admins a on a.user_id = l.actor_id
group by l.txid, l.at, l.action, l.actor_kind, a.display_name;
