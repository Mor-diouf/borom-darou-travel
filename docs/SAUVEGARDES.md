# Sauvegardes et surveillance

## Chaque semaine : télécharger une sauvegarde

1. Administration → **Réglages → Sauvegarde → Télécharger une sauvegarde** (compte responsable).
2. Ranger le fichier `sauvegarde-brom-darou-<date>.json` hors du téléphone : ordinateur, clé USB, espace en ligne personnel.

À faire aussi **la veille de chaque départ** et **avant chaque mise à jour de la base**. Après 7 jours sans sauvegarde, un rappel s'affiche sur la page « À valider ».

⚠ Ce fichier contient les noms et les numéros des étudiants : ne l'envoyer à personne, ne jamais le mettre dans Git. Garder les 4 derniers et supprimer les plus anciens.

| Dans le fichier | Pas dans le fichier |
|---|---|
| universités, lignes et tarifs, réglages, voyages, réservations, passagers, remboursements, transferts, paiements Wave | comptes de l'équipe, photo du responsable, journal, notifications activées |

Les codes de réservation n'y sont que sous forme d'empreinte : personne ne peut les lire, mais ils marchent toujours après une restauration.

## Remettre des données perdues

La restauration **remet ce qui manque et ne change rien d'autre** : une ligne encore présente garde ses valeurs actuelles, et la lancer deux fois ne double rien.

1. Sur l'ordinateur, dans le dossier du projet :
   ```bash
   npm run a-coller -- "C:/chemin/vers/sauvegarde-brom-darou-2026-12-26.json"
   ```
2. Sur Supabase : *SQL Editor → New query*, coller `a-coller/restauration.sql`, *Run*. Le résultat donne le nombre de lignes remises par table.
3. Supprimer `a-coller/restauration.sql` : il contient les mêmes noms et numéros.

Si une erreur s'affiche, rien n'a été changé : la restauration se fait entièrement ou pas du tout.

**Base entièrement perdue** : créer un projet ([SUPABASE.md](SUPABASE.md), étapes 2 à 6 bis), y appliquer les migrations, restaurer, puis changer l'adresse et la clé publique dans Vercel et dans `.github/workflows/veille.yml`. Dans une base neuve, les universités et les lignes créées par les migrations n'ont pas les mêmes identifiants : vider d'abord les tables `routes`, `universities` et `public_settings`.

## Surveillance quotidienne

[veille.yml](../.github/workflows/veille.yml) vérifie chaque matin, depuis GitHub, que la base, les notifications et le site répondent. Cet appel évite aussi la mise en pause de la base après 7 jours sans visite (plan gratuit de Supabase).

- **En cas de panne**, GitHub envoie un e-mail au propriétaire du dépôt.
- **Essayer tout de suite** : GitHub → *Actions → Veille quotidienne → Run workflow*.
- GitHub arrête les tâches d'un dépôt public resté **60 jours sans modification**. Il prévient par e-mail : un clic sur *Enable workflow* la relance.

## Aller plus loin

Supabase Pro (payant) fait une sauvegarde automatique chaque jour et ne met jamais la base en pause. Recommandé dès que les réservations deviennent régulières.
