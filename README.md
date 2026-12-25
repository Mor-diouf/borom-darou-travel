# BROM DAROU TRAVEL / CARAVANE ETUDIANTES

Réservation de places dans les **caravanes étudiantes**, par université (Ziguinchor et Kolda ; Bambey et Thiès à venir) : trajets aller et retour, paiement par Wave (en entier ou par acompte), billets QR, et un espace pour l'organisateur. Un seul code pour le **site** et l'**application Android**.

**React 19 · Vite · TypeScript · Tailwind CSS · Supabase · Capacitor.** Il n'y a pas de serveur à nous : le site appelle directement les fonctions SQL de Supabase, qui font tous les contrôles. Seuls le paiement (Wave) et l'envoi des notifications passent par de petites fonctions en ligne.

> **Avancement : phases 1 à 6 sur 7 terminées, [V2](docs/ARCHITECTURE.md#v2--caravanes-par-université) comprise** (universités, lignes, acompte ou paiement complet, Wave automatique, notifications, scan des billets). Suite dans [ARCHITECTURE, V1.14](docs/ARCHITECTURE.md#v114-phases).

| Document                                       | Contenu                                                       |
| ---------------------------------------------- | ------------------------------------------------------------- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)   | Architecture, base de données, sécurité, parcours, phases     |
| [docs/SUPABASE.md](docs/SUPABASE.md)           | **Créer les projets Supabase, pas à pas**                     |
| [docs/WAVE.md](docs/WAVE.md)                   | **Relier le compte Wave : les billets partent tout seuls**    |
| [docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md) | **Notifications et WhatsApp, pas à pas**                      |
| [docs/DESIGN.md](docs/DESIGN.md)               | Identité visuelle : couleurs, typographie, composants         |
| [docs/AUDIT.md](docs/AUDIT.md)                 | Analyse de l'ancienne version : fonctionnalités, règles, bugs |
| [docs/IMPORT.md](docs/IMPORT.md)               | Reprendre les données de l'ancien site                        |

---

## Démarrer sur un ordinateur

Prérequis : **Node.js 22.13** ou plus récent, et Git. Docker n'est pas nécessaire.

```bash
npm install
npm run check:env           # vérifie .env.local (voir docs/SUPABASE.md, étape 4)
npm run dev                 # http://localhost:3000
```

## Commandes

| Commande                                                | Rôle                                                                              |
| ------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `npm run dev`                                           | Site en développement (base de `.env.local`)                                      |
| `npm run build` puis `npm run preview`                  | Version compilée, dans `dist/`                                                    |
| `npm run check`                                         | Types + lint + format + `npm test`                                                |
| `npm test`                                              | Règles métier et fonctions SQL (en local, aucun réseau)                           |
| `npm run test:db`                                       | Tests de la base, sur le projet Supabase **de test** (`.env.test`)                |
| `npm run test:e2e`                                      | Tests dans un navigateur (première fois : `npx playwright install chromium`)      |
| `npm run typecheck` · `npm run lint` · `npm run format` | Contrôles séparés                                                                 |
| `npm run android:sync`                                  | Compile le site (test) et le copie dans le projet Android                         |
| `npm run demo:creer` / `npm run demo:supprimer`         | Crée ou supprime deux départs « DÉMO- » sur le projet **de test**                 |
| `npm run functions:deploy`                              | Met en ligne les fonctions (Wave, notifications) du projet Supabase relié         |
| `npm run a-coller -- 21 notifications`                  | Prépare les mêmes textes à coller sur le site de Supabase, sans ligne de commande |
| `npm run a-coller -- sauvegarde.json`                   | Prépare la remise de données perdues ([SAUVEGARDES](docs/SAUVEGARDES.md))         |
| `npm run db:push`                                       | Applique les nouvelles migrations au projet Supabase relié                        |
| `npm run secrets`                                       | Génère des secrets aléatoires, à saisir dans Supabase                             |

## Organisation

```
index.html           page unique du site
src/
  main.tsx           démarrage
  App.tsx            toutes les adresses du site (routes)
  index.css          thème : couleurs, police, marges
  pages/             une page = un fichier (public/, admin/)
  components/        morceaux d'interface réutilisés (ui, brand, trips, info)
  hooks/             lecture des données et état (useTrips, useSettings, useOnline…)
  content/           textes : engagements, avantages, conditions
  lib/
    domain/          règles métier pures, testées, sans React ni réseau
    supabase.ts      client Supabase unique
    rpc.ts           appel d'une fonction SQL + erreurs en français
    env.ts           variables publiques
    native.ts        réglages propres à l'application Android
supabase/migrations/ schéma et fonctions SQL
supabase/functions/  paiement Wave, notifications et WhatsApp
public/sw.js         notifications et site lisible sans réseau
android/             projet Android généré par Capacitor
tests/               unit (règles), sql (fonctions SQL), db (en ligne), e2e (navigateur)
scripts/             outils
legacy/              ancienne version, NE PAS MODIFIER
```

**Ajouter une page** : créer le fichier dans `src/pages/`, puis ajouter son adresse dans `src/App.tsx`.
**Lire une donnée** : écrire un hook dans `src/hooks/` qui appelle `rpc("nom_de_la_fonction")`, sur le modèle de `useTrips.ts`.

L'ancienne application Next.js reste consultable : `git show avant-vite:chemin/du/fichier`.

## Base de données : règles de travail

- Les migrations sont **écrites à la main** dans `supabase/migrations/`. Le modèle est décrit dans [ARCHITECTURE, V1.4](docs/ARCHITECTURE.md#v14-schéma-de-la-base).
- Une migration déjà appliquée **ne se modifie plus** : on en ajoute une nouvelle.
- `supabase db reset --remote` **efface toute la base** : ne jamais la lancer.
- Toutes les écritures passent par des fonctions SQL contrôlées ; la RLS est active sur toutes les tables.
- La base en ligne `boromdaroutravel` est **la vraie base** : `npm test`, sauvegarde, puis seulement la mise à jour. Les tests en ligne refusent de tourner dessus.

---

## Hébergement : plans et coûts

| Service      | Plan gratuit                                                                                    | Pour la production                                                                     |
| ------------ | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **Vercel**   | Plan « Hobby » **réservé à un usage non commercial** (conditions d'utilisation de Vercel).      | **Vercel Pro est obligatoire** dès que le site encaisse des réservations payantes.     |
| **Supabase** | Un projet **sans activité pendant 7 jours est mis en pause**. Pas de sauvegarde téléchargeable. | **Supabase Pro recommandé** : pas de mise en pause, sauvegardes quotidiennes, support. |

- **Surveillance** : une tâche quotidienne GitHub Actions interroge la base et le site. Elle évite la mise en pause sur le plan gratuit et signale une panne par e-mail.
- **Sauvegardes** : chaque semaine, dans Réglages → Sauvegarde ([SAUVEGARDES](docs/SAUVEGARDES.md)).
- Région Supabase : **eu-west-1 (Irlande)**.

## Sécurité

- Aucun secret dans le code ni dans Git : tous les fichiers `.env…` sont ignorés.
- Tout ce qui commence par `VITE_` est **public**. Les secrets (Wave, WhatsApp, Firebase) vont dans Supabase.
- La clé secrète de la vraie base ne va ni sur l'ordinateur, ni dans Vercel. La construction du site s'arrête si on la met par erreur à la place de la clé publique.
- Les fichiers exportés de l'ancien site (noms, téléphones, codes) vont dans `imports/`, ignoré par Git, et sont supprimés après l'import.
