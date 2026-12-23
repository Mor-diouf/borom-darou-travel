-- =============================================================================
-- 0009 — Données de référence indispensables
-- Placées dans une migration (et non dans seed.sql) car « supabase db push »
-- n'applique pas seed.sql aux projets en ligne. Toutes ces valeurs restent
-- modifiables ensuite dans l'administration (réglages, modèles d'itinéraires).
-- Aucun numéro, aucune URL, aucun nom de personne : à saisir dans les réglages.
-- =============================================================================

select private.begin_action('Données de référence initiales', 'system');

-- Réglages : une seule ligne chacun, valeurs par défaut des colonnes.
insert into public.public_settings (id) values (1) on conflict (id) do nothing;
insert into public.private_settings (id) values (1) on conflict (id) do nothing;

-- Modèles d'itinéraires (repris de l'ancienne version, app/model.js).
insert into public.route_templates (origin, default_boarding_time) values
  ('Ziguinchor', '17:30'),
  ('Dakar',      '15:30')
on conflict (origin) do nothing;

-- Depuis Ziguinchor : l'arrêt est la destination.
-- 7 premiers arrêts à 8 000 FCFA, les 9 suivants à 8 500 FCFA.
insert into public.route_template_stops (origin, position, name, fare)
select 'Ziguinchor', s.ord, s.name, case when s.ord <= 7 then 8000 else 8500 end
from unnest(array[
  'Poste Keur Ayib', 'Nioro du Rip', 'Ndoffane', 'Kaolack', 'Fatick', 'Niongolor',
  'Diouroup', 'Keur Martin', 'Tattaguine', 'Ndiosmone', 'Thiadiaye', 'Sandiara',
  'Louly', 'Keur Balla', 'Mbour', 'Dakar'
]) with ordinality as s(name, ord)
on conflict do nothing;

-- Depuis Dakar : même liste dans l'ordre inverse ; l'arrêt est le lieu de montée.
insert into public.route_template_stops (origin, position, name, fare)
select 'Dakar', s.ord, s.name, case when s.ord <= 9 then 8500 else 8000 end
from unnest(array[
  'Dakar', 'Mbour', 'Keur Balla', 'Louly', 'Sandiara', 'Thiadiaye', 'Ndiosmone',
  'Tattaguine', 'Keur Martin', 'Diouroup', 'Niongolor', 'Fatick', 'Kaolack',
  'Ndoffane', 'Nioro du Rip', 'Poste Keur Ayib'
]) with ordinality as s(name, ord)
on conflict do nothing;

-- Points d'embarquement par défaut.
insert into public.route_template_points (origin, stop_name, position, name) values
  ('Ziguinchor', null,    1, 'ENTRE-PAVILLON ABC'),
  ('Dakar',      'Dakar', 1, 'Bountou Pikine / Station Total'),
  ('Dakar',      'Dakar', 2, 'Sédiment'),
  ('Dakar',      'Dakar', 3, 'Diamniadio'),
  ('Dakar',      'Mbour', 1, 'Pamecas')
on conflict do nothing;
