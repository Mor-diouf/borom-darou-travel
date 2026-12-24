-- =============================================================================
-- 0013 — Fonctions système : expiration, file des messages, ménage
--
-- Appelées par les tâches planifiées (pg_cron) et les Edge Functions, qui
-- arrivent en phase 6. Jamais par le site : ni anon, ni authenticated n'y ont droit.
-- =============================================================================

-- Prévient, une seule fois, les étudiants dont la réservation vient d'expirer.
-- NE CHANGE AUCUN STATUT : la place s'est libérée d'elle-même à l'heure limite.
create function public.system_notify_expired()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count int := 0;
begin
  perform private.begin_action('Expiration signalée', 'system');
  for v_id in
    update public.bookings b set expiry_notified_at = now()
    where b.expiry_notified_at is null
      and exists (select 1 from public.passengers p
                  where p.booking_id = b.id and p.state = 'pending' and p.expires_at <= now())
    returning b.id
  loop
    perform private.queue_message(v_id, 'booking_expired',
      'Votre réservation a expiré faute de validation. Si vous avez payé, contactez l''organisateur.');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- File des messages. Une Edge Function : 1. prend des messages (claim) ;
-- 2. les envoie ; 3. dit ce qu'il en est (finish). 3 essais au plus.
-- Un message pris est réservé 5 minutes : si l'envoi s'interrompt sans réponse,
-- il redevient disponible.
-- -----------------------------------------------------------------------------
create function private.is_due(p public.outbound_messages)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p.status in ('queued', 'sending') and p.next_attempt_at <= now() and p.attempts < 3;
$$;

create function public.system_has_due_messages()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.outbound_messages m where private.is_due(m));
$$;

-- Renvoie [{ id, kind, booking_id, body, tokens, phone }]. Les destinataires sont
-- lus maintenant, au moment d'envoyer : tokens (push) ou phone (WhatsApp).
create function public.system_claim_messages(p_channel public.message_channel, p_limit int default 20)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  with due as (
    select m.id from public.outbound_messages m
    where m.channel = p_channel and private.is_due(m)
    order by m.id limit p_limit
    for update skip locked   -- deux envois en parallèle ne prennent pas le même message
  ), claimed as (
    update public.outbound_messages m
    set status = 'sending', attempts = m.attempts + 1, next_attempt_at = now() + interval '5 minutes'
    from due where m.id = due.id
    returning m.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'kind', c.kind, 'booking_id', c.booking_id, 'body', c.body,
    'tokens', case when c.channel = 'push' then (
      select coalesce(jsonb_agg(distinct d.token), '[]')
      from private.device_tokens d left join public.admins a on a.user_id = d.admin_id
      where case when c.to_admins then a.is_active else d.booking_id = c.booking_id end) end,
    'phone', case when c.channel = 'whatsapp' then (
      select b.booker_phone from public.bookings b where b.id = c.booking_id) end
  ) order by c.id), '[]')
  from claimed c;
$$;

-- p_invalid_tokens : appareils que Firebase ne connaît plus (application désinstallée).
create function public.system_finish_message(
  p_id bigint, p_ok boolean, p_error text default null, p_provider_id text default null,
  p_invalid_tokens text[] default '{}'
)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.device_tokens where token = any(p_invalid_tokens);
  update public.outbound_messages
  set status = case when p_ok then 'sent' when attempts >= 3 then 'failed' else 'queued' end::public.message_status,
      sent_at = case when p_ok then now() end,
      next_attempt_at = now() + attempts * interval '2 minutes',
      last_error = left(p_error, 1000),
      provider_message_id = p_provider_id
  where id = p_id and status = 'sending';
$$;

-- Ménage de la nuit : compteurs, sessions terminées, vieux messages.
create function public.system_purge()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.rate_limits where window_start < now() - interval '2 days';
  delete from private.passenger_sessions where expires_at < now();
  delete from public.outbound_messages where created_at < now() - interval '90 days';
$$;

grant execute on function
  public.system_notify_expired(),
  public.system_has_due_messages(),
  public.system_claim_messages(public.message_channel, int),
  public.system_finish_message(bigint, boolean, text, text, text[]),
  public.system_purge()
  to service_role;
