-- =============================================================================
-- 0021 — Notifications, temps réel et tâches planifiées (phase 6)
--
-- Un message suit toujours le même chemin :
--   1. une fonction le met en file        → private.queue_message (0010)
--   2. la base réveille la fonction en ligne « notifications » (pg_net)
--   3. elle prend les messages, les envoie, puis note le résultat (0013)
-- Si le réveil se perd, la tâche « bdt-envois » recommence chaque minute.
--
-- Rien à configurer à la main : la fonction en ligne donne elle-même son adresse
-- et ses clés à la base (system_setup_push), qui les garde dans Supabase Vault.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Petits secrets, chiffrés dans Supabase Vault
-- -----------------------------------------------------------------------------
create function private.read_secret(p_name text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.decrypted_secret from vault.decrypted_secrets s where s.name = p_name;
$$;

create function private.write_secret(p_name text, p_value text, p_description text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select s.id into v_id from vault.decrypted_secrets s where s.name = p_name;
  if v_id is null then
    perform vault.create_secret(p_value, p_name, p_description);
  elsif private.read_secret(p_name) is distinct from p_value then
    perform vault.update_secret(v_id, p_value);
  end if;
end;
$$;

-- Appelée par la fonction en ligne : enregistre son adresse, et renvoie les clés
-- des notifications. p_keys : clés neuves, gardées seulement s'il n'y en a pas
-- encore. En changer couperait tous les appareils déjà inscrits.
create function public.system_setup_push(p_url text, p_keys jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Deux appels en même temps : le second attend, puis trouve les clés du premier.
  perform pg_advisory_xact_lock(hashtext('bdt_push'));
  perform private.write_secret('bdt_notifications_url', p_url, 'Adresse de la fonction « notifications »');
  if p_keys is not null and private.read_secret('bdt_push') is null then
    perform private.write_secret('bdt_push', p_keys::text, 'Clés des notifications (VAPID)');
  end if;
  return private.read_secret('bdt_push')::jsonb;
end;
$$;

-- -----------------------------------------------------------------------------
-- Réveiller l'envoi. L'appel part après l'enregistrement, sans faire attendre
-- l'étudiant. Il ne contient rien : la fonction en ligne lit la file elle-même.
-- -----------------------------------------------------------------------------
create function private.wake_sender()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := private.read_secret('bdt_notifications_url');
begin
  if v_url is null then return; end if;   -- fonction en ligne pas encore installée
  perform net.http_post(url := v_url, body := '{"action":"envoyer"}'::jsonb, timeout_milliseconds := 30000);
exception when others then
  -- Une notification ne doit jamais empêcher une réservation.
  raise warning 'Réveil des notifications : %', sqlerrm;
end;
$$;

create function private.on_message_queued()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.wake_sender();
  return null;
end;
$$;

create trigger outbound_messages_wake
  after insert on public.outbound_messages
  for each statement execute function private.on_message_queued();

-- -----------------------------------------------------------------------------
-- Temps réel : « relisez vos fiches ». Le signal ne contient aucune donnée ; le
-- canal porte l'identifiant de la réservation, que seul l'étudiant connaît.
-- -----------------------------------------------------------------------------
create function private.signal_bookings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking uuid;
begin
  for v_booking in select distinct c.booking_id from changed c loop
    perform realtime.send('{}'::jsonb, 'change', 'booking:' || v_booking, false);
  end loop;
  return null;
exception when others then
  raise warning 'Signal temps réel : %', sqlerrm;   -- « Mes billets » se relit aussi tout seul
  return null;
end;
$$;

create trigger passengers_signal
  after update on public.passengers
  referencing new table as changed
  for each statement execute function private.signal_bookings();

-- -----------------------------------------------------------------------------
-- « Se déconnecter » de Mes billets coupe aussi les notifications de cet appareil.
-- -----------------------------------------------------------------------------
drop function public.passenger_logout(text);
create function public.passenger_logout(p_session text, p_device_token text default null)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  delete from private.device_tokens d
  using private.passenger_sessions s
  where s.token_hash = private.sha256_hex(p_session)
    and d.booking_id = any(s.booking_ids) and d.token = p_device_token;
  delete from private.passenger_sessions where token_hash = private.sha256_hex(p_session);
  select jsonb_build_object('ok', true);
$$;
grant execute on function public.passenger_logout(text, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Code par WhatsApp (facultatif). Le code n'est jamais écrit dans la file : la
-- fonction en ligne l'envoie aussitôt, et seulement au numéro du réservataire.
-- -----------------------------------------------------------------------------

-- Après une réservation. Renvoie le numéro à qui envoyer ce code, ou null si le
-- code n'est pas celui de la réservation, ou s'il est déjà parti.
create function public.system_code_recipient(p_session text, p_booking_id uuid, p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_b public.bookings;
begin
  if not (select s.whatsapp_enabled from public.public_settings s where s.id = 1)
     or not (p_booking_id = any(private.session_bookings(p_session)))
     or not private.allow_attempt('code-wa', p_booking_id::text, 1, 86400) then
    return null;
  end if;
  select * into v_b from public.bookings where id = p_booking_id;
  if not private.code_matches(p_code, v_b.code_hash) then return null; end if;
  return v_b.booker_phone;
exception when raise_exception then
  return null;
end;
$$;

-- Code oublié. Renvoie { ok, code, booking_ids }, ou { ok } si ce numéro n'a
-- aucune réservation à venir. Le nouveau code n'est PAS encore actif : il le
-- devient quand WhatsApp a accepté le message (system_apply_code).
create function public.system_recover_code(p_phone text, p_ip text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  if not (select s.whatsapp_enabled from public.public_settings s where s.id = 1) then
    return private.refusal('BDT_WHATSAPP_OFF');
  end if;
  if coalesce(p_phone, '') !~ '^[0-9]{9}$' then return private.refusal('BDT_INVALID_PHONE'); end if;
  -- Comptés que le numéro existe ou non : la réponse ne révèle pas qui a réservé.
  if not private.allow_attempt('recover:ip', p_ip, 10, 3600)
     or not private.allow_attempt('recover:phone', p_phone, 1, 300)
     or not private.allow_attempt('recover:day', p_phone, 3, 86400) then
    return private.refusal('BDT_RATE_LIMITED');
  end if;

  select array_agg(b.id) into v_ids
  from public.bookings b
  where b.booker_phone = p_phone and exists (
    select 1 from public.passengers p join public.trips t on t.id = p.trip_id
    where p.booking_id = b.id and p.state in ('pending', 'confirmed') and t.departure_at > now());
  if v_ids is null then return jsonb_build_object('ok', true); end if;
  return jsonb_build_object('ok', true, 'code', private.generate_code(), 'booking_ids', v_ids);
end;
$$;

-- Un seul code pour toutes les réservations à venir de ce numéro. Les sessions
-- déjà ouvertes le restent : sinon, connaître un numéro suffirait à déconnecter
-- quelqu'un.
create function public.system_apply_code(p_booking_ids uuid[], p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_action('Nouveau code envoyé par WhatsApp', 'system');
  update public.bookings set code_hash = private.hash_code(p_code), code_rotated_at = now()
  where id = any(p_booking_ids);
end;
$$;

-- -----------------------------------------------------------------------------
-- Ménage de la nuit : aussi l'historique des tâches planifiées (deux lignes par
-- minute, sinon).
-- -----------------------------------------------------------------------------
create or replace function public.system_purge()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.rate_limits where window_start < now() - interval '2 days';
  delete from private.passenger_sessions where expires_at < now();
  delete from public.outbound_messages where created_at < now() - interval '90 days';
  delete from cron.job_run_details where end_time < now() - interval '3 days';
$$;

grant execute on function
  public.system_setup_push(text, jsonb),
  public.system_code_recipient(text, uuid, text),
  public.system_recover_code(text, text),
  public.system_apply_code(uuid[], text)
  to service_role;

-- -----------------------------------------------------------------------------
-- Tâches planifiées. Si elles s'arrêtent, les places se libèrent quand même à
-- l'heure limite : seuls les messages seraient en retard.
-- -----------------------------------------------------------------------------
select cron.schedule('bdt-expirations', '* * * * *', 'select public.system_notify_expired()');
select cron.schedule('bdt-envois', '* * * * *',
  'select private.wake_sender() where public.system_has_due_messages()');
select cron.schedule('bdt-menage', '15 3 * * *', 'select public.system_purge()');
