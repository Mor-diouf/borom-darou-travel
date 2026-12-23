-- =============================================================================
-- 0010 — Droits explicites du rôle service_role (serveur Next uniquement)
-- ARCHITECTURE §7.1
--
-- Les projets Supabase récents n'accordent plus automatiquement les droits sur
-- les nouvelles tables aux rôles de l'API. anon et authenticated restent
-- volontairement limités (0008) ; service_role, utilisé seulement côté serveur
-- (lib/server, scripts d'import, tests sur le projet de test), reçoit ici des
-- droits explicites. service_role contourne la RLS par conception.
-- =============================================================================

grant usage on schema public to service_role;

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Tables, séquences et fonctions créées par les migrations suivantes.
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges for role postgres in schema public
  grant usage, select on sequences to service_role;
alter default privileges for role postgres in schema public
  grant execute on functions to service_role;
