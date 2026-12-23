# Créer et configurer les projets Supabase

Ce guide se suit une fois, dans l'ordre. Il ne demande **ni Docker ni installation** : tout se passe sur le site de Supabase et avec `npx` (la CLI Supabase est une dépendance du projet).

Deux projets, totalement séparés :

| Projet | Sert à | Où vont ses clés |
|---|---|---|
| `borom-darou-travel-test` | développement sur l'ordinateur, tests automatiques | `.env.local` et `.env.test` (sur l'ordinateur, jamais dans Git) |
| `borom-darou-travel` | le vrai site, les vraies réservations | **uniquement** dans Vercel (Phase 7) |

> Règle d'or : les clés de **production** ne sont jamais copiées sur l'ordinateur ni envoyées dans une conversation. Seul Vercel les connaît.

---

## Étape 1 — Créer un compte et une organisation

1. Aller sur <https://supabase.com/dashboard> et se connecter (avec GitHub ou une adresse e-mail).
2. Si Supabase le demande, créer une **organisation** : nom `BOROM DAROU TRAVEL`, type « Personal », plan **Free**.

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

⚠ La **clé secrète** donne tous les droits sur la base. Elle ne va que dans `.env.local` / `.env.test` (projet de test) et dans Vercel (production). Jamais dans le code, jamais dans Git, jamais dans un message.

## Étape 4 — Remplir `.env.local` et `.env.test`

1. Dans le dossier du projet, générer les secrets de l'application :
   ```bash
   npm run secrets
   ```
   La commande affiche quatre lignes (`PASSENGER_SESSION_SECRET`, `RATE_LIMIT_SALT`, `VOTE_SALT`, `CRON_SECRET`), chacune avec une valeur aléatoire différente.
2. Copier `.env.example` en `.env.local`, puis remplir :
   ```ini
   NEXT_PUBLIC_SUPABASE_URL=https://<ref-test>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_…        # clé publique du projet de TEST
   SUPABASE_SERVICE_ROLE_KEY=sb_secret_…                 # clé secrète du projet de TEST
   NEXT_PUBLIC_SITE_URL=http://localhost:3000

   PASSENGER_SESSION_SECRET=…                            # valeurs affichées par npm run secrets
   RATE_LIMIT_SALT=…
   VOTE_SALT=…
   CRON_SECRET=…
   ```
   Les autres variables (`WAVE_PAYMENT_URL`, `WA_*`) peuvent rester vides : les fonctions correspondantes se désactivent proprement.
3. Copier `.env.local` en `.env.test` et **ajouter** une ligne :
   ```ini
   SUPABASE_TEST_PROJECT_REF=<ref-test>
   ```
   C'est le garde-fou : les tests de base de données refusent de démarrer si l'URL ne correspond pas à ce projet.

Le mot de passe de la base (étape 2) ne va **dans aucun** de ces fichiers.

## Étape 5 — Appliquer les migrations au projet de test

Depuis le dossier du projet :

```bash
npx supabase login                                  # ouvre le navigateur pour autoriser la CLI
npx supabase link --project-ref <ref-test>          # relie le dossier au projet
npx supabase db push --remote                       # applique supabase/migrations/*.sql au projet relié
```

Avec un compte connecté par `login`, la CLI utilise un rôle temporaire : le mot de passe de la base n'est en général **pas** demandé. L'option `--remote` est obligatoire avec la CLI 3 (sans elle, la commande cherche une base locale Docker). `db push` affiche la liste des migrations et demande confirmation (`Y`). Ajouter `--dry-run` pour voir la liste sans rien appliquer. À la fin, dans le tableau de bord du projet de test, **Table Editor** montre les tables `trips`, `passengers`, `payments`… et **Database → Roles / Policies** montre les politiques `admin_read_*`.

## Étape 6 — Réglages d'authentification (projet de test)

*Authentication → Sign In / Providers* :
- **Allow new users to sign up** : **désactivé** (seuls les comptes créés par un owner existent).
- **Email** : activé. **Confirm email** : peut rester activé.

*Authentication → Policies / Passwords* (selon l'écran) :
- longueur minimale : **10** ;
- **Leaked password protection** : activée si le plan le permet.

*Authentication → URL Configuration* :
- **Site URL** : `http://localhost:3000` pour le projet de test.

## Étape 7 — Créer le projet de PRODUCTION

Refaire les **étapes 2, 5 et 6** avec :
- **Name** : `borom-darou-travel`, **Region** : **West EU (Paris)**, un **autre** mot de passe généré ;
- à l'étape 5 : `npx supabase link --project-ref <ref-prod>` puis `npx supabase db push --remote` ;
- à l'étape 6 : **Site URL** = l'adresse publique du site (par ex. `https://borom-darou-travel.vercel.app`).

Puis **revenir au projet de test** pour que les commandes suivantes ne visent pas la production par erreur :
```bash
npx supabase link --project-ref <ref-test>
```

Pour la production, **ne rien copier dans un fichier** : noter seulement le *Project ref*. L'URL et les clés seront collées directement dans Vercel en Phase 7.

> Règle pour toutes les futures migrations : `db push` d'abord sur le **test**, vérification, puis sur la **production**.

## Étape 8 — Vérifier

```bash
npm run check:env        # vérifie .env.local (format des clés, URL, secrets assez longs)
```

---

## Plans et coûts (rappel)

- **Plan gratuit** : un projet sans activité pendant **7 jours est mis en pause**. Le projet de test peut rester gratuit (on le réactive d'un clic). Pour la production, la tâche quotidienne Vercel `/api/cron/keepalive` garde le projet actif.
- **Supabase Pro recommandé pour la production** : pas de mise en pause, sauvegardes quotidiennes, support.
- **Vercel** : le plan gratuit « Hobby » est réservé à un usage **non commercial**. **Vercel Pro est obligatoire** dès que le site encaisse des réservations payantes.

## En cas de problème

| Symptôme | Cause probable | Solution |
|---|---|---|
| `db push` : *failed to connect to 127.0.0.1:54322* | option `--remote` oubliée | relancer avec `npx supabase db push --remote` |
| `db push` : *password authentication failed* | mauvais mot de passe de base | *Project Settings → Database → Reset database password*, puis relancer `link` |
| `db push` : *Remote migration versions not found in local migrations directory* | une migration a été modifiée ou supprimée après avoir été appliquée | ne jamais modifier une migration déjà appliquée : en écrire une nouvelle |
| Le site affiche « Variable d'environnement manquante » | `.env.local` incomplet | relancer `npm run check:env` et compléter |
| Projet en pause | 7 jours sans activité (plan gratuit) | tableau de bord → **Restore project** |
