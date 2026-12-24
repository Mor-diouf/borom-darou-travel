-- =============================================================================
-- Donner un rôle à un membre de l'équipe
--
-- 1. Tableau de bord Supabase → Authentication → Users → Add user :
--    adresse e-mail et mot de passe, puis cocher « Auto Confirm User ».
-- 2. Tableau de bord → SQL Editor : coller ce fichier, remplacer les trois
--    valeurs ci-dessous, puis « Run ».
--
--   owner : tout ;
--   agent : valider, refuser, transférer, corriger, scanner. Il ne peut ni
--           annuler, ni rembourser, ni modifier un voyage ou les réglages.
--
-- Relancer le script sur le même compte change son rôle ou son nom. Pour retirer
-- l'accès de quelqu'un sans le supprimer :
--   update public.admins set is_active = false where display_name = '…';
-- =============================================================================
do $$
declare
  v_email text := 'adresse@exemple.com';        -- ← à remplacer
  v_nom   text := 'Prénom Nom';                 -- ← à remplacer
  v_role  public.admin_role := 'owner';         -- ← 'owner' ou 'agent'
  v_id    uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(btrim(v_email));
  if v_id is null then
    raise exception 'Aucun compte avec l''adresse %. Créez-le d''abord (étape 1).', v_email;
  end if;
  perform private.begin_action('Équipe : rôle attribué', 'system');
  insert into public.admins (user_id, role, display_name) values (v_id, v_role, v_nom)
  on conflict (user_id) do update set role = excluded.role, display_name = excluded.display_name, is_active = true;
end;
$$;

-- L'équipe après modification :
select display_name, role, is_active from public.admins order by role, display_name;
