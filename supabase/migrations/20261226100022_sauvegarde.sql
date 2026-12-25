-- =============================================================================
-- 0022 — Sauvegarde (phase 7)
--
-- Réglages → Sauvegarde : le responsable télécharge toutes les données du site
-- dans un fichier. Après une fausse manœuvre, private.restore_backup() remet ce
-- qui manque, sans toucher à ce qui existe (docs/SAUVEGARDES.md).
-- =============================================================================

-- Les tables sauvegardées, dans l'ordre où les remettre : un voyage avant ses
-- réservations, une réservation avant ses passagers.
-- Absents : les comptes de l'équipe (dans Supabase Auth), la photo (Storage), le
-- journal, et les données techniques qui se recréent seules.
create function private.backup_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['universities', 'routes', 'public_settings', 'trips', 'trip_stops',
               'boarding_points', 'bookings', 'passengers', 'refunds', 'passenger_moves',
               'wave_payments'];
$$;

create function public.admin_backup()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table  text;
  v_rows   jsonb;
  v_tables jsonb := '{}';
begin
  perform private.require_role('owner');
  foreach v_table in array private.backup_tables() loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from public.%I x', v_table)
      into v_rows;
    v_tables := v_tables || jsonb_build_object(v_table, v_rows);
  end loop;

  -- Au journal : qui a pris les données, et quand. Le site y lit aussi la date de
  -- la dernière sauvegarde.
  insert into audit.log (actor_id, actor_kind, action, table_name, row_pk, op)
  values (auth.uid(), 'admin', 'Sauvegarde téléchargée', 'backup', '', 'INSERT');

  return jsonb_build_object('site', 'brom-darou-travel', 'version', 1, 'at', now(),
                            'tables', v_tables);
end;
$$;
grant execute on function public.admin_backup() to authenticated;

-- Remet les lignes absentes. Une ligne encore présente garde ses valeurs actuelles,
-- et un voyage encore présent garde ses arrêts actuels.
-- S'appelle depuis l'éditeur SQL de Supabase : aucun droit n'est donné au site.
-- Renvoie le nombre de lignes remises, table par table.
create function private.restore_backup(p_backup jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lost_trips uuid[];
  v_table      text;
  v_columns    text;
  v_of_trip    boolean;   -- arrêts et points d'un voyage : remis avec lui, jamais seuls
  v_count      int;
  v_result     jsonb := '{}';
begin
  if p_backup ->> 'site' is distinct from 'brom-darou-travel' then
    raise exception 'Ce fichier n''est pas une sauvegarde du site : rien n''a été changé.';
  end if;
  perform private.begin_action('Sauvegarde restaurée', 'system');
  select array_agg(x.id) into v_lost_trips
  from jsonb_populate_recordset(null::public.trips, p_backup -> 'tables' -> 'trips') x
  where not exists (select 1 from public.trips t where t.id = x.id);

  foreach v_table in array private.backup_tables() loop
    -- Les colonnes calculées (numéro du bus) se remplissent toutes seules.
    select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into v_columns
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = v_table and c.is_generated = 'NEVER';
    v_of_trip := v_table in ('trip_stops', 'boarding_points');
    execute format(
      'insert into public.%1$I (%2$s)
       select %2$s from jsonb_populate_recordset(null::public.%1$I, $1) %3$s
       on conflict %4$s do nothing',
      v_table, v_columns,
      case when v_of_trip then 'where trip_id = any($2)' end,
      case when v_of_trip then '(id)' end)
      using p_backup -> 'tables' -> v_table, v_lost_trips;
    get diagnostics v_count = row_count;
    v_result := v_result || jsonb_build_object(v_table, v_count);
  end loop;
  return v_result;
end;
$$;
