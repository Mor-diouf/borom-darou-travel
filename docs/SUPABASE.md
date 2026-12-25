# Créer et configurer les projets Supabase

Ce guide se suit une fois, dans l'ordre. Il ne demande **ni Docker ni installation** : tout se passe sur le site de Supabase et avec `npx` (la CLI Supabase est une dépendance du projet).

Deux bases, totalement séparées :

| Projet | Sert à | Où vont ses clés |
|---|---|---|
| `boromdaroutravel` | **la vraie base** : le site public, les vraies réservations | clé **publique** dans Vercel et `.env.local` ; clé secrète **nulle part** |
| une base pour les tests (facultative, à créer si besoin) | `npm run test:db`, essais de nouveautés | `.env.test` (sur l'ordinateur, jamais dans Git) |

**Décision du 25 décembre 2026** : `boromdaroutravel`, qui servait aux essais, est devenue la vraie base. Les tests refusent désormais de tourner dessus.

> Règle d'or : la clé **secrète** de la vraie base n'est jamais copiée sur l'ordinateur, dans Vercel ni dans une conversation.

Les étapes 1 à 6 bis expliquent comment créer une base : elles ont servi pour la vraie, et resservent pour une base de tests.

---

## Étape 1 — Créer un compte et une organisation

1. Aller sur <https://supabase.com/dashboard> et se connecter (avec GitHub ou une adresse e-mail).
2. Si Supabase le demande, créer une **organisation** : nom `BROM DAROU TRAVEL`, type « Personal », plan **Free**.

## Étape 2 — Créer le projet de TEST

1. **New project**.
2. Remplir :
   - **Name** : `borom-darou-travel-test`
   - **Database Password** : cliquer sur **Generate a password**, puis **copier ce mot de passe dans un gestionnaire de mots de passe** (ou un carnet rangé en lieu sûr). Il sera demandé une seule fois, à l'étape 5.
   - **Region** : **West EU (Paris)** — `eu-west-3`.
   - Laisser les autres options par défaut (Data API activée).
3. **Create new project**. Attendre une à deux minutes que le projet soit prêt.

## Étape 3 — Relever les informations du projet de test

Dans le projet `borom-darou-travel-test` :

| Information | Où la trouver | Ressemble à |
|---|---|---|
| **Project ref** (identifiant) | *Project Settings → General → Project ID* | `abcdefghijklmnopqrst` (20 lettres) |
| **URL** | *Project Settings → Data API → Project URL* (ou bouton **Connect**) | `https://abcdefghijklmnopqrst.supabase.co` |
| **Clé publique** | *Project Settings → API Keys → Publishable key* | `sb_publishable_…` |
| **Clé secrète** | *Project Settings → API Keys → Secret keys* → **Reveal** | `sb_secret_…` |

> Si l'écran n'affiche que l'onglet « Legacy API keys », utiliser `anon` comme clé publique et `service_role` comme clé secrète : l'application accepte les deux formats.

⚠ La **clé secrète** donne tous les droits sur la base. Elle ne va que dans `.env.test` (projet de test). Celle de la vraie base n'est utilisée que par Supabase lui-même. Jamais dans le code, jamais dans Git, jamais dans un message.

## Étape 4 — Remplir `.env.local` et `.env.test`

⚠ `npm run dev` lit `.env.local`. S'il désigne la vraie base, une réservation faite sur l'ordinateur est une **vraie** réservation.

1. Copier `.env.example` en `.env.local`, puis remplir :
   ```ini
   VITE_SUPABASE_URL=https://<ref-test>.supabase.co
   VITE_SUPABASE_ANON_KEY=sb_publishable_…        # clé PUBLIQUE du projet de TEST
   VITE_SITE_URL=http://localhost:3000
   ```
   ⚠ Tout ce qui commence par `VITE_` est **visible par les visiteurs du site**. N'y mettre aucun secret.

   Le paiement Wave n'est pas une variable du site : ses clés vont dans les secrets de Supabase ([WAVE.md](WAVE.md)).
2. Copier `.env.local` en `.env.test` et **ajouter** deux lignes :
   ```ini
   SUPABASE_SERVICE_ROLE_KEY=sb_secret_…          # clé secrète du projet de TEST
   SUPABASE_TEST_PROJECT_REF=<ref-test>
   ```
   La seconde est le garde-fou : les tests de base de données refusent de démarrer si l'adresse ne correspond pas à ce projet, ou s'il s'agit de la vraie base (`VRAIE_BASE`, dans `src/lib/env-schema.ts`).

Le mot de passe de la base (étape 2) ne va **dans aucun** de ces fichiers.

## Étape 5 — Appliquer les migrations au projet de test

Depuis le dossier du projet :

```bash
npx supabase login                                  # ouvre le navigateur pour autoriser la CLI
npx supabase link --project-ref <ref-test>          # relie le dossier au projet
npx supabase db push --remote                       # applique supabase/migrations/*.sql au projet relié
```

Avec un compte connecté par `login`, la CLI utilise un rôle temporaire : le mot de passe de la base n'est en général **pas** demandé. L'option `--remote` est obligatoire avec la CLI 3 (sans elle, la commande cherche une base locale Docker). `db push` affiche la liste des migrations et demande confirmation (`Y`). Ajouter `--dry-run` pour voir la liste sans rien appliquer. À la fin, dans le tableau de bord du projet de test, **Table Editor** montre les tables `trips`, `bookings`, `passengers`… et **Database → Roles / Policies** montre les politiques `admin_read_*`.

## Étape 6 — Réglages d'authentification (projet de test)

*Authentication → Sign In / Providers* :
- **Allow new users to sign up** : **désactivé** (seuls les comptes créés par un owner existent).
- **Email** : activé. **Confirm email** : peut rester activé.

*Authentication → Policies / Passwords* (selon l'écran) :
- longueur minimale : **10** ;
- **Leaked password protection** : activée si le plan le permet.

*Authentication → URL Configuration* :
- **Site URL** : `http://localhost:3000` pour le projet de test.

## Étape 6 bis — Créer les comptes de l'équipe

À faire maintenant : sans compte, personne ne peut ouvrir `/admin`. Pour chaque membre :

1. *Authentication → Users → Add user → Create new user* : adresse e-mail, mot de passe d'au moins 10 caractères, **Auto Confirm User** coché.
2. *SQL Editor → New query* : coller [supabase/scripts/create-admin.sql](../supabase/scripts/create-admin.sql), remplacer l'adresse, le nom et le rôle, puis **Run**.

| Rôle | Peut faire |
|---|---|
| `owner` | tout |
| `agent` | valider, régler un paiement signalé, refuser, transférer, corriger une fiche, donner un nouveau code, scanner. Ni annulation, ni remboursement, ni voyages, ni réglages. |

## Étape 7 — Régler la vraie base

- *Authentication → URL Configuration → Site URL* : l'adresse publique du site, `https://borom-darou-travel.vercel.app`.
- **Aucune clé secrète sur l'ordinateur** : dans `.env.local` et `.env.test`, supprimer la ligne `SUPABASE_SERVICE_ROLE_KEY` si elle vient de `boromdaroutravel`. Elle reste lisible dans *Project Settings → API Keys*.
- **Mise à jour de la base** (nouvelle migration) : `npm test`, puis **télécharger une sauvegarde** ([SAUVEGARDES.md](SAUVEGARDES.md)), puis `npm run db:push` ou le texte à coller (étape 10). La commande agit sur le projet relié : vérifier son nom avant de répondre `Y`.
- Ne jamais lancer `supabase db reset --remote` : cette commande efface tout.

### Une base pour les tests

Inutile pour faire vivre le site : `npm test` rejoue toutes les règles sur l'ordinateur. À créer avant un grand changement :
1. étapes 2 et 3, avec le nom `boromdaroutravel-tests` ;
2. étape 4 pour `.env.test` ;
3. étape 5 avec `npx supabase link --project-ref <ref-test>`, puis **relier de nouveau la vraie base** à la fin.

## Étape 8 — Vérifier

```bash
npm run check:env                 # vérifie .env.local
npm run check:env -- .env.test    # vérifie .env.test et le garde-fou
```

## Étape 9 — Relier le compte Wave

Facultatif au début : sans cela, l'organisateur valide chaque paiement à la main. La marche à suivre est dans [WAVE.md](WAVE.md). À faire dans le projet de **production**, avec sa propre adresse de webhook.

## Étape 10 — Mettre en ligne les notifications

```bash
npm run functions:deploy
```

Aucune clé à créer. La suite, avec l'activation sur chaque appareil et WhatsApp, est dans [NOTIFICATIONS.md](NOTIFICATIONS.md).

### Sans la ligne de commande

Si la commande répond « 403 … necessary privileges », elle est connectée à un autre compte. On peut tout coller sur le site de Supabase, ouvert avec le bon compte :

```bash
npm run a-coller -- 21 notifications
```

1. **La base d'abord** : *SQL Editor → New query*, coller `a-coller/base-21.sql`, *Run*. Un collage en double, dans le désordre ou dans un autre projet est refusé sans rien changer.
2. **Puis la fonction** : *Edge Functions → Deploy a new function → Via Editor*. Nom : `notifications`, exactement. Remplacer tout le code par `a-coller/notifications.txt`, puis *Deploy function*.
3. Dans les réglages de la fonction, **désactiver « Verify JWT »** : les étudiants n'ont pas de compte, la fonction vérifie elle-même qui l'appelle.

---

## Plans et coûts (rappel)

- **Plan gratuit** : un projet sans activité pendant **7 jours est mis en pause**. Le projet de test peut rester gratuit (on le réactive d'un clic). Pour la production, une tâche quotidienne GitHub Actions garde le projet actif (phase 7).
- **Supabase Pro recommandé pour la production** : pas de mise en pause, sauvegardes quotidiennes, support.
- **Vercel** : le plan gratuit « Hobby » est réservé à un usage **non commercial**. **Vercel Pro est obligatoire** dès que le site encaisse des réservations payantes.

## En cas de problème

| Symptôme | Cause probable | Solution |
|---|---|---|
| `db push` : *failed to connect to 127.0.0.1:54322* | option `--remote` oubliée | relancer avec `npx supabase db push --remote` |
| `db push` : *password authentication failed* | mauvais mot de passe de base | *Project Settings → Database → Reset database password*, puis relancer `link` |
| `db push` : *Remote migration versions not found in local migrations directory* | une migration a été modifiée ou supprimée après avoir été appliquée | ne jamais modifier une migration déjà appliquée : en écrire une nouvelle |
| `npm run dev` affiche « Variables d'environnement à corriger » | `.env.local` incomplet | relancer `npm run check:env` et compléter |
| `403` *Your account does not have the necessary privileges* | la commande est connectée à un autre compte | se déconnecter de supabase.com, ouvrir le bon compte, relancer `npx supabase login` ; ou étape 10, « Sans la ligne de commande » |
| Projet en pause | 7 jours sans activité (plan gratuit) | tableau de bord → **Restore project** |
