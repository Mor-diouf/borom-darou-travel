# BOROM DAROU TRAVEL · UASZ

Réservation de places pour les **caravanes étudiantes** entre l'Université Assane Seck de Ziguinchor (UASZ) et Dakar : voyages, choix du siège, paiement Wave / Orange Money / Mixx, billets QR, et un back-office pour l'organisateur.

> Nouvelle version (Next.js + Supabase + Vercel). L'ancienne version, générée avec ChatGPT Sites, est conservée sans modification dans [`legacy/`](legacy/).

| Document                                     | Contenu                                                              |
| -------------------------------------------- | -------------------------------------------------------------------- |
| [docs/AUDIT.md](docs/AUDIT.md)               | Analyse de l'ancienne version : fonctionnalités, règles, bugs        |
| [docs/DESIGN.md](docs/DESIGN.md)             | Identité visuelle : couleurs, typographie, composants                |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Architecture technique, base de données, sécurité, périmètre v1 / v2 |
| [docs/SUPABASE.md](docs/SUPABASE.md)         | **Créer les projets Supabase, pas à pas**                            |
| [docs/IMPORT.md](docs/IMPORT.md)             | Reprendre les données de l'ancien site                               |

---

## Démarrer sur un ordinateur

Prérequis : **Node.js 22** ou plus récent, et Git. **Docker n'est pas nécessaire.**

```bash
npm install                 # installe les dépendances (dont la CLI Supabase)
```

Puis suivre [docs/SUPABASE.md](docs/SUPABASE.md) une fois :

1. créer les projets Supabase `borom-darou-travel-test` et `borom-darou-travel` (région Paris) ;
2. remplir `.env.local` et `.env.test` avec les clés du projet **de test** (`npm run secrets` génère les secrets) ;
3. appliquer les migrations : `npx supabase link --project-ref <ref-test>` puis `npx supabase db push --remote`.

```bash
npm run check:env           # vérifie .env.local
npm run dev                 # http://localhost:3000
```

## Commandes

| Commande                                                | Rôle                                                               |
| ------------------------------------------------------- | ------------------------------------------------------------------ |
| `npm run dev`                                           | Site en développement (projet Supabase de test)                    |
| `npm run build` / `npm start`                           | Version de production locale                                       |
| `npm test`                                              | Tests unitaires et fonctions SQL (PGlite, en local, aucun réseau)  |
| `npm run test:db`                                       | Tests de la base, sur le projet Supabase **de test** (`.env.test`) |
| `npm run test:e2e`                                      | Tests de bout en bout (Playwright, mobile et bureau)               |
| `npm run check`                                         | Types + lint + format + `npm test`                                 |
| `npm run typecheck` · `npm run lint` · `npm run format` | Contrôles séparés                                                  |
| `npm run secrets`                                       | Génère les secrets de l'application                                |
| `npm run check:env`                                     | Vérifie un fichier `.env` sans afficher les valeurs                |
| `npm run db:push`                                       | Applique les nouvelles migrations au projet Supabase lié           |
| `npm run demo:creer`                                    | Crée deux départs fictifs « DÉMO-Bus » sur le projet **de test**   |
| `npm run demo:supprimer`                                | Supprime les départs « DÉMO- » et leurs réservations de test       |

## Organisation

```
app/(public)/        portail public : accueil, voyages, réserver, mes billets,
                     informations, guide, entraînement (Phase 4)
components/          composants d'interface (ui, brand, booking, tickets, seats…)
lib/domain/          règles métier pures et testées (Phase 3, compléments Phase 4)
lib/content/         textes du portail : conditions, guide, voyage d'entraînement
lib/security/        jeton de session passager et hachage salé (purs, testés)
lib/server/          code serveur uniquement : clients Supabase, lectures,
                     Server Actions, session passager, limitation de débit
lib/env/             validation des variables d'environnement
supabase/migrations/ schéma SQL versionné, écrit à la main
scripts/             outils (secrets, vérification, import de l'ancien site)
tests/               tests unitaires, SQL (PGlite), base (db) et de bout en bout (e2e)
legacy/              ancienne version, NE PAS MODIFIER
```

## Essayer le portail public en local

```bash
npm run demo:creer          # deux départs fictifs sur le projet de TEST uniquement
npm run dev                 # puis ouvrir http://localhost:3000
npm run test:e2e -- --project=bureau   # parcours complet (navigateur : npx playwright install chromium)
npm run demo:supprimer      # nettoyage
```

Le script refuse de s'exécuter si `.env.local` ne pointe pas vers le projet de test déclaré dans `.env.test` (`SUPABASE_TEST_PROJECT_REF`).

## Base de données : règles de travail

- Les migrations sont **écrites à la main** dans `supabase/migrations/` (pas de `supabase start` ni `db diff`, qui exigent Docker).
- Une migration déjà appliquée **ne se modifie jamais** : on en écrit une nouvelle.
- Ordre : `db push` sur le projet **de test**, vérification (`npm run test:db`), puis sur la **production**.
- Toutes les écritures passent par des fonctions SQL contrôlées ; la RLS est active sur toutes les tables (voir ARCHITECTURE §7).

---

## Hébergement : plans et coûts

| Service      | Plan gratuit                                                                                                                   | Pour la production                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| **Vercel**   | Plan « Hobby » **réservé à un usage non commercial** (conditions d'utilisation de Vercel). Une seule tâche planifiée par jour. | **Vercel Pro est obligatoire** dès que le site encaisse des réservations payantes.     |
| **Supabase** | Un projet **sans activité pendant 7 jours est mis en pause**. Pas de sauvegarde téléchargeable.                                | **Supabase Pro recommandé** : pas de mise en pause, sauvegardes quotidiennes, support. |

- **Maintien en activité** : une tâche Vercel quotidienne (`/api/cron/keepalive`) interroge chaque jour la base de production. Elle évite la mise en pause sur le plan gratuit et sert aussi de **sonde de santé** sur le plan Pro (un échec est visible dans Vercel).
- Le projet Supabase **de test** peut rester gratuit : s'il est mis en pause, il se réactive d'un clic dans le tableau de bord.
- **Sauvegardes** : sur le plan gratuit, faire un export `pg_dump` hebdomadaire (procédure détaillée en Phase 7).
- Régions : Supabase **eu-west-3 (Paris)**, Vercel **cdg1 (Paris)**.

## Sécurité

- Aucun secret dans le code ni dans Git : `.env.local` et `.env.test` sont ignorés ; les clés de production ne vivent que dans Vercel.
- La clé secrète Supabase n'est utilisée que côté serveur (`lib/server`, protégé par `server-only`).
- Les fichiers exportés de l'ancien site (noms, téléphones, codes) vont dans `imports/`, ignoré par Git, et sont supprimés après l'import.
