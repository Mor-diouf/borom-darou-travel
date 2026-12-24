-- =============================================================================
-- 0008 — Données de départ : réglages et itinéraires
-- Dans une migration (et non dans seed.sql) car « supabase db push » n'applique
-- pas seed.sql en ligne. Tout reste modifiable ensuite dans l'administration.
-- Aucun numéro, aucun lien, aucun nom : à saisir dans les réglages.
-- =============================================================================

select private.begin_action('Données de départ', 'system');

insert into public.public_settings (id) values (1);

insert into public.route_templates (origin, default_boarding_time) values
  ('Ziguinchor', '17:30'),
  ('Dakar',      '15:30');

-- Depuis Ziguinchor : l'arrêt est la destination.
-- Les 7 premiers à 8 000 F, les 9 suivants à 8 500 F.
insert into public.route_template_stops (origin, position, name, fare)
select 'Ziguinchor', s.ord, s.name, case when s.ord <= 7 then 8000 else 8500 end
from unnest(array[
  'Poste Keur Ayib', 'Nioro du Rip', 'Ndoffane', 'Kaolack', 'Fatick', 'Niongolor',
  'Diouroup', 'Keur Martin', 'Tattaguine', 'Ndiosmone', 'Thiadiaye', 'Sandiara',
  'Louly', 'Keur Balla', 'Mbour', 'Dakar'
]) with ordinality as s(name, ord);

-- Depuis Dakar : la même liste à l'envers ; l'arrêt est le lieu de montée.
insert into public.route_template_stops (origin, position, name, fare)
select 'Dakar', s.ord, s.name, case when s.ord <= 9 then 8500 else 8000 end
from unnest(array[
  'Dakar', 'Mbour', 'Keur Balla', 'Louly', 'Sandiara', 'Thiadiaye', 'Ndiosmone',
  'Tattaguine', 'Keur Martin', 'Diouroup', 'Niongolor', 'Fatick', 'Kaolack',
  'Ndoffane', 'Nioro du Rip', 'Poste Keur Ayib'
]) with ordinality as s(name, ord);

insert into public.route_template_points (origin, stop_name, position, name) values
  ('Ziguinchor', null,    1, 'ENTRE-PAVILLON ABC'),
  ('Dakar',      'Dakar', 1, 'Bountou Pikine / Station Total'),
  ('Dakar',      'Dakar', 2, 'Sédiment'),
  ('Dakar',      'Dakar', 3, 'Diamniadio'),
  ('Dakar',      'Mbour', 1, 'Pamecas');
