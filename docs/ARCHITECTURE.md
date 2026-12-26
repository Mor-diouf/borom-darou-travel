# Architecture — BROM DAROU TRAVEL / CARAVANE ETUDIANTES

> **Ordre de lecture : la [V2](#v2--caravanes-par-université) l'emporte, puis la [v1 définitive](#v1-définitive)** pour tout ce que la V2 ne change pas : React + Vite + Supabase + Capacitor.
> Les sections 1 à 19 qui suivent décrivent l'ancien plan (Next.js, sièges, solde). Elles sont gardées pour mémoire ; [V1.15](#v115-ce-qui-reste-valable-de-lancien-plan) indique lesquelles restent valables. En cas de contradiction, la partie la plus récente l'emporte.
> Documents liés : [WAVE.md](WAVE.md) (paiement), [NOTIFICATIONS.md](NOTIFICATIONS.md) (notifications, WhatsApp), [AUDIT.md](AUDIT.md) (ancienne version) et [DESIGN.md](DESIGN.md) (identité visuelle).

---

# V2 — Caravanes par université

Décidée le 25 décembre 2026. Elle remplace, dans la v1 ci-dessous, tout ce qui concerne le **lien de paiement par caravane**, les **deux villes de départ**, le **modèle d'itinéraire** et le **numéro de place**. L'acompte devient un choix de l'étudiant. Le reste de la v1 (sécurité, session, journal, notifications, application Android) est inchangé.

## V2.1 L'essentiel

- **Nom** : « BROM DAROU TRAVEL / CARAVANE ETUDIANTES » (`brand_name` et `brand_suffix`, modifiables dans les réglages). L'identifiant Android `sn.boromdaroutravel.app` ne change pas : c'est une clé technique.
- **On réserve par université** : Ziguinchor (UASZ), Kolda (UASZ/K), Bambey (UABD) et Thiès (UIDT), ouvertes toutes les quatre. L'organisateur ouvre ou ferme chacune d'une case à cocher ; fermée, elle est affichée « indisponible ».
- **L'organisateur définit le trajet en créant la caravane** (migration 0023) : lieu de départ, lieu d'arrivée (l'un des deux est l'université), arrêts entre les deux, et pour chacun ses lieux de montée et son prix. Rien n'est écrit d'avance.
- **Plusieurs bus peuvent partir à la même heure** : le même nom de bus n'est refusé que pour la même trajet, le même sens et la même heure.
- **Paiement par Wave seulement**, sans choix de place. L'étudiant choisit de **tout payer** ou de verser un **acompte** (1 500 F par passager, modifiable dans les réglages) ; le reste se paie à l'organisateur le jour du départ.
- **Un seul lien Wave pour tout le site**, dans les réglages. Le site écrit le montant à la fin : `…?amount=8000`.
- **Validation** : Wave confirme et le billet part tout seul. Tant que le compte Wave Business n'est pas relié, l'organisateur valide à la main.
- **Arrêts, prix et lieux de montée se modifient par caravane** (« Modifier »). « Ajouter un bus » reprend le trajet d'une autre caravane, et « Depuis… » le retourne.

## V2.2 Base (migrations 0016 à 0020)

| Table | Contenu |
|---|---|
| `universities` | nom, sigle, ville, `is_open`, lieux de rendez-vous au retour (`campus_points`) |
| `routes` | le nom d'un trajet, créé tout seul : l'université et l'autre bout (`cities = {Dakar}`). Réunit les bus d'un même trajet |
| `trips` | `route_id` et `direction` (`to_campus` / `from_campus`) remplacent `origin` |
| `boarding_points` | `fare` facultatif : vide, c'est le tarif de l'arrêt |
| `passengers` | `dropoff_point_id` : au retour, le lieu précis où l'on descend. `price` est le tarif, `deposit_amount` l'acompte possible, jamais plus que le tarif |
| `bookings` | `pay_deposit` : le choix de l'étudiant, acompte ou tout, pour toute la réservation |
| `public_settings` | `wave_auto`, `wave_link` (le lien unique, `https://pay.wave.com/…`), `deposit_amount` |
| `wave_payments` | une ligne par page de paiement demandée à Wave, pour l'acompte (`deposit`) ou pour tout ; `problem` si le billet n'a pas pu être émis |

Supprimés : `route_templates` et ses deux tables, `trips.payment_url`, `seat_no`, `payment_method`, les numéros Orange Money et Mixx. La migration 0017 reprend dans les réglages le lien Wave le plus utilisé par les caravanes.

**Le trajet d'un voyage.** `private.apply_trip_route` écrit les arrêts envoyés par le formulaire, dans l'ordre du voyage. Les arrêts et les points sont retrouvés par leur nom ; `was` donne l'ancien nom de ce qui a été renommé :

- aller : le départ, puis les arrêts ; on **monte** à un point de l'arrêt, on descend à l'université ;
- retour : les arrêts, puis l'arrivée ; on monte au rendez-vous de l'université (`campus_points`), on **descend** à un point de l'arrêt ;
- dès qu'un passager est inscrit, l'université, le sens et les deux bouts ne changent plus ;
- un arrêt à 0 F n'est pas proposé aux étudiants ; une caravane sans aucun tarif ne peut pas être publiée ;
- un arrêt ou un point supprimé qui figure sur un billet reste sur ce billet, mais n'est plus proposé ;
- les réservations existantes gardent leur prix.

## V2.3 Paiement

| | Automatique (`wave_auto`) | Manuel |
|---|---|---|
| Page de paiement | créée au montant exact | lien des réglages, montant déjà écrit (`?amount=`) |
| Places gardées | 30 min, prolongées tant que la page est payable, au plus 1 h après la réservation | `booking_expiry_hours` (4 h) |
| Validation | par Wave | par l'organisateur, qui indique « Acompte » ou « Tout » |
| Lien Wave des réglages | inutile | obligatoire pour publier une caravane |

**Acompte ou tout.** Le choix se fait sur la page de paiement et peut changer tant que la réservation est en attente (`passenger_choose_payment`). `private.amount_due` est le seul endroit qui calcule le montant dû. Les montants sont copiés à la réservation : changer l'acompte dans les réglages ne touche pas les réservations déjà faites. Un billet payé par acompte porte le **reste à payer le jour du départ**, comme les listes de l'organisateur.

**Limite du lien manuel.** Le montant est proposé par le lien, mais l'étudiant peut le changer, et Wave ne dit pas au site qui a payé. L'organisateur compare donc le montant reçu dans Wave avant de valider (`admin_validate(…, p_deposit)` note ce qu'il a vraiment reçu). Seul le compte Wave Business relié supprime cette vérification.

```
« Payer avec Wave » ─► wave-checkout (payer) ─► system_wave_prepare ─► API Wave ─► page de paiement
                                                                                        │
      billets ◄─ system_wave_paid ◄─┬─ wave-webhook (message signé de Wave) ◄───────────┤
                                    └─ wave-checkout (verifier) ◄─ retour de l'étudiant ┘
```

Règles à ne pas casser :

1. La clé Wave n'est lue que par les Edge Functions. Les fonctions `system_wave_*` sont réservées à la clé secrète.
2. Un message de Wave n'est cru que si sa signature est bonne et date de moins de 5 minutes.
3. Le montant payé est comparé au montant dû. Jamais de billet pour un montant différent.
4. L'argent reçu est toujours enregistré. Sans billet possible, il apparaît dans la vue `admin_wave_alerts`, donc en haut de « À valider ».
5. `system_wave_paid` peut être appelée plusieurs fois pour le même paiement : seule la première compte.
6. Un étudiant dont le paiement est « à régler » ne peut pas rouvrir une page de paiement.

`supabase/functions/_shared/` contient tout le code. Il ne dépend pas de Deno, donc les tests l'exécutent tel quel avec un faux Wave. Mise en service pas à pas : [WAVE.md](WAVE.md).

## V2.4 Écrans

| Adresse | Contenu |
|---|---|
| `/` | les universités |
| `/universites/:id?sens=aller\|retour` | départs par ligne, dans un sens |
| `/voyages/:id`, `/reserver/:id` | arrêts, points et tarifs ; un passager choisit son arrêt puis son point |
| `/paiement/:id` | choix « Tout payer » ou « Payer un acompte », paiement, code de réservation ; `?retour=ok\|echec` au retour de Wave |
| `/paiement/merci` | retour de Wave quand la réservation vient de l'application Android |
| `/admin` | en automatique : paiements à régler et réservations pas encore payées ; en manuel : paiements à vérifier |
| `/admin/voyages` | caravanes rangées par université, corbeille |
| `/admin/universites` | ouvrir ou fermer une université, rendez-vous proposés au retour |
| `/admin/reglages/paiement` | lien Wave et son essai à 100 F, acompte, délais ; relier le compte Wave, tester la connexion |

Après une réservation, l'étudiant arrive sur `/paiement/:id` au lieu d'être envoyé directement chez Wave : son **code de réservation** s'affiche là, une seule fois.

## V2.5 Tests ajoutés

| Fichier | Contenu |
|---|---|
| `sql/wave` | du clic au billet avec un faux Wave : signature, double message, montant différent, paiement tardif, bus rempli, annulation |
| `sql/reserver`, `sql/mes-billets`, `sql/valider` | acompte ou tout : montant dû, changement de choix, reste à payer, lien Wave jamais public |
| `sql/voyages`, `sql/lecture-publique` | trajet écrit par caravane, points, tarifs par point, arrêts renommés ou retirés, même heure sur deux trajets |
| `unit/admin`, `unit/wizard`, `unit/deadlines` | formulaire d'une ligne, tarif d'un passager, durée de garde |
| `e2e/accueil`, `e2e/reserver`, `e2e/admin` | choix de l'université, paiement automatique et manuel, montant écrit dans le lien, acompte ou tout, trajet écrit en créant la caravane, liaison du compte Wave |

## V2.6 À confirmer avec l'organisateur

| # | Question | En attendant |
|---|---|---|
| 1 | ~~Tarifs des neuf nouvelles lignes~~ | réglé : l'organisateur écrit le trajet et les prix de chaque caravane |
| 2 | Annulation définitive après paiement | 1 500 F retenus par personne, comme dans la première version (`CANCELLATION_FEE`) |
| 3 | Rendez-vous au retour, à Kolda | « Université de Kolda » |
| 4 | Sigle de l'université de Bambey | « UABD », comme demandé |
| 5 | Reste à payer après un acompte | payé à l'organisateur le jour du départ, hors du site |

---

# v1 définitive

> Le lien de paiement par caravane, les deux villes de départ, le modèle d'itinéraire et le numéro de place décrits ici sont remplacés par la [V2](#v2--caravanes-par-université).

| | |
|---|---|
| [V1.1](#v11-lessentiel) | L'essentiel |
| [V1.2](#v12-stack-et-vue-densemble) | Stack et vue d'ensemble |
| [V1.3](#v13-arborescence) | Arborescence |
| [V1.4](#v14-schéma-de-la-base) | Schéma de la base |
| [V1.5](#v15-statuts-places-et-expiration) | Statuts, places et expiration |
| [V1.6](#v16-fonctions-sql-rpc) | Fonctions SQL (RPC) |
| [V1.7](#v17-sécurité-sans-serveur) | Sécurité sans serveur |
| [V1.8](#v18-parcours) | Parcours |
| [V1.9](#v19-notifications-et-tâches-planifiées) | Notifications et tâches planifiées |
| [V1.10](#v110-application-android-capacitor) | Application Android (Capacitor) |
| [V1.11](#v111-variables-secrets-et-hébergement) | Variables, secrets et hébergement |
| [V1.12](#v112-tests) | Tests |
| [V1.13](#v113-import-des-anciennes-données) | Import des anciennes données |
| [V1.14](#v114-phases) | Phases |
| [V1.15](#v115-ce-qui-reste-valable-de-lancien-plan) | Ce qui reste valable de l'ancien plan |
| [V1.16](#v116-points-à-confirmer) | Points à confirmer |

## V1.1 L'essentiel

- **Un seul paiement dans l'application : l'acompte de 1 500 F par passager.** Le reste (tarif − 1 500 F) se paie le jour du départ, à l'organisateur, hors application.
- **Chaque caravane a son lien de paiement** (Wave), saisi par l'organisateur quand il crée le voyage. Sans lien, le voyage ne peut pas être publié.
- **Réserver bloque la place pendant 4 h** (délai réglable) et ouvre ce lien, que l'étudiant paie ou non. L'organisateur vérifie l'argent reçu dans Wave, puis appuie sur « Valider » : le billet avec QR est émis.
- **Sans validation dans le délai, la réservation expire** et ses places se libèrent. L'organisateur peut encore la valider s'il reste des places.
- **Bus complet = réservation impossible.** Il n'y a pas de liste d'attente.
- **Rien à déclarer** : la référence du paiement est facultative.
- **Pas de choix de place** en v1. Un champ `seat_no` facultatif reste disponible pour l'admin.
- **Un seul code** pour le site (Vercel) et l'application Android (Capacitor).
- **Pas de serveur à nous.** Le navigateur appelle directement les fonctions SQL de Supabase, qui font tous les contrôles.

Principes conservés de l'ancien plan :

1. La base est l'arbitre : toute règle importante est vérifiée dans une fonction SQL, sous verrou.
2. Une action = une RPC, journalisée. Aucune écriture directe dans une table, même pour un admin connecté.
3. Aucune écriture pendant une lecture : « Expirée » est calculé à partir de `expires_at`, jamais écrit.
4. RLS sur toutes les tables. Le public ne lit aucun nom ni téléphone.
5. Codes et jetons stockés hachés. Dates en `timestamptz`, affichées en `Africa/Dakar`.

## V1.2 Stack et vue d'ensemble

```
   Site web (Vercel, fichiers statiques)      Application Android (Capacitor)
                    └──────────── même build Vite ────────────┘
                                       │ clé publique (anon)
          ┌────────────────────────────┼─────────────────────────────┐
          ▼                            ▼                             ▼
   RPC SQL (PostgREST)        Auth · Storage · Realtime        Edge Functions
   get_public_* passenger_*   admins   photo   signal          notifications
   admin_*                                     « changé »      wave-checkout
          │                                                    wave-webhook
          ▼                                                          │
   PostgreSQL : tables + RLS + journal                               ▼
   file d'envoi ── pg_net / pg_cron ──► notifications ──► Web Push · WhatsApp
```

| Besoin | Choix |
|---|---|
| Interface | React 19, Vite 8, TypeScript strict, React Router 7, TanStack Query |
| Style | Tailwind CSS 4 (`@tailwindcss/vite`), shadcn/ui, lucide-react, Inter embarquée (`@fontsource-variable/inter`, disponible hors connexion) |
| Validation | Zod pour les formulaires ; la base revérifie tout |
| Données | `@supabase/supabase-js`, un seul client dans `src/lib/supabase.ts` |
| QR | `uqr` (affichage : très léger, sans dépendance), `qr` (lecture par la caméra : 17 Ko, même code sur le site et dans l'application) |
| Excel | `write-excel-file` (75 Ko, contre près de 1 Mo pour `exceljs`), chargé seulement au clic |
| Hors connexion | `public/sw.js`, écrit à la main (notifications et copie du site) ; absent de l'application Android |
| Mobile | Capacitor 8 et ses modules `app`, `splash-screen`, puis `push-notifications` (phase 7). Chaque module est ajouté quand il sert. |
| Tests | Vitest, puis Playwright en fin de projet |

**Conséquence à connaître** : sans rendu côté serveur, l'aperçu d'un lien partagé sur WhatsApp est le même pour tous les voyages (logo, nom, slogan). Le trajet et la date sont donc écrits dans le **texte** du message de partage.

## V1.3 Arborescence

```
src/
  main.tsx · App.tsx (routes) · index.css (thème)
  pages/public/    Accueil, Voyage, Reserver, Paiement, MesBillets, Information, Engagements, Avantages, Conditions, Guide
  pages/admin/     Connexion, AValider, Voyages, Voyage, Passagers, Scanner, Reglages, Notifications, Journal
  components/      brand, trips, booking, tickets, info, admin, ui
  hooks/           useTrips, useSettings, useOnline, useBookings (session et fiches), useNow, useAdmin…
  content/         conditions, guide, engagements, avantages
  lib/
    domain/        règles pures (TypeScript seul)
    supabase.ts    client unique
    rpc.ts         appel d'une RPC + traduction des codes BDT_… en français
    storage.ts     données gardées sur l'appareil (localStorage, sur le site comme dans l'application)
    browser.ts     copier, identifiant unique, ouvrir le lien de paiement
    push.ts        notifications du navigateur · service-worker.ts : installe public/sw.js
    ticket-image.ts  billet dessiné en image
    native.ts      liens externes, bouton retour, barre d'état
    env.ts         les 3 variables VITE_… (contrôlées par env-schema.ts au démarrage et à la construction)
supabase/
  migrations/ · functions/ (wave-checkout, wave-webhook, notifications) · scripts/ (create-admin.sql) · seed.sql
android/           généré par Capacitor, versionné
tests/             unit · sql · db · e2e
docs/ · legacy/ · scripts/
```

`src/lib/domain/` garde sa forme (TypeScript pur, testé), mais **ne peut pas rester inchangé** : les statuts, les montants et les échéances ont changé.

| Module | Sort |
|---|---|
| `codes`, `money`, `time` | Inchangés |
| `status`, `deadlines`, `types`, `errors`, `identity`, `public-types`, `wizard`, `schemas/reservation` | Adaptés aux nouvelles règles (phase 2) |
| `deposit` | Remplace `payments` : reste à payer le jour du départ |
| `booking-view` | Réécrit en phase 4 : statut du groupe, acompte à payer, réservation en cours ou passée |
| `routes`, `trips` | Supprimés : les itinéraires et le tri sont dans la base |
| `action-result` | Devient `lib/rpc.ts` |
| `seats` | Supprimé |

## V1.4 Schéma de la base

17 tables au lieu de 26. Schémas : `public` (tables et RPC), `private` (aides internes, jamais exposées par l'API), `audit` (journal).

| Table | Contenu | Changement |
|---|---|---|
| `admins` | comptes `owner` / `agent` | inchangée |
| `public_settings` | marque, responsable, textes, numéros d'appel et WhatsApp de l'organisateur (WhatsApp vide = numéro d'appel), Orange Money, Mixx, `deposit_amount` (1 500), `max_seats_per_booker` (5), `booking_expiry_hours` (4), `whatsapp_enabled` | sans frais d'annulation ni délai de 5 min ; absorbe `private_settings` |
| `route_templates`, `…_stops`, `…_points` | itinéraires, tarifs et points par défaut | inchangées |
| `trips` | bus, sens, dates, capacité, **lien de paiement** (`payment_url`), publication, corbeille, `version` | lien ajouté ; sans échéances d'acompte et de solde ni délai de paiement |
| `trip_stops`, `boarding_points` | arrêts + tarifs, points d'embarquement | inchangées |
| `bookings` | réservataire, code haché, conditions acceptées, indices de paiement | sans `payment_plan` ; voir ci-dessous |
| `passengers` | voir ci-dessous | simplifiée |
| `refunds` | remboursement déjà effectué, consigné par l'owner | inchangée |
| `passenger_moves` | historique des transferts | inchangée |
| `outbound_messages` | file d'envoi push et WhatsApp | ajoute `channel` et le destinataire (une réservation, ou les admins) |
| `private.passenger_sessions` | jeton haché, réservations ouvertes, expiration | **nouvelle** |
| `private.device_tokens` | téléphone à notifier, pour une réservation **ou** pour un admin | **nouvelle** |
| `private.rate_limits` | compteurs de limitation de débit | inchangée |
| `audit.log` | journal | inchangée |

Supprimées : `trip_seats`, `payments`, `payment_declarations`, `declaration_passengers`, `payment_allocations`, `payment_intents`, `payment_provider_events`, `notifications`, `daily_summaries`, `ratings`, `private_settings`.

```sql
create type passenger_state as enum ('pending', 'confirmed', 'refused', 'cancelled');

-- bookings (colonnes liées au paiement, toutes facultatives : de simples indices)
  payment_method     payment_method,   -- wave | orange_money | mixx
  payer_phone        text,             -- « Numéro qui a payé », prérempli avec le réservataire
  payment_reference  text,             -- jamais obligatoire, jamais unique
  request_id         uuid unique,      -- voir V1.7, réseau instable
  expiry_notified_at timestamptz       -- rempli par la tâche planifiée, pas par une lecture

-- passengers (colonnes utiles)
  booking_id, trip_id, full_name, phone, stop_id, boarding_point_id,
  price          int  not null,            -- tarif FIGÉ à la réservation (recalculé si transfert)
  deposit_amount int  not null,            -- acompte demandé, copié des réglages
  paid_amount    int  not null default 0,  -- 0, puis l'acompte une fois validé
  state          passenger_state not null default 'pending',
  expires_at     timestamptz not null,     -- min(création + délai réglable, départ)
  seat_no        smallint,                 -- facultatif, saisi par l'admin
  confirmed_at, confirmed_by, refuse_reason,
  cancelled_at, cancelled_by, cancel_reason, boarded_at, boarded_by
```

- **Pourquoi plus de table de paiements ?** Il n'y a plus qu'un montant possible, validé à la main, et une référence facultative. Le passager porte le montant, le journal garde qui a validé et quand. Une table `payments` reviendra en v2 avec le paiement en ligne.
- **Pourquoi `deposit_amount` et `paid_amount` ?** Les anciens passagers importés ont parfois déjà tout payé. Leur reste à payer doit être 0, pas « tarif − 1 500 ».
- **Pourquoi le lien de paiement est-il dans `trips` ?** Décision de l'organisateur : il peut encaisser chaque caravane sur un lien différent. La base refuse un voyage publié sans lien, et un lien qui ne commence pas par `https://`. Le public ne voit pas ce lien : l'étudiant le reçoit une fois sa réservation créée.
- **Places réservées au staff** : il n'y a plus de siège à bloquer ; l'admin baisse la capacité du voyage.

### Migrations
Les 15 anciennes migrations décrivaient surtout ce que l'on supprimait. Elles ont été **remplacées par une série courte**, et la base en ligne de test a été vidée puis recréée le 24 décembre 2026 (elle ne contenait que deux voyages « DÉMO »). La règle habituelle reprend maintenant : **une migration appliquée ne se modifie plus**, on en écrit une nouvelle.

```
0001_types              extensions, schémas, types
0002_reglages_admins    admins, réglages, modèles d'itinéraires
0003_voyages            trips, trip_stops, boarding_points
0004_reservations       bookings, passengers, refunds, passenger_moves
0005_technique          sessions, appareils, débit, file d'envoi
0006_journal            audit.log + déclencheurs
0007_securite           droits, RLS, Storage
0008_donnees            réglages par défaut, itinéraires
0009_lecture_publique   places disponibles, get_public_*
--- phase 3 ---
0010_fn_internes        rôles, codes, statuts, verrous, sessions, débit, sel dans Vault
0011_fn_passager        passenger_*
0012_fn_admin           admin_* + vue admin_passengers
0013_fn_systeme         expirations, file d'envoi, purge
--- phase 5 ---
0014_admin_listes       créer une caravane avec ses arrêts, vues admin_trips et admin_journal
0015_journal_noms       nom du passager d'un remboursement dans le journal
--- V2 ---
0016 à 0020             universités, lignes, acompte ou tout, Wave (V2.2)
--- phase 6 ---
0021_notifications      signal booking:<id>, pg_cron, pg_net, clés d'envoi, code par WhatsApp
--- phase 7 ---
0022_sauvegarde         admin_backup (Réglages → Sauvegarde) et restauration
0023_trajet_libre       trajet défini par caravane, fin des lignes toutes faites
0024_import             reprise des anciennes données, si besoin
```

Le vrai nom d'un fichier commence par une date (`20261224100003_voyages.sql`) : Supabase les applique dans cet ordre.

## V1.5 Statuts, places et expiration

### Statuts
Le statut affiché est calculé par `private.passenger_status()` en SQL et par `domain/status.ts`, avec la même table. Un test vérifie que les deux concordent.

| Ordre | Statut affiché | Condition |
|---|---|---|
| 1 | **Annulée** | `cancelled` : par l'étudiant avant validation, ou par l'owner |
| 2 | **Refusée** | `refused` par l'admin (rare), motif visible |
| 3 | **Embarqué** | `confirmed` et `boarded_at` rempli |
| 4 | **Acompte validé · billet émis** | `confirmed` |
| 5 | **Expirée** | `pending` et `expires_at` dépassé ; encore validable s'il reste des places |
| 6 | **En attente de validation** | `pending` |

```
                       ┌── Annuler ma demande ──► Annulée
 Réserver ─► En attente┼── Refuser ─────────────► Refusée
                │      └── Valider ─────────────► Acompte validé ── scan ──► Embarqué
                │ 4 h                                  ▲
                └────► Expirée ── Valider, s'il reste ─┘
                                  des places
```

### Places
**Places disponibles = capacité − (passagers en attente non expirés + passagers validés, embarqués compris).**

```sql
capacity - count(*) filter (where state = 'confirmed'
                               or (state = 'pending' and expires_at > <heure actuelle>))
```

- Une réservation expirée libère ses places **à la seconde près**, sans attendre une tâche planifiée : le comptage applique `expires_at` directement.
- Refus et annulation libèrent les places tout de suite.
- La capacité d'un voyage ne peut pas descendre sous le nombre de places occupées.
- **Heure lue après le verrou.** Les fonctions qui écrivent utilisent `clock_timestamp()` une fois le voyage verrouillé, pas `now()`. En SQL, `now()` donne l'heure du **début** de la transaction : une validation qui a patienté derrière une autre croirait la réservation encore valable, alors que sa place vient d'être prise.

### Expiration
- `expires_at` = le plus tôt entre « création + 4 h » et l'heure de départ. Changer le réglage ne modifie que les réservations suivantes.
- Une tâche `pg_cron` envoie la notification d'expiration. Elle ne change aucun statut : elle note seulement que le message est parti.

### Autres calculs
- **Reste à payer** = tarif − acompte, jamais négatif. Avant validation, il est calculé avec l'acompte demandé.
- **Reste à encaisser d'un bus** = somme des restes à payer des passagers validés.
- **Passager actif** (quota et doublons) = en attente non expiré, validé ou embarqué. Refusé, expiré et annulé ne comptent pas.
- **Même départ** = même sens, même date et heure, tous bus confondus.
- **Doublon** = même téléphone et même nom (majuscules et espaces ignorés).

## V1.6 Fonctions SQL (RPC)

### Public (`anon`)
| Fonction | Rôle |
|---|---|
| `get_public_settings()` | réglages publics, dont les numéros de l'organisateur |
| `get_public_trips()` | départs ouverts : trajet, date, embarquement, places disponibles, « dès X F ». Un bus complet reste affiché. |
| `get_public_trip(ref)` | fiche : arrêts, tarifs, points ; accepte aussi un ancien identifiant |

Aucune des trois ne renvoie le lien de paiement.

### Passager (`anon`, jeton de session en paramètre)
Toutes répondent `{ ok: true, … }` ou `{ ok: false, code, details }`. Côté site, `passengerRpc()` transforme un refus en message français.

| Fonction | Rôle |
|---|---|
| `passenger_reserve(payload, session?, app?)` | tous les contrôles, puis création et **blocage des places**. Renvoie **une seule fois** le code et un jeton, avec le **lien de paiement de la caravane**. |
| `passenger_login(phone, code, session?, app?)` | renvoie un jeton de session. Déjà connecté : les réservations s'ajoutent à la session en cours. `app` : 30 jours au lieu de 12 h. |
| `passenger_get_bookings(token)` | fiches, statuts, heure d'expiration, montants, lien de paiement (tant que la réservation est en attente), billets. Lecture seule. |
| `passenger_update_payment_info(token, booking_id, method, payer_phone, reference)` | indices facultatifs pour l'organisateur ; possible tant que la réservation est en attente ou expirée |
| `passenger_cancel(token, booking_id)` | « Annuler ma demande » : toute la réservation, tant qu'elle n'est pas validée. Libère les places. |
| `passenger_register_device(token, device_token, platform)` | téléphone à notifier |
| `passenger_logout(token, device_token?)` | ferme la session ; ce téléphone n'est plus prévenu |

### Administration (`authenticated` + `private.require_role`)
| Fonction | Rôle min. | Effet |
|---|---|---|
| `admin_create_trip`, `admin_update_trip`, `admin_set_trip_published`, `admin_save_stops`, `admin_save_boarding_points`, `admin_delete_trip`, `admin_restore_trip` | owner | voyages, **lien de paiement**, tarifs, points, corbeille. Publier sans lien : `BDT_PAYMENT_LINK_REQUIRED`. |
| `admin_validate(booking_id, passenger_ids?)` | agent | voir ci-dessous |
| `admin_refuse(booking_ids[], reason)` | agent | en attente ou expirée ; plusieurs à la fois, pour les cas d'abus |
| `admin_move_passenger(passenger_id, to_trip_id)` | agent | même sens, place libre obligatoire, pas de doublon ; le quota de 5 ne bloque pas l'organisateur. L'acompte suit, le tarif et le reste à payer sont recalculés. |
| `admin_update_passenger(passenger_id, payload)` | agent | corriger un nom, un téléphone, un arrêt (le tarif suit), un point, ou remplir `seat_no` (passager validé). Si c'est le réservataire, son numéro de connexion change aussi. |
| `admin_rotate_booking_code(booking_id)` | agent | nouveau code affiché une fois ; ferme les sessions ouvertes |
| `admin_check_ticket(token, trip_id)` | agent | lecture seule : valide, déjà embarqué, autre bus, non validé, annulé, inconnu |
| `admin_board_passenger(passenger_id)` | agent | « Embarqué », une seule fois. Le montant n'est jamais bloquant. |
| `admin_register_device(device_token, platform)`, `admin_unregister_device(device_token)` | agent | recevoir ou non les « Nouvelle réservation » sur ce téléphone |
| `admin_cancel_passenger(passenger_id, reason)` | owner | annule une réservation validée ; libère la place, l'acompte est conservé |
| `admin_record_refund(…)` | owner | consigne un remboursement déjà fait |
| `admin_void_validation(booking_id, reason)` | owner | corrige une validation faite par erreur : retour en attente, nouveau délai |
| `admin_update_settings(payload)` | owner | réglages |

Les listes (« À valider », passagers, export) lisent une seule vue, `admin_passengers`, qui contient déjà le statut et le reste à payer. La RLS s'y applique (`security_invoker`). Les voyages et leurs chiffres viennent de `admin_trips`, le journal de `admin_journal` (une ligne par action, owner seulement).

`admin_update_passenger` et `admin_void_validation` ne figurent pas dans la demande. Elles sont gardées car sans elles une faute de frappe sur un billet, ou une validation sur la mauvaise personne, serait impossible à corriger.

### `passenger_reserve`, pas à pas
1. Compte l'essai (limitation de débit), puis vérifie le honeypot et les conditions.
2. Verrouille les bus de ce départ (`select … for update`), toujours dans le même ordre. Deux réservations simultanées passent donc l'une après l'autre.
3. Compte les places. S'il en manque **pour tout le groupe** : `BDT_BUS_FULL` avec le nombre de places restantes, et rien n'est écrit.
4. Relit le tarif et les points en base, contrôle le quota de 5 et les doublons.
5. Crée la réservation, met en file la notification de l'admin, renvoie le code et le jeton.

### `admin_validate`, pas à pas
1. Verrouille les mêmes bus.
2. Déjà validée (double appui, ou deux admins en même temps) : répond « déjà validée », sans second message à l'étudiant.
3. Annulée ou refusée : `BDT_NOT_VALIDABLE`.
4. Revérifie que la capacité suffit. Pour une réservation en attente, la place est déjà comptée : c'est toujours le cas. Pour une réservation **expirée**, il peut manquer des places : `BDT_BUS_FULL` avec le nombre restant, et rien n'est écrit.
5. Expirée seulement : revérifie aussi le quota et les doublons, car l'étudiant a pu refaire une réservation entre-temps. Sans ce contrôle, il occuperait deux places.
6. Passe les passagers à `confirmed`, remplit `paid_amount`, met en file la notification, envoie le signal Realtime.

Par défaut, « Valider » porte sur toute la réservation. `passenger_ids` permet d'en valider une partie (menu « … »), par exemple si l'argent reçu ne couvre que 2 passagers sur 3, ou s'il ne reste que 2 places pour un groupe expiré.

### Système (`service_role`, Edge Functions et `pg_cron` seulement)
| Fonction | Rôle |
|---|---|
| `system_notify_expired()` | prévient une fois les étudiants dont la réservation a expiré ; ne change aucun statut |
| `system_has_due_messages()` | y a-t-il un message à envoyer ? |
| `system_claim_messages(channel, limit)` | prend des messages pour les envoyer, avec leurs destinataires |
| `system_finish_message(id, ok, …)` | note le résultat : envoyé, à réessayer (3 essais), échoué |
| `system_purge()` | ménage de la nuit |
| `system_setup_push(url, keys?)` | garde l'adresse de la fonction et ses clés dans Vault ; les premières clés l'emportent |
| `system_code_recipient(session, booking_id, code)` | numéro à qui envoyer ce code, une seule fois |
| `system_recover_code(phone, ip)`, `system_apply_code(booking_ids, code)` | code perdu : prépare un nouveau code, puis l'applique une fois envoyé |

L'import est écrit en phase 7.

### Deux règles pour toute fonction qui écrit
1. **Toujours verrouiller dans le même ordre** : la réservation, puis les bus du départ dans l'ordre de leurs identifiants (`private.lock_booking`). Deux actions simultanées passent l'une après l'autre, sans jamais se bloquer mutuellement.
2. **Lire l'heure après le verrou** (`clock_timestamp()`), voir V1.5.

## V1.7 Sécurité sans serveur

La clé publique est visible par tout le monde : **n'importe qui peut appeler les RPC avec un script**. Chaque fonction part de ce principe.

**Erreurs et compteurs.** Quand une fonction SQL lève une erreur, Postgres annule tout, y compris le compteur d'essais : un robot pourrait alors tester des codes sans limite. Les fonctions `passenger_*` ne lèvent donc pas d'erreur vers l'extérieur :

```sql
-- 1. compter l'essai (conservé quoi qu'il arrive)
if not private.hit_rate_limit(...) then return '{"ok": false, "code": "BDT_RATE_LIMITED"}'; end if;
-- 2. faire le travail dans un sous-bloc : en cas d'erreur, seul ce bloc est annulé
begin
  return private.do_reserve(payload);          -- { ok: true, ... }
exception when raise_exception then
  return jsonb_build_object('ok', false, 'code', sqlerrm, ...);
end;
```

**Limites de débit** (clés hachées avec un sel stocké dans Vault) :

| Action | Par IP | Par numéro ou réservation |
|---|---|---|
| Réserver | 30 / 10 min | 10 / heure par numéro |
| Se connecter à « Mes billets » | 60 / 15 min | 6 / 15 min par numéro |
| Indices de paiement, annulation | — | 20 / 10 min par réservation |
| Code oublié | 10 / heure | 1 / 5 min et 3 / jour par numéro |

- Les limites par IP sont plus larges que dans l'ancien plan (5 réservations / 10 min) : le Wi-Fi du campus et les opérateurs mobiles donnent la **même IP** à beaucoup d'étudiants.
- L'IP est lue dans `cf-connecting-ip`, à défaut dans la **dernière** valeur de `x-forwarded-for`. La première valeur peut être falsifiée par l'appelant. Vérifié en ligne en phase 3 : Cloudflare refuse (403) une requête qui fournit elle-même `cf-connecting-ip`, et les autres en-têtes truqués ne changent pas l'adresse comptée.

**Risque accepté : les fausses réservations.** Une demande bloque des places pendant 4 h sans aucun paiement. Quelqu'un de malveillant peut donc remplir un bus de 60 places avec 12 demandes de 5 passagers sous de faux numéros, et aucune limite par IP ne l'empêche sans bloquer aussi le campus. Réponses prévues :
1. l'organisateur reçoit une notification à chaque réservation et voit l'abus tout de suite ;
2. « Refuser » accepte plusieurs réservations à la fois et libère les places aussitôt ;
3. le délai se raccourcit dans les réglages ;
4. si l'abus se répète, on ajoutera un contrôle anti-robot (Cloudflare Turnstile) devant la réservation.

**Session passager.** Jeton de 32 octets aléatoires, stocké en SHA-256, valable 12 h. Régénérer un code ferme les sessions de la réservation. Réserver en étant déjà connecté ajoute la réservation à la session en cours.

**Réseau instable.** Si la réponse d'une réservation se perd, l'étudiant n'a pas son code et une nouvelle tentative serait refusée comme doublon. Le navigateur envoie donc un `request_id` unique : renvoyer la même demande rend la même réservation, avec un code neuf, sans bloquer d'autres places.

**Autres protections**
- Honeypot vérifié dans la RPC. Tarif, points, quota, doublons et places relus en base.
- En-têtes dans `vercel.json` : CSP limitée à Supabase, caméra autorisée pour notre site seulement, `frame-ancestors 'none'`.
- Fonction appelée par la base (`notifications`, action « envoyer ») : ouverte, car elle ne reçoit rien et ne fait partir que des messages déjà en file, une seule fois chacun.
- `service_role` : uniquement dans les Edge Functions, et sur l'ordinateur pour le projet de **test**.
- Les fichiers `.env.local` et `.env.test` changent de noms de variables (`NEXT_PUBLIC_…` → `VITE_…`).

**Administrateurs**
- Supabase Auth, inscriptions fermées. Le compte est créé dans le tableau de bord Supabase, puis `supabase/scripts/create-admin.sql`, collé dans l'éditeur SQL, lui donne le rôle `owner` ou `agent`. La clé `service_role` de production ne passe donc jamais par l'ordinateur.
- Inactivité : avertissement à 13 min, déconnexion à 15 min, y compris au retour dans l'application. **Limite à connaître** : sans serveur, ce contrôle est fait par le navigateur. Supabase peut aussi l'imposer côté serveur, mais seulement avec le plan Pro.

## V1.8 Parcours

### Accueil
- Liste des départs : « Ziguinchor → Dakar · samedi 2 janvier à 18 h », embarquement, arrêts et tarifs, places disponibles. La liste est relue toutes les 30 s.
- **Bus complet** : le bouton devient « Complet » et est désactivé. Il redevient actif si des places se libèrent.
- Sous la liste, un encadré : « **Aucun départ ne vous convient ? Contactez l'organisateur** », avec les boutons Appeler et WhatsApp. La demande d'un nouveau voyage se fait hors application ; l'organisateur crée ensuite le voyage dans l'admin.

### Réservation et paiement
1. **Voyage** : rappel du départ choisi.
2. **Passagers** : 1 à 5, sans dépasser les places disponibles ; arrêt et point d'embarquement pour chacun.
3. **Récapitulatif et conditions**, puis le bouton « **Réserver et payer** ». La réservation est créée et les places sont bloquées.
4. **Paiement** : l'écran affiche le **code**, puis ouvre directement le **lien de paiement de cette caravane**. Il contient :
   - le montant : 1 500 F × passagers, avec « Copier le montant » ;
   - « Place gardée jusqu'à 22 h 15 » ;
   - un bouton « Payer avec Wave », pour rouvrir le lien ;
   - les numéros Orange Money et Mixx en alternative ;
   - « Numéro qui a payé » (prérempli) et « Référence », facultatifs.

La réservation est « En attente de validation » **dès l'appui sur « Réserver et payer »**. Que l'étudiant paie ou revienne sans payer, rien ne change dans l'application : c'est l'organisateur qui regarde son compte Wave, puis valide. Sans validation au bout de 4 h, la réservation expire toute seule et la place se libère.

Deux précautions sur cet écran :
- **L'application n'ajoute pas le montant au lien** : l'étudiant le saisit dans Wave, d'où « Copier le montant ». Certains navigateurs bloquent aussi une ouverture automatique ; le bouton reste donc toujours visible.
- **Le code ne doit pas se perdre** pendant le passage dans Wave. Il est gardé sur l'appareil et réaffiché au retour, jusqu'à « J'ai noté mon code ».

### Mes billets
- En attente : heure limite, montant, moyens de paiement, indices facultatifs, « **Annuler ma demande** ». La confirmation prévient : « Si vous avez déjà payé, n'annulez pas : contactez l'organisateur. »
- Expirée : « Votre réservation a expiré faute de validation. Si vous avez payé, contactez l'organisateur. », avec Appeler et WhatsApp.
- Validée : un billet QR par passager, avec tarif, acompte versé et **reste à payer le jour du départ**.

### Adresses et écrans (phase 4)

| Adresse | Écran |
|---|---|
| `/reserver/:ref` | étape 2, les passagers ; `?etape=resume` : étape 3. L'étape est dans l'adresse pour que le bouton « retour » du téléphone revienne aux passagers. |
| `/paiement/:id` | étape 4. Une vraie page, pas une étape de l'assistant : elle se rouvre après le passage dans Wave, depuis « Mes billets » ou depuis le rappel de l'accueil. |
| `/mes-billets` | connexion, billets, demandes en attente, historique |

- Les fiches en cours de saisie restent **en mémoire seulement** : aucun nom n'est gardé sur l'appareil avant la réservation.
- Pages de réservation et fiche d'un départ : sur un téléphone, une barre fixe en bas porte le montant et l'action. Elle remplace le menu du bas.
- Un message d'erreur est toujours **amené sous les yeux** : champ oublié, conditions non cochées, refus de la base.

### Organisateur
- **Créer une caravane** : bus, sens, date et heure, capacité, arrêts et tarifs, et le **lien de paiement**. Le formulaire propose le lien de la dernière caravane créée, modifiable. On peut enregistrer un brouillon sans lien, mais pas le publier.
- Changer le lien d'un voyage vaut tout de suite pour les étudiants en attente : ils voient le nouveau lien dans « Mes billets ».
- **« À valider »**, deux onglets :
  - *En attente* : celles qui expirent le plus tôt en premier, avec le temps restant. Le compteur porte sur cet onglet et est relu toutes les 30 s.
  - *Expirées* : encore validables, avec les places restantes du bus. Affichées jusqu'au lendemain du départ.
- Chaque carte montre le nom, le numéro qui a payé, le montant attendu, le moyen et la référence éventuelle. Bouton principal « **Valider** » ; « Refuser » et « Valider une partie » sont dans le menu « … ».
- Si une référence figure déjà sur une autre réservation, la carte affiche un simple avertissement. Rien n'est bloqué.
- **Expirée, payée, et bus plein** : l'organisateur transfère le passager dans un autre bus puis valide, ou rend l'acompte et refuse avec ce motif.
- **Scan** : caméra → réponse (valide, déjà à bord, autre bus, non validé, annulé, inconnu) et « Reste à encaisser » → « Faire monter ».
- **Export Excel** : colonne « Reste à encaisser », total par bus, version chauffeur sans montants, liste imprimable.

### Écrans de l'organisateur (phase 5)

| Adresse | Écran |
|---|---|
| `/admin` | « À valider » ; `?onglet=expirees`. La connexion s'affiche à la place de la page demandée tant qu'on n'est pas connecté. |
| `/admin/voyages` | à venir, passés, corbeille |
| `/admin/voyages/nouveau` | créer ; `?copie=<id>` reprend la date, le lien, les arrêts et les tarifs d'un autre bus (« Ajouter un bus ») |
| `/admin/voyages/:id` | places, montants, passagers ; `/modifier`, `/liste` (impression et Excel) |
| `/admin/passagers` | recherche dans tous les voyages ; `?passager=<id>` ouvre la fiche |
| `/admin/scanner` | contrôle des billets ; `?voyage=<id>` choisit le bus |
| `/admin/reglages` | `/notifications` (toute l'équipe), `/contacts`, `/paiement`, `/responsable`, `/textes`, `/journal` |

- Ajouter un réglage au site : une ligne dans `src/lib/domain/settings-form.ts`.
- Le maximum de places par réservataire (5) n'est pas modifiable dans les réglages : ce nombre figure aussi dans des messages.
- Excel et impression : sur le site seulement, pas encore dans l'application Android.

### Textes
Phrase commune à toutes les pages : « L'acompte de 1 500 F par passager confirme votre place après validation. Le reste est payé le jour du départ auprès de l'organisateur. L'acompte n'est pas remboursable en cas de désistement. » Les 13 conditions sont revues (acompte, délai de 4 h, reste à payer, report, annulation, arrêt dépassé) et passent en version `BDT-13-v4`.

## V1.9 Notifications et tâches planifiées

Réalisé en phase 6. Mise en service : [NOTIFICATIONS.md](NOTIFICATIONS.md).

```
passenger_reserve, admin_validate, admin_refuse, expiration
   ├─► signal Realtime « booking:<id> » ──► « Mes billets » se relit
   └─► file ──pg_net──► fonction « notifications » ──┬─► Web Push ──► appareils de l'équipe, téléphone de l'étudiant
                                                     └─► Meta ──► WhatsApp (code, validation), si configuré
```

| Événement | Destinataire | Message | Au toucher |
|---|---|---|---|
| Nouvelle réservation | admins actifs | « 2 passagers · 3 000 F · Bus 1 · 2 janvier » | « À valider » |
| Validation | étudiant | « Votre réservation est validée ! Votre billet est prêt. » | « Mes billets » |
| Expiration | étudiant | « Votre réservation a expiré faute de validation. Si vous avez payé, contactez l'organisateur. » | « Mes billets » |
| Refus | étudiant | « Votre réservation a été refusée. » (motif sur le site) | « Mes billets » |

Aucun message ne contient de nom, de téléphone ni de code : une notification s'affiche sur un écran verrouillé.

- **Web Push plutôt que Firebase** (écart avec le plan). La norme suffit pour Chrome, Edge, Firefox et Safari : aucun compte Google, aucune clé à copier, aucune bibliothèque dans le site. La fonction crée ses clés au premier appel et les garde dans Vault. Le chiffrement (RFC 8291, 8292) est écrit dans `_shared/webpush.ts` et testé avec l'exemple de la norme. Firebase ne servira qu'à l'application Android (phase 7).
- **Une seule fonction**, `notifications`, au lieu de trois (`send-push`, `send-whatsapp`, `recover-code`). « Envoyer la file » est ouverte à tous, sans secret partagé : elle ne reçoit rien et un message ne part qu'une fois. L'appeler trop souvent ne donne rien.
- **Appareils acceptés** : l'adresse d'un appareil doit appartenir à un service connu (Google, Mozilla, Apple, Microsoft). Sinon, n'importe qui pourrait faire appeler une adresse de son choix par notre fonction.
- **Équipe** : la déconnexion automatique après 15 min ne coupe pas les notifications, sinon l'organisateur ne serait jamais prévenu. « Se déconnecter » les coupe, et un compte désactivé ne reçoit plus rien.
- **Étudiant** : un téléphone est lié à la **réservation**, pas à la session : le message arrive même si la session est terminée. « Se déconnecter » le retire.
- **Realtime** : le canal est public, mais le message est vide. Il dit seulement « relis tes fiches », ce qui demande la session. Repli : relecture toutes les 30 s. Le canal n'est ouvert que sur « Paiement » et « Mes billets ».
- **WhatsApp** : sans configuration, rien n'est mis en file et les options sont masquées.
- **Le code n'est jamais écrit dans la file.** Après une réservation, le site appelle la fonction avec la session et le code ; la base vérifie le code, et il ne part qu'une fois, au numéro du réservataire.
- **Code perdu** : réponse toujours identique, envoyée avant le message, que le numéro existe ou non. L'ancien code n'est remplacé qu'une fois le message accepté par WhatsApp.

**Hors connexion** (`public/sw.js`, écrit à la main plutôt qu'avec `vite-plugin-pwa`). Le site est gardé sur le téléphone dès la première visite, « Mes billets » compris : page d'abord demandée au réseau, copie si rien ne vient en 4 secondes ; fichiers `/assets/` pris dans la copie, leur nom change à chaque version. Les réponses de Supabase n'y passent pas.

| Tâche | Où | Fréquence |
|---|---|---|
| `bdt-expirations` : un message par réservation expirée, une seule fois | `pg_cron`, SQL seul | chaque minute |
| `bdt-envois` : réveille la fonction **seulement si** la file n'est pas vide | `pg_cron` et `pg_net` | chaque minute, 3 essais |
| `bdt-menage` : compteurs, sessions expirées, vieux messages | `pg_cron`, SQL seul | chaque nuit à 3 h 15 |
| Vérifier que la base, les notifications et le site répondent ; garder Supabase actif | GitHub Actions (`veille.yml`) | une fois par jour |

Si `pg_cron` s'arrête, les places se libèrent quand même : seul le message d'expiration serait en retard.

La tâche quotidienne passe chez **GitHub Actions** car le site Vercel n'a plus de routes serveur. Dans un dépôt **public**, GitHub désactive les tâches planifiées après 60 jours sans activité.

### Contrôle des billets et billet en image

- **`/admin/scanner`** : le bus dont le départ est le plus proche est proposé. La caméra lit le QR code (`qr`, 17 Ko, au lieu de `@zxing/browser`), la base répond, et l'agent appuie sur « Faire monter ». Un reste à encaisser s'affiche en grand sans bloquer. Le billet qui vient d'être traité est ignoré 5 secondes.
- Billet illisible : « Noter la montée dans le bus » sur la fiche du passager, à 24 h du départ au plus.
- Le contrôle demande du réseau. Sans réseau : la liste imprimée ou le fichier Excel.
- **Billet en image** (`lib/ticket-image.ts`) : dessiné sur l'appareil, même sans réseau, à partir du même contenu que l'écran (`domain/ticket.ts`). « Enregistrer » le met dans les téléchargements, « Envoyer » ouvre le menu de partage du téléphone. L'organisateur a le même bouton sur la fiche d'un passager validé.

## V1.10 Application Android (Capacitor)

- `webDir: 'dist'`, **pas de `server.url`** : l'application s'ouvre même sans réseau.
- `appId` : `sn.boromdaroutravel.app`, nom « BD Travel ». L'identifiant ne peut **plus changer** après la première publication.
- `android:debug` se construit avec le projet de **test**, `android:apk` et `android:aab` avec la **production** (`vite build --mode development` ou `production`).
- `versionCode` et `versionName` sont lus dans `package.json` et augmentés par un script à chaque publication.
- **Signature** : `keystore.properties` et le fichier `.jks` sont ignorés par Git et sauvegardés à deux endroits.
- **Liens externes** : de simples liens. Capacitor laisse Android ouvrir Wave, WhatsApp ou le téléphone (à vérifier sur un vrai téléphone en phase 7). Si l'application visée n'est pas installée, Android ouvre le navigateur ; on affiche donc toujours aussi le numéro à copier.
- **Notifications** (phase 7) : `@capacitor/push-notifications` et Firebase, avec la même table d'appareils (`platform = 'android'`). Chaque message porte la page à ouvrir (`/admin`, `/mes-billets`). L'autorisation est demandée au bon moment, après la première réservation ou depuis les réglages de l'admin, jamais au démarrage.
- **Billet en image** (phase 7) : « Enregistrer ou envoyer » demande les modules `filesystem` et `share` ; le bouton est masqué d'ici là. L'autorisation de la caméra, pour le scan, est déjà déclarée.
- **Hors connexion** : les dernières fiches sont gardées par `storage.ts`, avec « dernière mise à jour à … ». Le billet et son QR restent visibles même si la session a expiré. « Se déconnecter » efface tout.
- **Liens profonds** : `public/.well-known/assetlinks.json` avec l'empreinte de notre clé **et** celle de Google Play, qui signe de nouveau l'application.

**À installer sur l'ordinateur** (constaté : Node 22.14, JDK 17, SDK Android 34 à 36). Seul le JDK manque, et seulement pour la phase 7 :

| Outil | Version | Pour |
|---|---|---|
| Node.js | 22.13 ou plus récent | déjà installé |
| JDK | 21 | compilation Android, phase 7 |
| SDK Android | plateforme 36 | déjà installé |

**Pourquoi Capacitor 8 et React Router 7 ?** Les versions 9 et 8 demandent un Node plus récent que celui installé, et Capacitor 9 demande aussi le SDK 37. Capacitor 8 accepte en plus Android 7. Le passage à Capacitor 9 se fera quand Google Play demandera le SDK 37.

**Play Store** : prévoir une page « Confidentialité » (obligatoire) et, pour un compte personnel récent, une phase de test fermé avant la mise en ligne. Conditions exactes à vérifier au moment de publier.

## V1.11 Variables, secrets et hébergement

| Où | Quoi |
|---|---|
| Front (`VITE_…`, publics) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SITE_URL` |
| Base, dans chaque voyage | lien de paiement (Wave), saisi par l'organisateur |
| Vault (lu par la base) | sel de limitation de débit, adresse de la fonction « notifications » et ses clés d'envoi (créées toutes seules) |
| Secrets Supabase (Edge Functions) | `WAVE_API_KEY`, `WAVE_WEBHOOK_SECRET`, `SITE_URL` ; facultatifs : `WA_TOKEN`, `WA_PHONE_ID`, `WA_VERSION`, `WA_CODE_TEMPLATE`, `WA_VALIDATION_TEMPLATE`, `WA_LANGUAGE` ; en phase 7 : `FIREBASE_SERVICE_ACCOUNT` |
| `.env.local` (ordinateur) | les variables publiques seulement |
| `.env.test` (ordinateur, projet de test) | les variables publiques + clé `service_role` de **test** + `SUPABASE_TEST_PROJECT_REF` |

- **Vercel** : site statique, `vercel.json` réécrit les routes vers `index.html` et redirige les anciens liens. La région `cdg1` n'a plus d'effet, puisqu'aucun code ne s'exécute chez Vercel. **Vercel Pro reste obligatoire** pour un usage commercial.
- **Supabase** : la base `boromdaroutravel` (`eu-west-1`, Irlande) servait aux essais. Elle est **la vraie base depuis le 25 décembre 2026**, sur décision de l'organisateur ; ce choix remplace les « deux projets » du §14.1 bis. Une base de tests se crée seulement si besoin. Garde-fou : `VRAIE_BASE` dans `env-schema.ts`, que les tests en ligne et les voyages de démonstration refusent. Le plan gratuit met le projet en pause après 7 jours d'inactivité ; **Pro recommandé**.
- **Sauvegardes** : le plan gratuit n'en fait pas, et la ligne de commande demande un accès que l'organisateur n'a pas toujours. Le responsable télécharge donc lui-même un fichier (`admin_backup`, noté au journal). `private.restore_backup` remet ce qui manque sans écraser le reste. Mode d'emploi : `docs/SAUVEGARDES.md`.
- **Play Store** : 25 $ une fois, compte au nom de l'organisateur.

## V1.12 Tests

| Commande | Portée |
|---|---|
| `npm test` | règles pures (`domain`) et fonctions SQL dans PGlite, un Postgres embarqué : ni réseau ni Docker |
| `npm run test:db` | projet Supabase de **test** : réservations simultanées, droits réels, en-tête IP, session |
| `npm run test:e2e` | Playwright, sur téléphone et ordinateur : parcours de l'étudiant et largeurs d'écran, avec un faux Supabase (`tests/e2e/faux-supabase.ts`) : rien n'est écrit dans la base |

PGlite est conservé : il teste chaque règle SQL en local, sans dépendre de la connexion. Le projet en ligne sert à ce qu'il ne sait pas faire, comme deux connexions en même temps.

**Cas principaux du nouveau parcours**

| # | Situation de départ | Action | Résultat attendu | Où |
|---|---|---|---|---|
| 1 | bus de 3, 2 places prises | réserver pour 2 | `BDT_BUS_FULL`, `free_seats = 1`, rien n'est créé | `sql` |
| 2 | bus de 3, 3 places prises | réserver pour 1 | `BDT_BUS_FULL`, `free_seats = 0` | `sql` |
| 3 | bus de 2 rempli par une demande en attente | dépasser `expires_at` | 2 places disponibles sans aucune écriture ; une nouvelle réservation réussit | `sql` |
| 4 | réservation expirée, places restantes | valider | « Acompte validé », places décomptées | `sql` |
| 5 | réservation expirée, bus rempli entre-temps | valider | `BDT_BUS_FULL`, statut toujours « Expirée » | `sql` |
| 6 | groupe de 3 expiré, 2 places restantes | valider tout, puis 2 passagers | refus, puis succès pour 2 | `sql` |
| 7 | expirée, mais l'étudiant a réservé de nouveau | valider l'ancienne | `BDT_DUPLICATE_PASSENGER` | `sql` |
| 8 | réservation en attente | l'étudiant annule | « Annulée », places libérées, nouvelle réservation possible | `sql` |
| 9 | réservation validée | l'étudiant annule | refusé, billet intact | `sql` |
| 10 | réservation annulée ou refusée | valider | `BDT_NOT_VALIDABLE` | `sql` |
| 11 | **une seule place** | deux réservations simultanées | une seule réussit, l'autre reçoit `BDT_BUS_FULL` | `db` |
| 12 | expirée, une seule place | valider et réserver en même temps | une seule des deux réussit | `db` |
| 13 | réservation en attente | deux admins valident en même temps | une validation, une seule notification | `db` |
| 14 | départ dans 2 h, délai de 4 h | réserver | `expires_at` = heure de départ | `sql` |
| 15 | délai passé de 4 h à 2 h dans les réglages | réserver | nouvelle réservation à 2 h, anciennes inchangées | `sql` |
| 16 | réservation expirée | lancer la tâche deux fois | une seule notification d'expiration, statut non modifié | `sql` |
| 17 | nouvelle réservation | — | un message pour les admins, sans nom ni téléphone | `sql` |

**Autres cas**

| Thème | Cas |
|---|---|
| Réservation | 1 à 5 passagers, conditions, accord collectif, honeypot, tarif relu, points de Dakar et de Mbour, même `request_id` envoyé deux fois |
| Quota et doublons | 5 au plus par départ ; doublon refusé ; expirée, refusée et annulée ne comptent plus |
| Indices de paiement | facultatifs ; même référence sur deux réservations acceptée, avec avertissement |
| Capacité | ne descend pas sous les places occupées |
| Lien de paiement | obligatoire pour publier, `https://` seulement ; absent des lectures publiques ; renvoyé après la réservation ; chaque caravane a le sien |
| Reste à payer | selon l'arrêt, après transfert, total par bus, passager importé déjà soldé |
| Transfert | places des deux bus, même sens, bus plein refusé, expirée transférée puis validée |
| Embarquement | une seule fois ; QR inconnu, autre bus, non validé |
| Session | jeton valide, expiré ; mauvais code **compté** par la limite ; ancien code refusé après régénération |
| Sécurité | `anon` ne lit aucun nom ni téléphone et n'appelle aucune RPC admin ; un étudiant n'annule pas la réservation d'un autre ; l'agent est bloqué sur les actions de l'owner |
| Dates | « Vendredi 1er janvier 2027 », fuseau `Africa/Dakar` |

Supprimés : sièges, priorité de paiement, solde, compte à rebours de 5 min, notes, liste d'attente, déclaration de paiement, unicité de la référence.

**Où trouver chaque cas** (`tests/`)

| Fichier | Contenu |
|---|---|
| `sql/reserver` | places, heure limite, contrôles, quota, doublons, limites d'essais, message à l'organisateur (cas 1, 2, 3, 14, 15, 17) |
| `sql/mes-billets` | connexion, session, indices de paiement, annulation (8, 9) |
| `sql/valider` | valider, refuser, annuler, rembourser, retirer une validation (4, 5, 6, 7, 10) |
| `sql/passagers` | transfert, correction, scan, embarquement, reste à encaisser |
| `sql/voyages` | création, publication, arrêts, points, corbeille, réglages |
| `sql/systeme` | expiration signalée (16), file des messages, purge |
| `sql/parite` | mêmes règles en SQL et en TypeScript |
| `sql/securite`, `sql/schema`, `sql/lecture-publique` | droits, contraintes, lectures publiques |
| `db/concurrence` | cas 11, 12, 13 et parcours complet, en ligne |
| `db/connexion` | droits à travers la vraie API, en ligne |
| `e2e/accueil` | départs, filtre, bus complet, panne de réseau, adresses |
| `e2e/reserver` | de l'accueil au billet, erreurs de saisie, refus, renvoi d'une demande, connexion, hors connexion, annulation |
| `sql/notifications`, `unit/webpush` | de la réservation à la notification déchiffrée sur un faux téléphone ; code envoyé, code perdu, limites |
| `unit/boarding` | bus proposé au contrôle, réponses, contenu du billet |
| `e2e/scanner` | fausse caméra qui montre un vrai QR code : monter, refus, montée notée sur la fiche |
| `e2e/billet` | image enregistrée dont le QR code se relit, envoi, site rouvert sans réseau |
| `e2e/notifications` | activation, déconnexion, signal en direct, code par WhatsApp |
| `e2e/largeurs` | aucune page ne déborde à 320, 360, 390, 430, 768, 1024 et 1440 px, fenêtres et messages d'erreur compris |

Vérifié à la main en phase 3, avec quatre connexions directes à la base au même instant pour une seule place : un seul inscrit avec le verrou des voyages, trois si on le retire. Les tests en ligne partent d'une seule adresse IP et ne peuvent pas reproduire tout à fait ce cas (voir l'en-tête de `db/concurrence`).

`tests/payload.ts` construit les demandes avec **le vrai schéma du formulaire** : si le site et la base ne sont plus d'accord, les tests échouent.

## V1.13 Import des anciennes données

Le script lit l'export comme prévu au §15, avec ces correspondances :

| Ancien | Nouveau |
|---|---|
| au moins 1 500 F versés, avec place | `confirmed`, `paid_amount` = **total réellement versé** |
| paiement signalé, pas encore vérifié | `pending`, avec un délai complet à partir de l'import |
| versé mais sans place, liste d'attente, non payé | `pending` déjà expiré : visible dans l'onglet « Expirées » |
| annulé | `cancelled` |
| siège | `seat_no` |
| références des versements | `payment_reference` |

Le rapport liste à part les passagers « versé mais sans place » : l'organisateur leur propose un autre bus ou leur rend l'argent.

Les anciens codes et les anciens QR restent valables. Pour la production, le script produit un fichier SQL à coller dans l'éditeur Supabase, puis à supprimer : aucune clé secrète n'est demandée.

## V1.14 Phases

Arrêt à la fin de chaque phase : résumé, points à vérifier, commandes à lancer.

| Phase | Contenu |
|---|---|
| 1. Mise en place | commit de sauvegarde et étiquette `avant-vite`, suppression de Next.js, Vite, Tailwind, shadcn, React Router, TanStack Query, Capacitor, dossiers |
| 2. Base | nouvelles migrations, lien de paiement par caravane, lecture publique, données de démonstration, base en ligne recréée |
| 3. RPC | fonctions et tests (les 17 cas de V1.12 d'abord) |
| 4. Pages publiques | accueil et contact de l'organisateur, voyage, réservation et paiement Wave, Mes billets, information, conditions, guide. Présentation refaite (`DESIGN.md` §6) |
| 5. Admin | **terminée.** même présentation que les pages étudiant ; connexion, À valider (en attente et expirées), voyages, passagers, réglages, journal, export |
| 6. Notifications et scan | **terminée pour le site.** Signal en direct, notifications de l'équipe et des étudiants, expiration, WhatsApp, code perdu, scan, billet en image, site lisible sans réseau |
| 7. Livraison | APK signé avec ses notifications (Firebase) et l'enregistrement du billet, Vercel, import, sauvegardes, maintien en activité. **Fait** : mise en ligne sur Vercel, vraie base, sauvegardes, surveillance |

## V1.15 Ce qui reste valable de l'ancien plan

| Section | État |
|---|---|
| §4.5 itinéraires, §4.6 voyages (sauf sièges et échéances), §12 journal, §15.1 export, §15.3 bascule | **Valable** |
| §7.1 à 7.3 droits, RLS, Storage | **Valable**, sauf que `passenger_*` est désormais ouvert à `anon` |
| §8.2 format et hachage du code | **Valable** ; la session par cookie est remplacée par un jeton |
| §14.1 bis deux projets en ligne, sans Docker | Remplacé par V1.11 : une vraie base, et une base de tests seulement si besoin |
| §16 correction des bugs | **Valable** pour l'objectif ; les solutions liées aux sièges, au solde et à Next.js sont sans objet |
| §1, 2, 3, 5, 6, 9, 10, 11, 13, 17, 18, 19 | **Remplacés** par la v1 définitive |

Dans `DESIGN.md`, le plan des sièges (§1.2, §3.5) et le compte à rebours ne servent plus en v1. Le badge « Complet · liste d'attente » (§3.3) devient « Complet ». L'assistant (§3.4) passe à 4 étapes.

## V1.16 Décisions et points à confirmer

Accord donné le 24 décembre 2026 : les propositions 1 à 6 sont appliquées. Le point 7 reste à confirmer.

| # | Question | Proposition |
|---|---|---|
| 1 | Un étudiant a payé, sa réservation a expiré et le bus s'est rempli : que devient son acompte ? | Autre bus ou acompte rendu, au choix de l'étudiant. À écrire dans les conditions. |
| 2 | Le téléphone de l'organisateur est-il un Android ? | Peu importe : Android, ordinateur et iPhone sont tous couverts (V1.9). |
| 3 | Durée de connexion de l'admin **dans l'application** ? | 12 h (15 min sur le site) : sinon, il retape son mot de passe à presque chaque notification. Le verrouillage du téléphone protège déjà l'accès. |
| 4 | Durée de session de l'étudiant dans l'application ? | 30 jours (12 h sur le site), pour la même raison. |
| 5 | Notes (étoiles) et page « Apprendre à réserver » : supprimées ? | Oui, elles ne figurent plus dans le périmètre. |
| 6 | Le projet Supabase en ligne « boromdaroutravel » est-il bien le projet de **test**, et le seul à avoir reçu les migrations ? | Oui, confirmé : il a été vidé puis recréé en phase 2. Un second projet sera créé pour la production. |
| 7 | Identifiant `sn.boromdaroutravel.app` | À confirmer avec l'organisateur, avant la première publication. |
| 8 | Où se règle le lien de paiement ? | Dans chaque caravane, à sa création (décision du 24 décembre 2026). La variable `VITE_WAVE_PAYMENT_URL` est supprimée. |

---

# Ancien plan (Next.js, pour mémoire)

> Phase 1 (validée). Ce document fixe l'architecture cible avant toute ligne de code.
> Il s'appuie sur [AUDIT.md](AUDIT.md) (comportement de l'ancienne version) et [DESIGN.md](DESIGN.md) (identité visuelle).
> Le SQL ci-dessous est une **esquisse fidèle**. Il sera finalisé dans `supabase/migrations/` en Phase 2 (tables, RLS) et en Phase 3 (fonctions).
> Les écarts entre ce plan et ce qui a été réalisé sont listés en [§19](#19-écarts-de-réalisation).

---

## Sommaire

1. [Décisions validées](#1-décisions-validées)
2. [Vue d'ensemble](#2-vue-densemble)
3. [Arborescence du projet](#3-arborescence-du-projet)
4. [Schéma PostgreSQL](#4-schéma-postgresql)
5. [Statuts dérivés et calculs](#5-statuts-dérivés-et-calculs)
6. [Fonctions SQL (RPC)](#6-fonctions-sql-rpc)
7. [Sécurité : RLS, droits, rôles](#7-sécurité--rls-droits-rôles)
8. [Authentification](#8-authentification)
9. [Flux principaux](#9-flux-principaux)
10. [Paiements : modèle extensible (admin et fournisseur)](#10-paiements--modèle-extensible-admin-et-fournisseur)
11. [Tâches planifiées, WhatsApp, temps réel](#11-tâches-planifiées-whatsapp-temps-réel)
12. [Journal d'audit et restauration](#12-journal-daudit-et-restauration)
13. [Secrets et variables d'environnement](#13-secrets-et-variables-denvironnement)
14. [Stratégie de tests](#14-stratégie-de-tests)
15. [Migration des données existantes](#15-migration-des-données-existantes)
16. [Correction des bugs et failles de l'audit](#16-correction-des-bugs-et-failles-de-laudit)
17. [Périmètre v1 / v2 et découpage des phases](#17-périmètre-v1--v2-et-découpage-des-phases)
18. [Décisions prises](#18-décisions-prises)
19. [Écarts de réalisation](#19-écarts-de-réalisation)

---

## 1. Décisions validées

| Sujet | Décision |
|---|---|
| Nom | « BOROM DAROU TRAVEL » partout, **modifiable dans les réglages** (`brand_name`). |
| Délai de 5 min | Règle inchangée : **aucun siège bloqué avant un paiement vérifié** ; **le premier versement vérifié est prioritaire**. L'interface l'explique à chaque étape (voir §9.1). |
| Alertes WhatsApp admin | **Envoi automatique** si WhatsApp est activé ; relance manuelle des échecs ; numéro de l'admin dans les réglages. |
| Résumé quotidien | Optionnel, **v2** : une tâche planifiée enverra un résumé WhatsApp chaque soir. Journal d'audit enregistré dès la v1 (lecture seule), restauration en v2. |
| Contacts et identité | Identité du responsable, téléphone, groupe WhatsApp, lien Maps → **réglages**. Lien Wave, URL du site → **variables d'environnement**. Photo → **Supabase Storage**. |
| Données existantes | `scripts/import-legacy.ts` + procédure d'export documentée (§15). |
| Paiement | Vérification par l'admin **ou** par webhook d'un fournisseur (Phase 8, optionnelle). Le modèle est prévu dès maintenant (§10). |
| Échéances | Colonnes `deposit_deadline` et `balance_deadline` par voyage, **défaut : départ − 1 h**. |
| Sièges et points | Sièges **bloquables** par l'admin ; points d'embarquement **éditables**. |
| Tests | Tous les cas de `test.mjs` et `verify.mjs` sont portés en Vitest (§14.3). |
| Ancien code | Non modifié ; déplacé dans `legacy/` au début de la Phase 2. |
| Référence de paiement | **Unique tous moyens confondus** (sans tenir compte de la casse), hors paiements annulés. |
| Rôles | L'agent **ne peut pas** annuler une réservation (owner seulement). |
| Code confidentiel | Format `XXXX-XXXX`. « Code oublié » génère un nouveau code. |
| Régions | Supabase `eu-west-3` (Paris), Vercel `cdg1` (Paris). |
| Supabase | Deux projets **en ligne** (test et production), **sans Docker** (§14.1 bis). |
| Tâches planifiées | `pg_cron` n'appelle `/api/cron/dispatch` **que s'il y a des messages à envoyer** (vérifié en SQL). |
| Hébergement | Vercel Pro obligatoire pour un usage commercial ; Supabase Pro recommandé en production ; tâche quotidienne de maintien en activité (§13 bis). |
| Périmètre | v1 livrée rapidement ; annulation d'action du journal, historique à une date, résumé quotidien et Phase 8 reportés en v2 (§17). |

---

## 2. Vue d'ensemble

```
 Téléphone du passager                       Ordinateur ou téléphone de l'admin
        │                                              │
        ▼                                              ▼
┌──────────────────────── Vercel (région cdg1, Paris) ────────────────────────┐
│ Next.js 16 App Router (TypeScript strict, Tailwind 4, shadcn/ui)            │
│                                                                             │
│  Pages publiques (Server Components)     Back-office /administration        │
│  Server Actions publiques ───────┐       Server Actions admin ──────┐       │
│   • validation Zod               │        • session Supabase (JWT)  │       │
│   • limitation de débit          │        • validation Zod          │       │
│   • cookie de session passager   │                                  │       │
│        │ clé service_role         │               │ JWT de l'admin   │       │
│  Routes : /api/cron/* (secret) · /api/webhooks/payments/* (Phase 8)         │
│           /administration/.../export (xlsx, csv)                            │
└────────┼─────────────────────────────────────────────┼──────────────────────┘
         ▼                                             ▼
┌──────────────────── Supabase (région eu-west-3, Paris) ─────────────────────┐
│ PostgreSQL : tables normalisées + RLS partout                               │
│   • fonctions RPC « security definer » = SEUL chemin d'écriture             │
│   • verrous FOR UPDATE par voyage + contraintes d'unicité                   │
│   • déclencheurs : journal d'audit, diffusion Realtime                      │
│ Auth (e-mail + mot de passe, inscriptions fermées) · Storage (photo)        │
│ Realtime (broadcast « trip:<id> », « booking:<id> »)                        │
│ pg_cron + pg_net → appelle /api/cron/* (envois WhatsApp, résumé, ménage)    │
└─────────────────────────────────────────────────────────────────────────────┘
         │
         ▼
  WhatsApp Cloud API (Meta) · [Phase 8] Wave Business / PayTech / PayDunya / CinetPay
```

### Principes
1. **La base est l'arbitre.** Toute règle qui protège l'intégrité est vérifiée **dans une fonction SQL transactionnelle** : places, siège, référence unique, montants, quotas, doublons. Le TypeScript (`lib/domain`) sert à l'affichage, au contrôle anticipé des formulaires et aux tests. Les deux implémentations sont confrontées dans les tests d'intégration (§14).
2. **Aucune écriture directe dans les tables.** Ni le public ni l'admin n'ont de droit `insert/update/delete`. Une action métier = une fonction RPC, journalisée.
3. **Aucune écriture pendant une lecture.** Expirations et suspensions sont **calculées** à partir de `now()` (§5) ; les tâches planifiées ne servent qu'aux notifications et au ménage.
4. **Le public ne touche jamais aux tables.** Il lit via 4 fonctions qui ne renvoient aucune donnée personnelle. Il écrit via le serveur Next (avec la clé `service_role`), après validation et limitation de débit.
5. **Dates en `timestamptz` (UTC)**, affichées en `Africa/Dakar` par une seule fonction utilitaire.
6. **Conventions de nommage** : identifiants du code et de la base en anglais explicite (`booker_phone`, `balance_deadline`). URL, interface, messages d'erreur et commentaires utiles en français.

### Choix techniques
| Besoin | Choix | Raison |
|---|---|---|
| Framework | Next.js 16 (App Router), React 19 | Demandé ; Server Components = pages légères |
| UI | Tailwind CSS 4 + shadcn/ui (Radix), lucide-react | Demandé ; composants accessibles (Dialog, Sheet, Select) |
| Validation | Zod | Schémas partagés entre client, serveur et tests |
| Base / Auth / Storage | Supabase (`@supabase/supabase-js`, `@supabase/ssr`) | Demandé |
| Dates | `Intl.DateTimeFormat` + `date-fns` | Fuseau fixe `Africa/Dakar`, pas besoin de bibliothèque de fuseaux |
| QR (génération) | `qrcode` (SVG côté serveur) | Léger, rien côté client |
| QR (lecture) | `@zxing/browser` chargé à la demande | Lecture par caméra en direct |
| Excel | `exceljs` (route serveur) | Rien à charger côté client |
| Session passager | cookie signé HMAC-SHA256 (`node:crypto`, voir §19) | Pas de compte passager |
| Tests | Vitest, Playwright | Demandé |
| Qualité | ESLint (config Next), Prettier, `tsc --noEmit` | Demandé |

---

## 3. Arborescence du projet

```
borom-darou-travel/
├─ legacy/                           # ancien code, intact (déplacé en Phase 2)
├─ app/
│  ├─ (public)/
│  │  ├─ layout.tsx                  # en-tête marine, nav basse mobile, pied à vagues
│  │  ├─ page.tsx                    # accueil + caravanes ouvertes
│  │  ├─ voyages/[tripId]/page.tsx   # fiche d'un voyage (lien de partage)
│  │  ├─ reserver/[tripId]/page.tsx  # assistant en 5 étapes
│  │  ├─ mes-billets/
│  │  │  ├─ page.tsx                 # connexion téléphone + code, liste des fiches
│  │  │  ├─ paiement/page.tsx        # instructions de paiement + déclaration
│  │  │  └─ billet/[passengerId]/page.tsx  # billet imprimable (A6)
│  │  ├─ informations/
│  │  │  ├─ page.tsx                 # responsable
│  │  │  ├─ engagements/page.tsx · avantages/page.tsx
│  │  │  ├─ conditions/page.tsx · notes/page.tsx
│  │  ├─ guide/page.tsx              # « Comment ça marche ? »
│  │  └─ entrainement/page.tsx       # « Apprendre à réserver » (simulation)
│  ├─ reservation/page.tsx           # compatibilité des anciens liens (?v=, ?tab=) → redirection
│  ├─ administration/
│  │  ├─ connexion/page.tsx · mot-de-passe/page.tsx
│  │  └─ (tableau)/
│  │     ├─ layout.tsx               # requireAdmin(), barre latérale, minuterie d'inactivité
│  │     ├─ page.tsx                 # aperçu : prochains départs, « À traiter »
│  │     ├─ a-traiter/page.tsx       # déclarations, sans place, attente, sièges à revoir
│  │     ├─ voyages/
│  │     │  ├─ page.tsx · nouveau/page.tsx · corbeille/page.tsx
│  │     │  └─ [tripId]/
│  │     │     ├─ page.tsx           # tableau de bord + passagers
│  │     │     ├─ modifier/page.tsx  # infos, échéances, arrêts, points
│  │     │     ├─ sieges/page.tsx    # plan, blocage, contrôle des billets (scan)
│  │     │     ├─ impression/page.tsx
│  │     │     └─ export/route.ts    # xlsx | csv | chauffeur
│  │     ├─ finances/page.tsx · notifications/page.tsx · rappels/page.tsx
│  │     ├─ journal/page.tsx         # audit + annulation d'une action
│  │     ├─ reglages/page.tsx        # réglages publics, privés, WhatsApp
│  │     └─ equipe/page.tsx          # comptes owner / agent
│  ├─ api/
│  │  ├─ cron/dispatch/route.ts      # envoi et relance de la file WhatsApp
│  │  ├─ cron/daily-summary/route.ts
│  │  ├─ cron/maintenance/route.ts   # suspensions à notifier, purge
│  │  └─ webhooks/payments/[provider]/route.ts   # Phase 8
│  ├─ layout.tsx · globals.css (thème) · manifest.ts (PWA) · icon.png · apple-icon.png
├─ components/
│  ├─ ui/                            # shadcn (générés)
│  ├─ brand/                         # Logo, Waves, Header, Footer, BottomNav
│  ├─ trips/                         # TripCard, SeatsGauge, FareTable, Deadlines
│  ├─ seats/                         # SeatMap, SeatLegend
│  ├─ booking/                       # Wizard, steps/*, StopPicker, PaymentSummary, SeatPolicyNotice
│  ├─ tickets/                       # TicketCard, BookingCodeCard, Countdown, BalanceDeadline
│  ├─ info/                          # ManagerCard, Commitments, Advantages, Conditions, Stars
│  └─ admin/                         # Sidebar, StatTiles, PassengerTable, PassengerSheet, ...
├─ lib/
│  ├─ domain/                        # TypeScript PUR, sans Next ni Supabase (Phase 3)
│  │  ├─ money.ts                    # formatage F CFA
│  │  ├─ time.ts                     # Africa/Dakar, longDate, échéances relatives
│  │  ├─ routes.ts                   # arrêts, tarifs par défaut, sens, points par défaut
│  │  ├─ boarding.ts                 # points valides, ordre de passage
│  │  ├─ seats.ts                    # plan, états, priorité, places libres
│  │  ├─ payments.ts                 # montants acceptés, acompte possible, solde
│  │  ├─ deadlines.ts                # délai 5 min, expiration, suspension, compte à rebours
│  │  ├─ status.ts                   # statut dérivé + libellés + couleurs
│  │  ├─ limits.ts                   # quota 5, doublons, identité
│  │  ├─ codes.ts                    # format et normalisation du code confidentiel
│  │  ├─ phone.ts                    # normalisation des numéros sénégalais
│  │  ├─ summary.ts                  # indicateurs, alertes de remplissage
│  │  └─ schemas/                    # schémas Zod (réservation, voyage, paiement…)
│  ├─ server/                        # code serveur uniquement (`import "server-only"`)
│  │  ├─ supabase/{admin,server,browser}.ts
│  │  ├─ auth.ts                     # requireAdmin(role)
│  │  ├─ passenger-session.ts        # cookie signé
│  │  ├─ rate-limit.ts
│  │  ├─ actions/{public,admin}/*.ts # Server Actions
│  │  ├─ whatsapp/{client,templates,dispatch}.ts
│  │  ├─ payments/providers/{types,wave,paytech,paydunya,cinetpay}.ts   # Phase 8
│  │  └─ export/{xlsx,csv}.ts
│  └─ content/                       # textes : 13 conditions, FAQ, guide, statuts
├─ supabase/
│  ├─ config.jsonc
│  ├─ migrations/                    # SQL versionné (§17)
│  └─ seed.sql                       # données FICTIVES de démonstration (projet de test seulement)
├─ scripts/
│  ├─ import-legacy.ts               # migration D1 → Supabase (§15)
│  ├─ legacy/upgrade.ts              # copie TypeScript de model.upgrade() (lecture seule)
│  └─ create-admin.ts                # premier compte owner
├─ tests/
│  ├─ unit/                          # Vitest, lib/domain (npm test)
│  ├─ sql/                           # Vitest + PGlite : fonctions SQL en local (npm test)
│  ├─ db/                            # Vitest + projet Supabase de test en ligne (npm run test:db)
│  └─ e2e/                           # Playwright (npm run test:e2e)
├─ public/                           # logo.webp, bus.webp, waves.svg, manager.webp, affiche.webp
├─ docs/  AUDIT.md · DESIGN.md · ARCHITECTURE.md · IMPORT.md
├─ proxy.ts                          # (ex-middleware) rafraîchit la session Supabase, inactivité admin
├─ .env.example · vercel.json · vitest.config.ts · playwright.config.ts
└─ README.md
```

---

## 4. Schéma PostgreSQL

### 4.1 Schémas Postgres
- `public` : tables métier et **fonctions RPC exposées** (PostgREST).
- `private` : fonctions internes et vues, **non exposées** (`is_admin()`, `passenger_status()`, `record_payment()`…).
- `audit` : journal.

### 4.2 Diagramme

```mermaid
erDiagram
  trips ||--o{ trip_stops : "arrêts + tarifs"
  trips ||--o{ boarding_points : "points d'embarquement"
  trip_stops ||--o{ boarding_points : "(retour depuis Dakar)"
  trips ||--o{ trip_seats : "1 ligne par siège"
  trips ||--o{ bookings : "voyage d'origine"
  bookings ||--o{ passengers : "groupe (1 à 5)"
  trips ||--o{ passengers : "voyage actuel"
  passengers |o--o| trip_seats : "siège attribué"
  bookings ||--o{ payments : ""
  payments ||--o{ payment_allocations : "répartition"
  passengers ||--o{ payment_allocations : ""
  bookings ||--o{ payment_declarations : "« j'ai payé »"
  payment_declarations ||--o{ declaration_passengers : ""
  bookings ||--o{ payment_intents : "Phase 8"
  payment_intents ||--o{ payments : ""
  passengers ||--o{ refunds : ""
  passengers ||--o{ passenger_moves : ""
  notifications ||--o{ outbound_messages : "WhatsApp"
```

### 4.3 Types énumérés
```sql
create type trip_origin       as enum ('Ziguinchor', 'Dakar');
create type payment_method    as enum ('wave', 'orange_money', 'mixx');
create type payment_plan      as enum ('full', 'deposit');
create type passenger_state   as enum ('awaiting_payment', 'waitlisted', 'seated', 'paid_no_seat', 'cancelled');
create type allocation_kind   as enum ('deposit', 'balance', 'full');
create type payment_source    as enum ('admin', 'provider', 'legacy');
create type declaration_status as enum ('pending', 'accepted', 'rejected');
create type consent_mode      as enum ('self', 'collective', 'admin');
create type attendance_status as enum ('present', 'absent', 'late', 'boarded', 'not_boarded');
create type admin_role        as enum ('owner', 'agent');
create type message_status    as enum ('disabled', 'queued', 'sending', 'accepted', 'failed', 'uncertain');
create type payment_provider  as enum ('wave', 'paytech', 'paydunya', 'cinetpay');
create type intent_status     as enum ('created', 'pending', 'succeeded', 'failed', 'expired', 'mismatch');
```
`passenger_state` ne contient que les **états stockés**. Expiré, suspendu, à vérifier, confirmé et acompte sont **dérivés** (§5).

### 4.4 Réglages et administrateurs
```sql
create table public.admins (
  user_id      uuid primary key references auth.users on delete cascade,
  role         admin_role not null default 'agent',
  display_name text not null,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);
-- Au moins un owner actif : vérifié par la fonction qui modifie l'équipe.

create table public.public_settings (          -- lisible par tous (via RPC)
  id                   smallint primary key default 1 check (id = 1),
  brand_name           text not null default 'BOROM DAROU TRAVEL',
  brand_suffix         text not null default 'UASZ',
  tagline              text not null default 'Caravanes étudiantes',
  manager_last_name    text, manager_first_name text, manager_role text,
  manager_place        text, manager_occupation text, manager_field text,
  manager_residence    text, manager_city text,
  manager_photo_path   text,                    -- objet Storage, plus de base64
  photo_focus_y        smallint not null default 35 check (photo_focus_y between 0 and 100),
  photo_zoom           numeric(3,2) not null default 1 check (photo_zoom between 1 and 2),
  contact_phone        text check (contact_phone ~ '^[0-9]{9}$'),
  whatsapp_group_url   text check (whatsapp_group_url ~ '^https://'),
  meeting_point_maps_url text check (meeting_point_maps_url ~ '^https://'),
  orange_money_number  text check (orange_money_number ~ '^[0-9]{9}$'),
  mixx_number          text check (mixx_number ~ '^[0-9]{9}$'),
  commitments_text     text,                    -- null = texte par défaut
  advantages_text      text, advantages_image_url text, advantages_video_url text,
  -- règles globales (copiées dans chaque nouveau voyage)
  deposit_amount       int not null default 1500 check (deposit_amount > 0),
  cancellation_fee     int not null default 1500 check (cancellation_fee >= 0),
  payment_window_minutes smallint not null default 5 check (payment_window_minutes between 1 and 60),
  max_seats_per_booker smallint not null default 5 check (max_seats_per_booker between 1 and 10),
  gathering_hours      smallint not null default 2,
  notice_hours         smallint not null default 12,
  updated_at timestamptz not null default now(), updated_by uuid
);

create table public.private_settings (         -- admin seulement
  id                      smallint primary key default 1 check (id = 1),
  admin_whatsapp_phone    text check (admin_whatsapp_phone ~ '^[0-9]{9}$'),
  whatsapp_alerts_enabled boolean not null default false,
  code_delivery_enabled   boolean not null default false,
  daily_summary_enabled   boolean not null default false,
  daily_summary_time      time not null default '21:00',     -- heure de Dakar
  updated_at timestamptz not null default now(), updated_by uuid
);
```
La migration `0009_reference_data.sql` crée les deux lignes avec les valeurs par défaut des colonnes (règles, nom de la marque) et les modèles d'itinéraires. Elle ne contient **aucune donnée personnelle** : l'identité du responsable, les téléphones et les liens sont repris de l'ancien site par `scripts/import-legacy.ts`, ou saisis dans « Réglages ». (`supabase db push` n'applique pas `seed.sql` aux projets en ligne : tout ce qui est indispensable est donc dans une migration.)

### 4.5 Modèles d'itinéraires
Ils remplacent `fares()`, `defaults()` et `grids` de l'ancien code. Ce sont les grilles proposées à la création d'un voyage.
```sql
create table public.route_templates (
  origin               trip_origin primary key,
  default_boarding_time time not null            -- Ziguinchor 17:30, Dakar 15:30
);
create table public.route_template_stops (
  origin   trip_origin references route_templates,
  position smallint,
  name     text not null,
  fare     int not null check (fare >= 0),
  primary key (origin, position)
);
create table public.route_template_points (
  origin    trip_origin references route_templates,
  stop_name text,                               -- null = point de départ (origine Ziguinchor)
  position  smallint,
  name      text not null,
  primary key (origin, stop_name, position)
);
```
Contenu de départ :
- 16 arrêts ; 8 000 F pour les 7 premiers après Ziguinchor, 8 500 F pour les suivants ; liste inversée depuis Dakar.
- Points d'embarquement :
  - au départ de Ziguinchor : `ENTRE-PAVILLON ABC` ;
  - Dakar : `Bountou Pikine / Station Total`, `Sédiment`, `Diamniadio` ;
  - Mbour : `Pamecas` ;
  - autres arrêts : le nom de l'arrêt.
- L'admin peut modifier ces modèles (owner).

### 4.6 Voyages, arrêts, points, sièges
```sql
create table public.trips (
  id                     uuid primary key default gen_random_uuid(),
  legacy_id              text unique,                 -- import + anciens liens ?v=
  bus_label              text not null check (length(btrim(bus_label)) between 1 and 40),
  bus_number             int generated always as (nullif(substring(bus_label from '\d+'), '')::int) stored,
  origin                 trip_origin not null,
  departure_at           timestamptz not null,
  boarding_time          time not null,
  registration_closes_at timestamptz not null,
  deposit_deadline       timestamptz not null,       -- défaut : departure_at − 1 h (fixé par la RPC)
  balance_deadline       timestamptz not null,       -- défaut : departure_at − 1 h
  capacity               smallint not null check (capacity between 1 and 200),
  deposit_amount         int not null check (deposit_amount > 0),             -- copie des réglages
  payment_window_minutes smallint not null check (payment_window_minutes between 1 and 60),
  is_published           boolean not null default false,
  deleted_at             timestamptz,
  version                int not null default 0,      -- verrou optimiste des formulaires admin
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid,
  check (registration_closes_at < departure_at),
  check (deposit_deadline <= departure_at),
  check (balance_deadline <= departure_at),
  check (deposit_deadline <= balance_deadline)
);
create unique index trips_bus_departure_uq
  on public.trips (lower(btrim(bus_label)), departure_at) where deleted_at is null;
create index trips_departure_idx on public.trips (origin, departure_at) where deleted_at is null;

create table public.trip_stops (
  id       uuid primary key default gen_random_uuid(),
  trip_id  uuid not null references public.trips on delete cascade,
  position smallint not null,
  name     text not null check (length(btrim(name)) between 1 and 70),
  fare     int not null check (fare >= 0),              -- 0 = « à renseigner » (non réservable)
  unique (trip_id, id),
  unique (trip_id, position) deferrable initially deferred
);
create unique index trip_stops_name_uq on public.trip_stops (trip_id, lower(btrim(name)));

create table public.boarding_points (
  id        uuid primary key default gen_random_uuid(),
  trip_id   uuid not null references public.trips on delete cascade,
  stop_id   uuid,               -- null = point au départ de Ziguinchor ; sinon arrêt de montée (retour)
  name      text not null check (length(btrim(name)) between 1 and 80),
  position  smallint not null,
  is_active boolean not null default true,
  unique (trip_id, id),
  foreign key (trip_id, stop_id) references public.trip_stops (trip_id, id) on delete restrict
);
create unique index boarding_points_name_uq
  on public.boarding_points (trip_id, coalesce(stop_id, '00000000-0000-0000-0000-000000000000'), lower(btrim(name)));

create table public.trip_seats (                      -- une ligne par siège : le plan EST la table
  trip_id        uuid not null references public.trips on delete cascade,
  seat_no        smallint not null check (seat_no >= 1),
  blocked_reason text,                                -- non null = siège bloqué (chauffeur, staff…)
  passenger_id   uuid,
  assigned_at    timestamptz,
  primary key (trip_id, seat_no),
  unique (passenger_id),                              -- un passager = un siège au plus
  check (blocked_reason is null or passenger_id is null)
);
-- La clé étrangère (trip_id, passenger_id) → passengers (trip_id, id) est ajoutée
-- par « alter table » dans la migration 0004, une fois la table passengers créée.
```
**Pourquoi une ligne par siège ?** Attribuer un siège revient à faire `update … where passenger_id is null and blocked_reason is null`, sous verrou. Deux paiements simultanés ne peuvent physiquement pas obtenir le même siège (clé primaire + `unique(passenger_id)`). Changer la capacité ajoute ou retire des lignes ; on ne peut retirer que des sièges vides.

**Places libres** = sièges ni bloqués ni attribués. ⚠ C'est un changement assumé : dans l'ancien code, `blocked` n'avait aucun effet.

### 4.7 Réservations et passagers
```sql
create table public.bookings (
  id                    uuid primary key default gen_random_uuid(),
  legacy_code_group     text unique,                -- ancien « group » (import)
  trip_id               uuid not null references public.trips,   -- voyage choisi à la réservation
  booker_name           text not null check (length(btrim(booker_name)) between 1 and 100),
  booker_phone          text not null check (booker_phone ~ '^[0-9]{9}$'),
  code_hash             text not null,              -- bcrypt (pgcrypto), jamais le code en clair
  code_rotated_at       timestamptz,
  payment_method        payment_method not null,
  payment_plan          payment_plan not null,
  policy_version        text not null,              -- 'BDT-13-v2', puis v3…
  terms_text            text not null,
  consent_mode          consent_mode not null,
  wants_code_by_whatsapp boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid                                   -- admin si ajout manuel
);
create index bookings_booker_phone_idx on public.bookings (booker_phone);

create table public.passengers (
  id                    uuid primary key default gen_random_uuid(),
  legacy_id             text unique,                -- anciens QR « BDT:<id> »
  booking_id            uuid not null references public.bookings on delete restrict,
  trip_id               uuid not null references public.trips,     -- voyage ACTUEL (change si transfert)
  full_name             text not null check (length(btrim(full_name)) between 1 and 90),
  phone                 text not null check (phone ~ '^[0-9]{9}$'),
  stop_id               uuid not null,
  boarding_point_id     uuid not null,
  price                 int  not null check (price > 0),      -- figé à l'inscription
  credit                int  not null default 0 check (credit >= 0),   -- trop-perçu après transfert
  paid_amount           int  not null default 0 check (paid_amount >= 0),  -- tenu par les RPC
  state                 passenger_state not null,
  requested_seat        smallint check (requested_seat >= 1),
  claim_at              timestamptz,                -- heure du 1er versement vérifié (priorité)
  pay_until             timestamptz,                -- fin du délai de paiement
  balance_deadline_override timestamptz,            -- réouverture individuelle
  balance_manual_hold   boolean not null default false,
  balance_suspension_notified_at timestamptz,
  attendance            attendance_status,
  boarded_at            timestamptz,                -- billet validé une seule fois
  cancelled_at timestamptz, cancelled_by uuid, cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trip_id, id),
  foreign key (trip_id, stop_id)           references public.trip_stops (trip_id, id),
  foreign key (trip_id, boarding_point_id) references public.boarding_points (trip_id, id),
  check (paid_amount <= price + credit),
  check ((state = 'cancelled') = (cancelled_at is not null)),
  check (boarded_at is null or paid_amount >= price)
);
create index passengers_trip_idx  on public.passengers (trip_id, state);
create index passengers_phone_idx on public.passengers (phone);

create table public.passenger_moves (
  id uuid primary key default gen_random_uuid(),
  passenger_id uuid not null references public.passengers,
  from_trip_id uuid not null references public.trips,
  to_trip_id   uuid not null references public.trips,
  old_price int not null, new_price int not null,
  moved_at timestamptz not null default now(), moved_by uuid
);
```
Les clés étrangères composites `(trip_id, stop_id)` garantissent qu'un passager ne peut jamais pointer vers l'arrêt ou le point d'un **autre** voyage, même après un transfert.

### 4.8 Paiements
```sql
create table public.payments (                      -- une transaction réelle (Wave, OM, Mixx…)
  id                   uuid primary key default gen_random_uuid(),
  booking_id           uuid not null references public.bookings,
  method               payment_method not null,
  reference            text not null check (length(btrim(reference)) between 1 and 90),
  reference_normalized text generated always as (upper(btrim(reference))) stored,
  amount               int not null check (amount > 0),
  paid_at              timestamptz not null,        -- heure RÉELLE du versement (priorité de siège)
  source               payment_source not null,
  verified_by          uuid,                        -- admin ; null si fournisseur
  verified_at          timestamptz not null default now(),
  intent_id            uuid references public.payment_intents,   -- Phase 8
  declaration_id       uuid references public.payment_declarations,
  voided_at timestamptz, voided_by uuid, void_reason text,        -- annulation d'une saisie erronée (owner)
  check (source <> 'admin' or verified_by is not null)
);
create unique index payments_reference_uq
  on public.payments (reference_normalized) where voided_at is null;   -- tous moyens confondus

create table public.payment_allocations (           -- répartition par passager (remplace « batch »)
  payment_id   uuid not null references public.payments on delete cascade,
  passenger_id uuid not null references public.passengers,
  amount       int not null check (amount > 0),
  kind         allocation_kind not null,
  primary key (payment_id, passenger_id)
);

create table public.payment_declarations (          -- « Signaler un paiement déjà effectué »
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references public.bookings,
  method       payment_method not null,
  reference    text not null check (length(btrim(reference)) between 1 and 90),
  declared_at  timestamptz not null default now(),
  is_late      boolean not null,                    -- déclarée après expiration du délai
  status       declaration_status not null default 'pending',
  handled_by uuid, handled_at timestamptz, reject_reason text
);
create table public.declaration_passengers (
  declaration_id uuid references public.payment_declarations on delete cascade,
  passenger_id   uuid references public.passengers,
  primary key (declaration_id, passenger_id)
);
-- Au plus une déclaration « pending » par passager : contrôlé dans la RPC (sous verrou).

create table public.refunds (                       -- remboursement DÉJÀ effectué, consigné
  id           uuid primary key default gen_random_uuid(),
  passenger_id uuid not null references public.passengers,
  amount       int not null check (amount > 0),
  method       payment_method,
  reference    text,
  refunded_at  timestamptz not null,
  reason       text,
  recorded_by  uuid not null,
  recorded_at  timestamptz not null default now()
);
```
- **Unicité de la référence** : **tous moyens confondus**, sans tenir compte de la casse ni des espaces autour, hors paiements annulés. C'est la règle de l'ancien code.
- **Paiement de groupe** : **un** paiement, **plusieurs** répartitions. La règle « même référence pour un même lot » de l'ancien code devient naturelle.

Les tables `payment_intents` et `payment_provider_events` sont décrites au §10.

### 4.9 Notifications, messages, notes, limitation de débit
```sql
create table public.notifications (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  kind        text not null,                -- 'payment_declared', 'payment_verified', 'bus_full', ...
  title       text not null,
  body        text not null,                -- jamais de code confidentiel
  trip_id uuid, passenger_id uuid, booking_id uuid,
  read_at timestamptz, read_by uuid
);

create table public.outbound_messages (      -- file d'envoi WhatsApp
  id            bigint generated always as identity primary key,
  purpose       text not null check (purpose in ('admin_alert', 'booking_code', 'daily_summary')),
  notification_id bigint references public.notifications,
  to_phone      text not null,              -- 9 chiffres
  template      text not null,
  params        jsonb not null,             -- code confidentiel MASQUÉ (« ••••-••••-42 »)
  status        message_status not null,
  attempts      smallint not null default 0,
  next_attempt_at timestamptz,
  last_error    text,
  provider_message_id text,
  created_at timestamptz not null default now(), sent_at timestamptz
);

create table public.daily_summaries (        -- un envoi par jour au plus
  day date primary key,
  sent_at timestamptz not null default now(),
  message_id bigint references public.outbound_messages
);

create table public.ratings (                -- notes anonymes 1 à 5
  id          bigint generated always as identity primary key,
  voter_hash  text not null unique,        -- HMAC du jeton du navigateur
  score       smallint not null check (score between 1 and 5),
  source      text not null default 'web' check (source in ('web', 'legacy')),
  created_at  timestamptz not null default now()
);

create table private.rate_limits (
  bucket       text not null,              -- 'reserve:ip:<hash>', 'lookup:phone:<n>'…
  window_start timestamptz not null,
  hits         int not null,
  primary key (bucket, window_start)
);
```

### 4.10 Journal d'audit (voir §12)
```sql
create table audit.log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  txid       bigint not null default txid_current(),
  actor_id   uuid,                          -- admin (auth.uid()) ; null = public / système
  actor_kind text not null,                 -- 'admin' | 'passenger' | 'system' | 'provider'
  action     text not null,                 -- libellé métier : « Versement vérifié »…
  table_name text not null,
  row_pk     text not null,
  op         text not null check (op in ('INSERT', 'UPDATE', 'DELETE')),
  old_row    jsonb,
  new_row    jsonb                          -- code_hash retiré
);
create index audit_log_txid_idx on audit.log (txid);
create index audit_log_row_idx  on audit.log (table_name, row_pk, at desc);
```

---

## 5. Statuts dérivés et calculs

Les statuts dépendent du temps. Ils sont **calculés** par `private.passenger_status(...)` (SQL) et par `lib/domain/status.ts` (TS), avec la **même table de décision**. Les tests vérifient que les deux donnent le même résultat (§14).

| Ordre | Code | Libellé | Condition |
|---|---|---|---|
| 1 | `refunded` | Remboursé | `state = cancelled` et au moins un remboursement |
| 2 | `cancelled` | Annulé | `state = cancelled` |
| 3 | `paid_no_seat` | Paiement reçu · sans place | `state = paid_no_seat` |
| 4 | `waitlisted` | Liste d'attente | `state = waitlisted` |
| 5 | `balance_suspended` | Paiement du solde suspendu | `seated`, `0 < paid < price` et (`balance_manual_hold` ou `now ≥ coalesce(balance_deadline_override, trip.balance_deadline)`) |
| 6 | `expired` | Réservation expirée | `awaiting_payment`, `paid = 0`, aucune déclaration en attente, `pay_until ≤ now` |
| 7 | `payment_to_verify` | Paiement à vérifier | une déclaration `pending` le concerne |
| 8 | `paid_confirmed` | Payé · Confirmé | `seated` et `paid ≥ price` |
| 9 | `deposit_confirmed` | Acompte confirmé | `seated` et `paid < price` |
| 10 | `awaiting_payment` | En attente de paiement | `awaiting_payment` et `pay_until > now` |
| 11 | `unpaid` | Non payé | autre cas (données importées) |

Le statut « Montant insuffisant » disparaît : seuls deux montants sont acceptés (acompte exact ou solde exact), il ne peut donc plus se produire.

### Autres calculs
- **Place occupée** : `state = 'seated'` ⇔ une ligne `trip_seats` porte ce passager.
- **Places libres** = `count(trip_seats where passenger_id is null and blocked_reason is null)`.
- **Siège « demandé »** : `requested_seat` d'un passager `awaiting_payment` non expiré, et siège encore libre. Affiché en violet, **jamais bloquant**.
- **Acompte possible** si `now < trip.deposit_deadline`, pas de liste d'attente, et `fare > deposit_amount` **pour chaque passager**.
- **Quota par réservataire** : passagers actifs (non annulés, non expirés) dont `bookings.booker_phone = X`, sur les voyages de même `origin` et même `departure_at`, ≤ `max_seats_per_booker` (5).
- **Doublon** : même `phone` + même nom normalisé (minuscules, espaces réduits, accents conservés) sur le même départ, passagers actifs hors `paid_no_seat`. La déclaration tardive (`is_late`) ne lève pas le contrôle.
- **Montants acceptés** pour une répartition : `kind = deposit` ⇔ premier versement, montant = `deposit_amount`, `price − paid > deposit_amount`. `kind = balance` ou `full` ⇔ montant = `price − paid` exactement.
- **Indicateurs** (`summary.ts` / vue `private.trip_overview`) : capacité, bloqués, confirmés, sous acompte, libres, encaissé (`Σ versements − Σ remboursements`), acomptes (`Σ allocations kind = deposit`, ce qui corrige B7), soldes dus, déclarations en attente, liste d'attente, sans place.
- **Alertes de remplissage** : quand les places libres passent sous un seuil (10, 5, 2, 0), avec les mêmes libellés qu'avant (AUDIT §4.13).
- **Ordre de passage** (liste admin) : position de l'arrêt × 100 + position du point d'embarquement.

---

## 6. Fonctions SQL (RPC)

Règles communes :
- `security definer`, `set search_path = ''`, noms entièrement qualifiés.
- **Verrous** : `select … from trips where id = any(...) order by id for update`, toujours dans l'ordre des `id` pour éviter les interblocages. Pour les contrôles « même départ » (quota, doublon), on verrouille **tous les voyages de ce départ**.
- Chaque fonction commence par `private.begin_action('<libellé métier>', <acteur>)`, qui renseigne le contexte lu par le déclencheur d'audit.
- Les erreurs métier sont levées avec un **code** (`raise exception using errcode = 'P0001', message = 'BDT_SEAT_TAKEN'`). `lib/domain/errors.ts` traduit ces codes en messages français.
- Retour en `jsonb` ou en types explicites. Jamais de données d'autres passagers côté public.

### 6.1 Lecture publique (`anon`, `authenticated`)
| Fonction | Retour |
|---|---|
| `get_public_settings()` | réglages publics + URL publique de la photo + `code_delivery_enabled` |
| `get_public_trips()` | voyages ouverts (publiés, non supprimés, `registration_closes_at > now`, `departure_at > now`) : trajet, bus, dates, échéances, capacité, libres, tarif minimum, triés par `bus_number`, date, libellé |
| `get_public_trip(trip_id)` | idem + arrêts, tarifs, points, **plan** (`seat_no`, `state ∈ free/deposit/paid/blocked/requested`) — sans aucun identifiant de passager |
| `get_public_rating_stats()` | `count`, `average` |

### 6.2 Passager (appelées **uniquement** par le serveur Next avec `service_role`)
| Fonction | Rôle |
|---|---|
| `passenger_reserve(payload jsonb)` | Contrôles complets (voyage ouvert, consentement, version des conditions, 1 à 5 passagers, téléphones, arrêt et point valides, **tarif relu en base**, quota, doublons, sièges demandés libres et distincts, acompte possible, liste d'attente décidée **par le serveur**). Crée réservation + passagers, génère le code (8 caractères, voir §8.2), stocke le hachage et renvoie le code **une seule fois**. Crée la notification « Nouvelle réservation ». |
| `passenger_login(phone, code)` | Renvoie les `booking_id` dont `booker_phone = phone` et dont le code correspond. Les échecs sont comptés pour la limitation de débit. |
| `passenger_get_bookings(booking_ids uuid[])` | Vue passager : fiches, statut, siège, montants, échéances, plan du voyage si un changement de siège est possible |
| `passenger_choose_seat(booking_id, passenger_id, seat_no)` | Mêmes règles qu'avant : non embarqué, avant le départ, non expiré ou déjà assis, siège libre, pas déjà demandé dans le groupe. Assis → déplacement immédiat, `claim_at = now()`. |
| `passenger_declare_payment(booking_id, passenger_ids uuid[], method, reference)` | Une déclaration pour **un ou plusieurs** passagers du groupe (corrige B2). Refusée si le solde est suspendu, si une déclaration est déjà en attente ou si tout est payé. Marquée `is_late` si expirée. Notification. |
| `passenger_rotate_codes(phone)` | « Code oublié » : **génère un nouveau code** pour les réservations actives de ce réservataire (3 au plus) et les renvoie au serveur, qui les envoie par WhatsApp. Les anciens codes cessent de fonctionner. |
| `submit_rating(voter_hash, score)` | Un vote par jeton ; un doublon renvoie `duplicate`. |
| `private.hit_rate_limit(bucket, max, window_seconds) → boolean` | Compteur par fenêtre fixe. |

### 6.3 Administration (`authenticated` + contrôle du rôle à l'intérieur)
Chaque fonction appelle `private.require_role('agent' | 'owner')`, qui lit `admins` avec `auth.uid()`.

| Fonction | Rôle min. | Rôle |
|---|---|---|
| `admin_create_trip(payload)` | owner | Copie le modèle d'itinéraire, crée arrêts, points et sièges. Échéances par défaut : départ − 1 h. |
| `admin_update_trip(trip_id, version, payload)` | owner | Infos, dates, échéances, capacité (retrait des sièges vides uniquement), publication. **Verrou optimiste** sur `version`. Sens non modifiable s'il y a des passagers actifs. |
| `admin_save_stops(trip_id, version, stops jsonb)` | owner | Ajout, renommage (interdit si utilisé), tarif, ordre, suppression (interdite si utilisé). Tarifs des inscrits inchangés. |
| `admin_save_boarding_points(trip_id, version, points jsonb)` | owner | Idem pour les points (désactivation plutôt que suppression s'il est utilisé). |
| `admin_set_seat_blocked(trip_id, seat_no, reason \| null)` | owner | Bloquer ou débloquer un siège vide. |
| `admin_delete_trip` / `admin_restore_trip` | owner | Corbeille. Un voyage restauré redevient privé. |
| `admin_add_passenger(trip_id, payload)` | agent | Ajout manuel (consentement « admin » obligatoire), délai de paiement standard, versement optionnel. |
| `admin_update_passenger(passenger_id, payload)` | agent | Nom, téléphone, arrêt, point. Tarif figé s'il y a déjà eu un versement. |
| `admin_record_payment(booking_id, method, reference, paid_at, allocations jsonb, declaration_id?)` | agent | → `private.record_payment(source => 'admin')` (§10.2) |
| `admin_reject_declaration(declaration_id, reason)` | agent | |
| `admin_void_payment(payment_id, reason)` | owner | Annule une saisie erronée : recalcule `paid_amount` ; libère le siège si le passager repasse sous le minimum. |
| `admin_assign_seat(passenger_id, seat_no)` | agent | Attribuer ou changer le siège d'un passager assis. |
| `admin_offer_waitlist_seat(passenger_id)` | agent | Le passager sort de la liste d'attente avec un nouveau délai de paiement. |
| `admin_move_passenger(passenger_id, to_trip_id)` | agent | Mêmes règles qu'avant (AUDIT §4.10) ; libère le siège, recalcule le tarif et le crédit, historise. |
| `admin_cancel_passenger(passenger_id, reason)` | owner | Libère le siège ; aucun remboursement automatique. |
| `admin_record_refund(passenger_id, amount, method, reference, refunded_at, reason)` | owner | `amount ≤ paid` ; proposition par défaut `paid − cancellation_fee`. |
| `admin_set_balance_deadline(passenger_id, until \| null, hold boolean)` | agent | Réouvrir ou suspendre le solde. |
| `admin_set_attendance(passenger_id, attendance)` | agent | « Embarqué » est irréversible et exige `paid ≥ price`. |
| `admin_check_ticket(token text)` | agent | Accepte `BDT:<uuid>` et les anciens `BDT:<legacy_id>`. Renvoie valide / déjà utilisé / non soldé / autre bus. |
| `admin_rotate_booking_code(booking_id)` | agent | Génère et renvoie un nouveau code (affiché une seule fois à l'admin), avec envoi WhatsApp optionnel. |
| `admin_mark_notifications_read(through_id)` | agent | |
| `admin_retry_message(message_id)` | agent | Remet un message `failed` ou `uncertain` dans la file. |
| `admin_update_public_settings(payload)` / `admin_update_private_settings(payload)` | owner | |
| `admin_save_team_member(user_id, role, active)` | owner | Garantit qu'il reste au moins un owner actif. |
| `admin_revert_action(txid)` | owner | §12 — **v2** |

### 6.4 Système (`service_role`, tâches planifiées et webhooks)
- `system_collect_due_notifications()` : soldes passés en suspension, réservations expirées avec déclaration tardive…
- `system_has_due_messages() → boolean` : vrai s'il existe un message `queued` dont `next_attempt_at ≤ now()`.
- `system_daily_summary(day)` : **v2**.
- `system_purge()` : limitation de débit > 1 jour, messages > 90 jours.
- `system_record_provider_payment(...)` : Phase 8 (**v2**).

---

## 7. Sécurité : RLS, droits, rôles

### 7.1 Droits Postgres
```sql
-- Supabase accorde par défaut tout à anon/authenticated sur public : on retire.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;

grant execute on function public.get_public_settings(), public.get_public_trips(),
  public.get_public_trip(uuid), public.get_public_rating_stats() to anon, authenticated;
grant execute on function public.admin_* to authenticated;   -- liste explicite en migration
grant select on <tables admin> to authenticated;             -- filtré par RLS
-- passenger_* et system_* : service_role uniquement (aucun grant à anon).
```

### 7.2 RLS
`alter table … enable row level security` sur **toutes** les tables, y compris `audit.log`, `private.rate_limits` et les réglages.

| Table | anon | authenticated (admin actif) | Écriture |
|---|---|---|---|
| `trips`, `trip_stops`, `boarding_points`, `trip_seats` | — (via RPC publiques) | `select using (private.is_admin())` | RPC |
| `bookings`, `passengers`, `payments`, `payment_allocations`, `payment_declarations`, `declaration_passengers`, `refunds`, `passenger_moves` | — | `select using (private.is_admin())` | RPC |
| `notifications`, `outbound_messages`, `daily_summaries` | — | `select using (private.is_admin())` | RPC / système |
| `public_settings` | — (via RPC) | `select using (private.is_admin())` | RPC owner |
| `private_settings` | — | `select using (private.is_admin())` | RPC owner |
| `admins` | — | `select using (private.is_admin())` | RPC owner |
| `ratings` | — | `select using (private.is_admin())` | RPC |
| `route_templates*` | — | `select using (private.is_admin())` | RPC owner |
| `audit.log` | — | `select using (private.is_owner())` | déclencheurs |
| `payment_intents`, `payment_provider_events` | — | `select using (private.is_admin())` | système |
| `private.rate_limits` | — | — | RPC |

Il n'y a **aucune politique `insert/update/delete`** : un utilisateur ne peut rien écrire directement, même connecté. Les fonctions `security definer` sont le seul chemin.

### 7.3 Storage
Bucket `public-assets` (lecture publique) pour la photo du responsable et les images des avantages. Téléversement et suppression réservés aux `owner` (politique `storage.objects` + `private.is_owner()`). La photo est redimensionnée et convertie côté navigateur avant envoi (WebP, ≤ 800 px, ≤ 200 Ko).

### 7.4 Matrice des rôles admin (proposition, à confirmer §18)
| Action | agent | owner |
|---|:-:|:-:|
| Consulter voyages, passagers, finances, notifications | ✓ | ✓ |
| Ajouter ou modifier un passager, attribuer un siège, pointer, contrôler un billet | ✓ | ✓ |
| Enregistrer un versement, rejeter une déclaration | ✓ | ✓ |
| Liste d'attente, transfert, échéance du solde, régénérer un code | ✓ | ✓ |
| Exporter, imprimer, rappels WhatsApp | ✓ | ✓ |
| Annuler une réservation, consigner un remboursement, annuler un versement | | ✓ |
| Créer, modifier, publier ou supprimer un voyage ; tarifs, points, sièges bloqués | | ✓ |
| Réglages, WhatsApp, équipe, annulation d'une action du journal | | ✓ |

### 7.5 Protections transverses
- **Limitation de débit** (`lib/server/rate-limit.ts` → `private.hit_rate_limit`). L'IP est lue dans `x-real-ip` (fourni par Vercel), **hachée** avec `RATE_LIMIT_SALT`. Il n'y a plus de seau commun `shared`.
  | Action | Limite |
  |---|---|
  | Réservation | 5 / 10 min par IP · 10 / heure par numéro du réservataire |
  | Connexion « Mes billets » | 10 / 15 min par IP · **6 tentatives / 15 min par numéro** (voir §19) |
  | Déclaration, choix de siège | 20 / 10 min par réservation |
  | Code oublié | 1 / 5 min et 3 / jour par numéro |
  | Note | 5 / heure par IP |
- **Honeypot** et contrôle du temps de remplissage (< 3 s = robot), sans captcha (connexions lentes).
- **CSRF** : les Server Actions vérifient l'origine (natif Next) ; les routes `/api/cron` exigent `Authorization: Bearer CRON_SECRET` ; les webhooks vérifient la signature du fournisseur.
- **En-têtes de sécurité** (`next.config.ts`) : CSP (`img-src 'self' <supabase>`, `frame-ancestors 'none'`), `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options`, `Permissions-Policy` (caméra autorisée seulement sur la page de contrôle des billets).
- **Données personnelles** :
  - le public ne voit jamais de nom ni de téléphone ;
  - les notifications et le journal ne contiennent jamais de code ;
  - l'export Excel est réservé aux admins ;
  - les journaux Vercel ne contiennent pas de corps de requête.
- `import "server-only"` dans tout module qui utilise la clé `service_role`. Un test ESLint (`no-restricted-imports`) empêche de l'importer dans un composant client.

---

## 8. Authentification

### 8.1 Administrateurs — Supabase Auth
- **E-mail + mot de passe**. **Inscriptions fermées** (`enable_signup = false`) : seuls les comptes créés par un owner existent.
- **Premier owner** : `npx tsx scripts/create-admin.ts --email … --name …`. Le script crée l'utilisateur avec la clé `service_role`, demande le mot de passe au clavier et insère `admins(role = 'owner')`.
- **Agents** : créés depuis « Équipe » par un owner, avec un mot de passe provisoire à changer à la première connexion. On évite l'invitation par e-mail, qui demande un SMTP configuré. Le SMTP sera configuré en option pour « mot de passe oublié » (Resend ou autre ; documenté dans le README).
- `@supabase/ssr` : cookies de session httpOnly ; `proxy.ts` rafraîchit la session.
- `app/administration/(tableau)/layout.tsx` appelle `requireAdmin()`, qui vérifie la session **et** la ligne `admins` active. Sinon, redirection vers `/administration/connexion`.
- **Inactivité de 15 minutes**, imposée **côté serveur** : un cookie httpOnly `bdt_admin_seen` (horodatage signé) est mis à jour à chaque requête par `proxy.ts`. Au-delà de 15 min, déconnexion et redirection. **Côté client** : avertissement à 13 min (« Vous serez déconnecté dans 2 min » + « Rester connecté »), ce qui corrige B16.
- Mot de passe de 10 caractères minimum ; protection contre les mots de passe compromis activée dans Supabase.

### 8.2 Passagers — téléphone + code confidentiel, sans compte
- **Format du code** : `XXXX-XXXX`, alphabet Crockford base 32 (sans I, L, O, U), soit 40 bits aléatoires. Plus facile à recopier ou à dicter au téléphone qu'un UUID. La saisie est normalisée : majuscules, tirets et espaces ignorés, O→0, I/L→1.
- **Stockage** : `crypt(code_normalisé, gen_salt('bf', 8))` (pgcrypto, bcrypt). La vérification se fait parmi les réservations du numéro (peu nombreuses).
- **Anciens codes (UUID)** : hachés à l'import avec la même normalisation. Les passagers existants gardent leur code.
- **Session** : après connexion réussie, cookie httpOnly `bdt_passenger` signé (HMAC-SHA256, `PASSENGER_SESSION_SECRET`), contenant les `booking_id`, valable 12 h. Les actualisations ne renvoient plus le code. Après une réservation, le cookie est posé directement : le passager arrive sur « Mes billets » sans rien ressaisir.
- **Code oublié** : nouveau code généré et envoyé par WhatsApp au numéro du réservataire seulement. La réponse est toujours neutre (« Si une réservation existe… »).
- **Côté admin** : le code n'est **jamais affiché**. Le bouton « Générer un nouveau code » l'affiche une seule fois, pour le communiquer au réservataire après vérification de son identité. Cela corrige S2.

---

## 9. Flux principaux

### 9.1 Réservation (assistant en 5 étapes) et explication de la règle des places
| Étape | Contenu | Message sur la règle des places |
|---|---|---|
| Carte du voyage | Trajet, date, jauge, échéances | Le libellé dit « **12 places encore disponibles au paiement** », pas seulement « places libres ». Infobulle : « Une place n'est réservée qu'après vérification de votre paiement. » |
| 1. Voyage | Rappel du voyage, échéances, tarifs | Encadré « Comment une place est-elle garantie ? » : 3 puces illustrées. |
| 2. Passagers | Réservataire, nombre, fiches, arrêt et point | — |
| 3. Sièges | Plan, choix ou placement automatique | « Votre choix est **une demande**. Si quelqu'un paie avant vous pour ce siège, une autre place vous sera attribuée. Si le bus se remplit avant votre paiement, votre versement sera enregistré « sans place » et le responsable vous proposera un autre bus ou un remboursement. » |
| 4. Paiement | Intégral ou acompte, moyen, conditions, WhatsApp | Encadré orange **avant** le bouton : « Vous avez **5 minutes** pour payer. **Tant que votre paiement n'est pas vérifié, aucune place n'est bloquée.** Premier paiement vérifié = premier servi. » + case « J'ai compris » obligatoire. |
| 5. Confirmation | **Code** (copier, télécharger le reçu PDF), compte à rebours, instructions de paiement, déclaration | Compte à rebours accompagné de « Places disponibles en ce moment : N », mis à jour en temps réel. Si N tombe à 0 : alerte « Le bus vient d'être complet. Ne payez pas maintenant ; contactez le responsable. » |
| Mes billets | Statut de chaque fiche | « Paiement à vérifier : votre place n'est **pas encore** garantie. » « Sans place : ne payez pas à nouveau. » |

Côté serveur : Server Action `reserveAction` → Zod → honeypot et temps de remplissage → limitation de débit → `passenger_reserve` → cookie passager → envoi WhatsApp du code en arrière-plan (`after()`) → redirection vers `/mes-billets?nouveau=1`.

**Wave** : bouton pleine largeur « Payer **X F** avec Wave » (le lien s'ouvre dans l'application Wave), avec « Copier le montant ». L'astuce de l'onglet ouvert d'avance n'est plus nécessaire, puisque le clic de l'utilisateur ouvre directement le lien.

### 9.2 Vérification d'un paiement par l'admin
« À traiter » → une déclaration → fiche du passager (panneau latéral). Formulaire : passagers couverts, montant proposé par passager (acompte ou solde), moyen, référence (préremplie), **date et heure réelles du versement** (préremplies avec l'heure de la déclaration, modifiables), case « J'ai vérifié la réception ». → `admin_record_payment` → résultat : « Siège 12 attribué », « Siège demandé 3 pris : siège 7 attribué, prévenez le passager » ou « Bus complet : paiement enregistré sans place ».

### 9.3 Mes billets
Connexion (téléphone + code) → cookie → page serveur `passenger_get_bookings`. Abonnement Realtime `booking:<id>` : rafraîchissement dès qu'un admin vérifie un paiement. Repli : actualisation toutes les 30 s, en pause quand l'onglet est caché.

---

## 10. Paiements : modèle extensible (admin et fournisseur)

### 10.1 Principe
Un **paiement vérifié** a toujours la même forme (`payments` + `payment_allocations`), quelle que soit sa source :

```
             ┌─────────────────────────────┐
 admin ─────►│                             │
             │  private.record_payment()   │──► payments + allocations
 webhook ───►│  (une seule implémentation) │──► paid_amount, state, siège (priorité)
 import ────►│                             │──► notifications, audit
             └─────────────────────────────┘
```

### 10.2 `private.record_payment(source, booking_id, method, reference, paid_at, allocations, verified_by, intent_id, declaration_id)`
1. Verrouille les voyages des passagers concernés (ordre des `id`).
2. Vérifie :
   - la référence est unique (index), sinon `BDT_DUPLICATE_REFERENCE` + notification « Tentative de double paiement » ;
   - chaque montant est exact (acompte ou solde, §5) ;
   - le passager n'est ni annulé, ni en liste d'attente (sauf si un admin l'en fait sortir explicitement), ni suspendu sans réouverture.
3. Insère le paiement et les répartitions, puis met à jour `paid_amount`.
4. Pour chaque passager dont c'est le **premier** versement : `claim_at = paid_at`, puis **attribution du siège** :
   1. son siège demandé est libre → il le prend ;
   2. son siège demandé est tenu par un passager dont `claim_at` est **plus récent**, non embarqué, avant le départ, et qui avait lui-même **demandé** ce siège → ce titulaire est déplacé vers le premier siège libre, avec la notification « Siège à revoir » ;
   3. sinon → premier siège libre ;
   4. aucun siège libre, **ou** doublon actif sur le même départ → `state = paid_no_seat` + alerte.
5. Clôture la déclaration liée (`accepted`) et la réservation de paiement liée (`succeeded`).
6. Crée la notification (même libellé qu'avant : « Paiement intégral confirmé », « Nouvel acompte confirmé »…) et le message WhatsApp en file d'attente si les alertes sont activées.
7. Alertes de remplissage si un seuil est franchi.

### 10.3 Tables prévues pour la Phase 8 (créées dès la Phase 2, inutilisées d'ici là)
```sql
create table public.payment_intents (       -- « je lance un paiement en ligne »
  id               uuid primary key default gen_random_uuid(),
  booking_id       uuid not null references public.bookings,
  provider         payment_provider not null,
  amount           int not null check (amount > 0),
  currency         text not null default 'XOF',
  allocations      jsonb not null,           -- [{passenger_id, amount, kind}] attendus
  status           intent_status not null default 'created',
  provider_session_id text,                  -- id du fournisseur
  checkout_url     text,
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null,
  completed_at     timestamptz,
  unique (provider, provider_session_id)
);

create table public.payment_provider_events (   -- webhooks reçus, idempotence
  id           bigint generated always as identity primary key,
  provider     payment_provider not null,
  event_id     text not null,
  received_at  timestamptz not null default now(),
  signature_ok boolean not null,
  payload      jsonb not null,
  processed_at timestamptz,
  error        text,
  unique (provider, event_id)
);
```

### 10.4 Déroulé avec un fournisseur (Phase 8)
1. Étape Paiement : `createIntent` (adaptateur du fournisseur) → `payment_intents` → redirection vers `checkout_url`. Le montant est **imposé**, ce qui supprime l'erreur de saisie du passager.
2. Webhook `POST /api/webhooks/payments/[provider]` :
   1. vérification de la **signature** (secret du fournisseur) ;
   2. `insert … on conflict do nothing` dans `payment_provider_events` (idempotence) ;
   3. relecture du statut **auprès de l'API du fournisseur** (on ne fait jamais confiance au seul contenu du webhook) ;
   4. si montant et devise correspondent → `system_record_provider_payment` → `record_payment(source => 'provider', paid_at = heure du fournisseur, reference = id de transaction)` ;
   5. sinon → `intent.status = 'mismatch'` + déclaration `pending` pour vérification manuelle.
3. L'admin garde la main : annulation, remboursement consigné.

Interface commune (`lib/server/payments/providers/types.ts`) :
```ts
interface PaymentProvider {
  id: 'wave' | 'paytech' | 'paydunya' | 'cinetpay';
  createCheckout(input: { intentId: string; amount: number; description: string;
                          successUrl: string; cancelUrl: string; customerPhone?: string }):
    Promise<{ sessionId: string; checkoutUrl: string; expiresAt: Date }>;
  verifyWebhook(req: Request): Promise<{ eventId: string; sessionId: string } | null>;
  fetchStatus(sessionId: string): Promise<{ status: 'pending' | 'succeeded' | 'failed';
                          amount: number; currency: string; transactionId?: string; paidAt?: Date }>;
}
```
La priorité de siège et le délai de 5 min continuent de s'appliquer : un paiement en ligne réussi passe par exactement le même `record_payment`.

---

## 11. Tâches planifiées, WhatsApp, temps réel

### 11.1 Ordonnancement
Les tâches fréquentes tournent dans **`pg_cron`** (inclus dans Supabase). Le travail se fait **en SQL** chaque fois que c'est possible. Le site Next n'est appelé (via `pg_net`, avec `CRON_SECRET` et l'URL du site stockés dans **Supabase Vault**) **que lorsqu'il y a réellement quelque chose à faire** : aucun appel HTTP inutile, et aucune exécution Vercel facturée pour rien.

| Tâche | Où | Fréquence | Effet |
|---|---|---|---|
| `bdt-dispatch` | `pg_cron` → `/api/cron/dispatch` | chaque minute | Le job SQL vérifie d'abord `system_has_due_messages()`. **Seulement si c'est vrai**, il appelle `net.http_post(...)`. La route envoie les messages `queued` dont `next_attempt_at ≤ now` : jusqu'à 3 essais (1 min, 5 min, 15 min), puis `failed` → relance manuelle. |
| `bdt-maintenance` | `pg_cron`, **SQL pur** | toutes les 5 min | `system_collect_due_notifications()` (suspensions de solde, échéances) ; les messages qui en découlent sont mis en file et partent au passage suivant de `bdt-dispatch`. |
| `bdt-purge` | `pg_cron`, **SQL pur** | chaque nuit à 03:00 | `system_purge()` |
| `keepalive` | **Vercel Cron** → `/api/cron/keepalive` | une fois par jour | Requête légère sur l'API Supabase de production (lecture de `get_public_settings`) pour éviter la mise en pause du plan gratuit (§13 bis). Le plan gratuit de Vercel autorise exactement une tâche quotidienne : c'est celle-ci. |
| `daily-summary` | `pg_cron` → `/api/cron/daily-summary` | toutes les heures | **v2.** Si activé, que l'heure de Dakar = `daily_summary_time` et que rien n'a été envoyé aujourd'hui. |

Esquisse du job d'envoi :
```sql
select cron.schedule('bdt-dispatch', '* * * * *', $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'site_url') || '/api/cron/dispatch',
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
               (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    timeout_milliseconds := 10000)
  where public.system_has_due_messages();
$$);
```

L'envoi **immédiat** d'une alerte ne dépend pas de la tâche planifiée : la Server Action qui crée l'alerte appelle `dispatch` en arrière-plan (`after()`). La tâche planifiée ne sert qu'aux relances.

### 11.2 WhatsApp Cloud API
| Usage | Modèle Meta | Destinataire | Paramètres |
|---|---|---|---|
| Alerte admin | `WA_TEMPLATE` (existant, 3 paramètres) | `admin_whatsapp_phone` (réglages) | titre, texte (une ligne, ≤ 1 000 caractères), lien admin (`NEXT_PUBLIC_SITE_URL/administration`) |
| Code du passager | `WA_CODE_TEMPLATE` (existant, 1 paramètre) | réservataire | code (**non stocké** en clair dans la file : masqué dans `params`, envoyé depuis la mémoire) |
| Résumé quotidien (**v2**) | `WA_TEMPLATE` réutilisé (titre « Résumé du 19/12 ») | admin | idem alerte. Pas de nouveau modèle à faire valider par Meta. |

- **Contraintes Meta** : pas de retour à la ligne dans un paramètre (remplacé par « · »), 1 024 caractères maximum. Le contenu détaillé reste consultable via le lien admin.
- **Résumé quotidien**, pour les départs des 7 prochains jours : par bus, confirmées / acomptes / libres / attente ; encaissé du jour ; déclarations à vérifier ; paiements sans place ; soldes qui arrivent à échéance demain.
- **États d'envoi** : `disabled` → `queued` → `sending` → `accepted` | `failed` | `uncertain` (délai dépassé ; à vérifier chez Meta, relance manuelle seulement pour éviter un double envoi).

### 11.3 Temps réel
- Un déclencheur sur `trip_seats` et `passengers` appelle `realtime.send(jsonb_build_object('trip_id', …, 'free', …), 'changed', 'trip:' || trip_id, false)`. C'est un canal **public** qui ne transporte **qu'un compteur**, aucune donnée personnelle. Le client relit `get_public_trip`.
- Canal `booking:<uuid>` (identifiant impossible à deviner) : un simple signal « changé », et le client relit ses fiches via le serveur.
- **Repli** sans WebSocket (réseau instable) : actualisation douce toutes les 30 s, en pause quand l'onglet est caché, reprise au retour.

---

## 12. Journal d'audit et restauration

- Un déclencheur `audit.capture()` (`after insert or update or delete`) est posé sur toutes les tables métier. Il écrit `old_row` et `new_row` (sans `code_hash`), l'acteur (`auth.uid()` ou contexte), le **libellé métier** fourni par `private.begin_action()` et le `txid`.
- **v1 — enregistrement complet, consultation en lecture seule.** Les déclencheurs sont en place dès la première migration d'audit : tout est tracé dès le premier jour, ce qui rend la v2 possible sans perte d'historique.
- **Page Journal** (owner, v1) : liste des **actions** (regroupées par `txid`), avec auteur, date, voyage, passagers et différences lisibles (« Tarif Kaolack : 8 000 → 8 500 »). Filtres par voyage, auteur et type. **Lecture seule.**
- **v2 — Annuler une action** (`admin_revert_action(txid)`) :
  1. vérifie que **aucune ligne touchée n'a été modifiée depuis**. Sinon, la liste des conflits est affichée et l'annulation est refusée (pas d'écrasement silencieux) ;
  2. ne peut pas annuler un embarquement ni supprimer un paiement vérifié (il faut passer par « Annuler un versement », qui laisse une trace) ;
  3. l'annulation est elle-même journalisée et peut être annulée.
- **v2 — Historique d'un voyage à une date** : reconstruction en lecture seule de l'état d'un voyage à un instant donné (rejeu inverse du journal).
- **En v1, pour corriger une erreur**, on utilise les actions métier, qui laissent toutes une trace : annuler un versement, modifier la fiche, réattribuer le siège, restaurer depuis la corbeille.
- **Sinistre** : sauvegardes automatiques de Supabase (quotidiennes sur le plan Pro, conservées 7 jours) ; le README documente un `pg_dump` hebdomadaire, indispensable sur le plan gratuit.

---

## 13. Secrets et variables d'environnement

| Variable | Côté | Usage |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | URL du projet |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | Clé publique (ou nouvelle clé `sb_publishable_…`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **serveur** | Clé secrète (ou `sb_secret_…`). Uniquement dans `lib/server`. |
| `NEXT_PUBLIC_SITE_URL` | public | Liens de partage, WhatsApp, Open Graph |
| `WAVE_PAYMENT_URL` | serveur | Lien marchand Wave (exposé à la page de paiement par le serveur) |
| `PASSENGER_SESSION_SECRET` | **serveur** | Signature du cookie passager (≥ 32 octets aléatoires) |
| `RATE_LIMIT_SALT` | **serveur** | Hachage des IP |
| `VOTE_SALT` | **serveur** | Hachage des jetons de vote |
| `CRON_SECRET` | **serveur** + Vault | Protection des routes `/api/cron/*` |
| `WA_TOKEN`, `WA_PHONE_ID`, `WA_VERSION`, `WA_TEMPLATE`, `WA_CODE_TEMPLATE`, `WA_LANGUAGE` | **serveur** | WhatsApp Cloud API |
| *(Phase 8)* `PAYMENT_PROVIDER`, `WAVE_API_KEY`, `WAVE_WEBHOOK_SECRET`, `PAYTECH_API_KEY`, `PAYTECH_API_SECRET`, `PAYDUNYA_*`, `CINETPAY_*` | **serveur** | Fournisseur de paiement |

- `.env.example` est versionné (valeurs vides et commentaires). `.env.local` (développement, projet de test) et `.env.test` (tests, projet de test + `SUPABASE_TEST_PROJECT_REF`) sont ignorés par Git. Les clés de **production** ne sont saisies que dans Vercel, jamais sur l'ordinateur.
- Vercel : variables définies par environnement (Production, Preview). Supabase Vault : `CRON_SECRET`, `site_url`.
- `lib/server/env.ts` valide les variables au démarrage avec Zod. Une variable manquante donne un message clair et un échec de build, pas une erreur au premier usage.
- Les fonctionnalités optionnelles se **désactivent proprement** si leur configuration manque (WhatsApp absent → « WhatsApp non configuré » dans l'admin, case « recevoir mon code » masquée).
- Aucun numéro, aucune URL, aucun e-mail codé en dur dans le code. Les valeurs par défaut sont dans la migration `0009_reference_data.sql` et modifiables dans « Réglages ».

### 13 bis. Hébergement et plans (repris dans le README)
| Service | Plan gratuit | Recommandation production |
|---|---|---|
| **Vercel** | « Hobby » : **réservé à un usage non commercial** (conditions de Vercel). Une seule tâche planifiée par jour. | **Vercel Pro obligatoire** dès que le site encaisse des réservations payantes. |
| **Supabase** | Projet **mis en pause après 7 jours d'inactivité**. Pas de sauvegardes téléchargeables. Limites de taille et de trafic. | **Supabase Pro recommandé** : pas de mise en pause, sauvegardes quotidiennes, support. |

- **Maintien en activité** : la tâche Vercel quotidienne `/api/cron/keepalive` interroge l'API Supabase de production chaque jour (§11.1). Elle reste utile même sur Pro : elle sert de **sonde de santé** et journalise un échec visible dans Vercel.
- Le projet Supabase **de test** peut rester gratuit. S'il est mis en pause, on le réactive d'un clic.

---

## 14. Stratégie de tests

### 14.1 Trois niveaux
| Commande | Outil | Portée | Prérequis |
|---|---|---|---|
| `npm test` | Vitest | `lib/domain/**` : règles pures, statuts, calculs, formats **et** `tests/sql` : fonctions SQL, droits, RLS, scénarios de `verify.mjs`, exécutés dans **PGlite** (Postgres embarqué en mémoire, migrations rejouées) | aucun (ni réseau, ni Docker) |
| `npm run test:db` | Vitest + projet Supabase **de test, en ligne** | Ce que PGlite ne peut pas montrer : concurrence (plusieurs connexions), PostgREST, vrais comptes Supabase Auth | `.env.test` (clés du projet de test) |
| `npm run test:e2e` | Playwright (mobile Android émulé + bureau) | Réservation, déclaration, validation admin, billet | projet Supabase de test + `next build` |

### 14.1 bis Deux projets Supabase en ligne, pas de Docker
Rien de Supabase ne tourne sur l'ordinateur. **Docker n'est pas utilisé.**

| Projet Supabase | Usage | Données |
|---|---|---|
| `borom-darou-travel-test` | Développement (`npm run dev`), `test:db`, `test:e2e` | Fictives ; peuvent être effacées à tout moment |
| `borom-darou-travel` | Production (Vercel) | Réelles. **Les tests ne s'y connectent jamais.** |

- Les **migrations** sont appliquées par la CLI Supabase (`npx supabase link` puis `npx supabase db push --remote`). Ces commandes n'ont pas besoin de Docker. On applique d'abord au projet de test, puis à la production.
- La CLI est installée comme dépendance du projet (`npm i -D supabase`). Il n'y a rien d'autre à installer sur Windows.
- Les migrations sont **écrites à la main** dans `supabase/migrations/`. On n'utilise ni `supabase start` ni `supabase db diff`, qui exigent Docker.
- **Garde-fou** : `tests/db/setup.ts` refuse de démarrer si l'URL Supabase n'est pas celle déclarée dans `.env.test` (`SUPABASE_TEST_PROJECT_REF`), ou si elle correspond à la production.
- **Isolation** : chaque test crée ses propres voyages (préfixe `TEST-<uuid>`) et les supprime à la fin. Une commande `npm run test:db:reset` vide entièrement le projet de test si besoin.
- Les deux projets sur le plan gratuit suffisent. Un projet gratuit est mis en pause après 7 jours sans activité ; il se réactive d'un clic depuis le tableau de bord.

### 14.2 Contrôler le temps
- **Domaine** : chaque fonction reçoit `now` en paramètre ; aucun `Date.now()` caché.
- **Base** : les tests créent des voyages avec des dates relatives à l'heure réelle, puis **modifient directement les lignes** (clé `service_role` du **projet de test** uniquement) pour simuler une expiration : `pay_until` dans le passé, `balance_deadline` dépassée. Il n'y a pas de « fausse horloge » en production.
- **Parité TS / SQL** : un même jeu de fiches de test est évalué par `lib/domain/status.ts` et par `private.passenger_status()`. Les statuts doivent être identiques.

### 14.3 Portage de `test.mjs` et `verify.mjs`
| # | Cas d'origine | Nouveau test | Niveau |
|---|---|---|---|
| 1 | Valeurs par défaut des deux sens (17:30 / ENTRE-PAVILLON ABC, 15:30 / Bountou Pikine) | `routes.test.ts` | unit |
| 2 | Arrêts inversés entre les sens ; premier tarif depuis Dakar = 8 500 ; 7ᵉ depuis Ziguinchor = 8 000 ; grille retour `[8500×9, 8000×7]` | `routes.test.ts` | unit |
| 3 | Passager non payé : ne réduit pas les places libres, statut vide | `seats.test.ts`, `status.test.ts` | unit |
| 4 | Versement non vérifié refusé ; montant 2 000 refusé (ni acompte ni solde) | `payments.test.ts` + `record_payment.test.ts` | unit + db |
| 5 | Acompte 1 500 → « Acompte », reste 7 000, places libres 0 (capacité 1) | `payments.test.ts` | unit |
| 6 | Doublon d'identité et dépassement de capacité détectés | `limits.test.ts` + `reserve.test.ts` | unit + db |
| 7 | Solde 7 000 → confirmé ; indicateurs `{confirmées 1, acompte 0, libres 0, encaissé 8 500, acomptes 1 500}` | `summary.test.ts` | unit |
| 8 | Changement de tarif sans effet sur les inscrits | `admin_save_stops.test.ts` | db |
| 9 | Migration d'anciennes fiches : tarif conservé ; 8585→8500, 8080→8000 ; grilles | `scripts/legacy/upgrade.test.ts` | unit |
| 10 | Admin non connecté → refus (lecture et écriture) ; agent sur action owner → refus | `rls.test.ts` | db |
| 11 | Réservation : plus de 5 passagers, conditions non acceptées, groupe sans confirmation collective → refus | `reserve.test.ts` | db |
| 12 | Sièges : doublon dans le groupe, siège hors capacité → refus ; choix 4 et 2 respectés après paiement | `reserve.test.ts`, `record_payment.test.ts` | db |
| 13 | Envoi du code à la réservation ; « code oublié » : seulement au réservataire, 1 par 5 min, rien pour un numéro inconnu | `recovery.test.ts` (WhatsApp simulé) | db |
| 14 | Groupe de 5 avec acompte Wave : montant demandé 1 500 chacun, délai ≈ 5 min (`pay_until − created_at ≥ 299,99 s`) | `reserve.test.ts` | db |
| 15 | Connexion avec un mauvais téléphone → refus ; bon téléphone → 5 fiches | `passenger_login.test.ts` | db |
| 16 | Lecture publique sans aucun téléphone ni nom | `public_read.test.ts` | db |
| 17 | Déclaration sans effet sur le montant versé | `declare.test.ts` | db |
| 18 | Transfert : places libres mises à jour dans les deux bus, versé conservé ; solde → « Payé · Confirmé » ; QR généré | `move.test.ts`, `ticket.test.ts` | db + unit |
| 19 | Embarqué irréversible | `attendance.test.ts` | db |
| 20 | Annulation : siège libéré | `cancel.test.ts` | db |
| 21 | Réservations simultanées : toutes réussissent ou échouent proprement, aucune place prise sans paiement | `concurrency.test.ts` | db |
| 22 | Restauration (anciennement `daily`) → annulation d'une action par `txid` | `revert.test.ts` | db |
| 23 | Compte à rebours : 300→05:00 vert ; 121→02:01 vert ; 120→02:00 orange ; 61→01:01 orange ; 60→01:00 rouge ; 1→00:01 rouge ; 0→00:00 noir | `deadlines.test.ts` | unit |
| 24 | Bus de 60 places : 20 payés + 10 acomptes + 20 non payés (dont 5 à vérifier) → 30 libres, 30 sièges libres | `seats.test.ts` | unit |
| 25 | Paiement de groupe (une référence, 3 passagers) → 3 assis | `record_payment.test.ts` | db |
| 26 | Réduction de capacité à 4 acceptée si les assis tiennent ; refusée sinon | `admin_update_trip.test.ts` | db |
| 27 | **Dernière place, vérifications simultanées** : exactement 1 passager obtient le siège, les autres → `paid_no_seat` + alerte ; places libres restent à 0 | `concurrency.test.ts` | db |
| 28 | Notifications non lues > 0 ; « tout lire » → 0 ; aucune notification ne contient de code | `notifications.test.ts` | db |
| 29 | Expiration à `pay_until` ; déclaration en attente = pas d'expiration ; libellé « Réservation expirée » ; nouvelle réservation possible après expiration | `deadlines.test.ts` + `reserve.test.ts` | unit + db |
| 30 | WhatsApp admin : destinataire = réglage, 3 paramètres, pas de code ; 1er essai 400 → `failed` ; relance → `accepted` ; pas de double envoi | `dispatch.test.ts` | db |
| 31 | **Passage de minuit** : départ 01:00 → échéances 12 h et 1 h exactes ; groupe 8 000 / 8 500 / 8 500 avec acompte → soldes 20 500 ; à l'échéance : suspendu, à vérifier, payé conservés ; déclaration refusée si suspendu ; réouverture → déclaration acceptée ; suspension manuelle | `deadlines.test.ts` + `balance.test.ts` | unit + db |
| 32 | Retour depuis Dakar : point obligatoire et valide (vide, Keur Balla et Sédiment refusés pour Mbour) ; tarif incohérent refusé ; total des soldes 34 500 ; ordre Sédiment, Diamniadio, Pamecas, Keur Balla, Kaolack ; destination Ziguinchor | `boarding.test.ts` + `reserve.test.ts` | unit + db |
| 33 | **Sièges bloqués** (nouveau comportement) : 2 bloqués sur 5 → 3 libres | `seats.test.ts`, `admin_set_seat_blocked.test.ts` | unit + db |
| 34 | Tri des bus : Bus 1, 2, 3, 10, 12 | `trips-order.test.ts` + `public_read.test.ts` | unit + db |
| 35 | Corbeille : non admin → refus ; double suppression → conflit ; invisible au public ; restauration → privé, passagers identiques ; suppression d'un voyage passé possible | `trash.test.ts` | db |
| 36 | Notes : sans jeton → refus ; même jeton en parallèle → un seul compté ; 0 ou 6 → refus ; statistiques `{count 2, average 4}` | `ratings.test.ts` | db |
| 37 | Dates françaises : « Vendredi 1er janvier 2027 » | `time.test.ts` | unit |
| 38 | **Priorité** (capacité 4) : Alpha paie le total à 12:10, Beta l'acompte à 12:05, tous deux demandent le siège 3 → Beta 3, Alpha 1 ; Alpha ne peut pas prendre le 3, prend le 4 ; Beta passe au 2 → `[4, 2]` | `priority.test.ts` + `record_payment.test.ts` | unit + db |

Tests ajoutés pour les nouveautés : échéances `deposit_deadline` / `balance_deadline` personnalisées, points d'embarquement éditables, code régénéré (l'ancien ne marche plus), unicité de la référence, annulation d'un versement, matrice des rôles, limitation de débit, inactivité admin, webhook simulé (Phase 8).

### 14.4 Playwright (Phase 7)
1. Réservation de groupe sur mobile (3 passagers, choix des sièges, acompte Orange Money) → code affiché → Mes billets.
2. Déclaration de paiement → admin : vérification → passager : « Acompte confirmé », siège attribué.
3. Paiement du solde → billet avec QR → impression → contrôle du billet par l'admin → « Embarqué ».
4. Bus complet → liste d'attente ; paiement tardif → « sans place » ; transfert vers un autre bus.

---

## 15. Migration des données existantes

Le détail sera dans `docs/IMPORT.md` (Phase 2). En résumé :

### 15.1 Comment l'organisateur exporte ses données
L'ancien site tourne sur ChatGPT Sites. **L'organisateur n'a probablement pas accès au compte Cloudflare** qui héberge la base D1. Deux voies :

**Voie A (recommandée, sans Cloudflare) : l'export administrateur.**
1. Se connecter à l'administration de l'ancien site avec le compte ChatGPT du responsable.
2. Dans le même navigateur, ouvrir `https://<ancien-site>/api/trips`.
3. Enregistrer la page (`Ctrl+S`) sous `export-admin.json`.

Ce fichier contient :
- **tous les voyages actifs** avec leurs passagers, paiements et codes ;
- les réglages (photo comprise) ;
- les 150 dernières notifications ;
- la moyenne et le nombre de notes.

Limites :
- les voyages **dans la corbeille** ne sont présents qu'en résumé. Il faut les restaurer avant l'export s'ils sont utiles ;
- les votes individuels sont remplacés par leurs totaux (recréés comme votes `legacy`).

**Voie B (si un accès Wrangler à la base D1 existe) :**
```bash
npx wrangler d1 export <NOM_BASE> --remote --output=legacy-d1.sql
# ou, table par table :
npx wrangler d1 execute <NOM_BASE> --remote --json --command "SELECT id, rev, body FROM trips"   > trips.json
npx wrangler d1 execute <NOM_BASE> --remote --json --command "SELECT id, body FROM records"      > records.json
```

⚠ Ces fichiers contiennent des noms, des téléphones et les codes en clair. Ils doivent être traités comme **confidentiels**, placés dans `imports/` (ignoré par Git) et supprimés après l'import.

### 15.2 `scripts/import-legacy.ts`
```bash
npx tsx scripts/import-legacy.ts --source imports/export-admin.json --dry-run   # rapport, aucune écriture
npx tsx scripts/import-legacy.ts --source imports/export-admin.json --apply     # import réel
```
- Il accepte les trois formats : export admin JSON, dump SQL (chargé dans SQLite avec `node:sqlite`), JSON Wrangler.
- Il passe chaque voyage dans `scripts/legacy/upgrade.ts`, **copie TypeScript** de `upgrade()` (format 1 → 2, tarifs 8585 et 8080), pour lire exactement ce que lisait l'ancien site.
- **Correspondances** :
  | Ancien | Nouveau |
  |---|---|
  | `trip` | `trips` (`legacy_id`), arrêts, points (dont `extra`), sièges |
  | `start` / `limit` | `timestamptz` (UTC = Dakar) |
  | `group` + `code` + `owner` + `booker` | `bookings` (code UUID **haché**, `legacy_code_group`) |
  | `people[]` | `passengers` (`legacy_id`) avec `state` calculé : `cancel`, `noSeat`, `wait`, assis si `occupied()`, sinon `awaiting_payment` |
  | `history[]` | `payments` + `payment_allocations`, regroupés par `batch` ; `kind` déduit ; date + heure → `paid_at` ; référence absente → `LEGACY-<id>-<n>` ; `source = 'legacy'` |
  | `seat` | `trip_seats.passenger_id` |
  | `pending` + `report` | `payment_declarations` |
  | `refund` | `refunds` |
  | `moves` | `passenger_moves` |
  | `used` / `attendance` | `boarded_at` / `attendance` |
  | `review.scores` | `ratings` (`source = 'legacy'`) |
  | `cfg` | `public_settings` ; la photo base64 est téléversée dans Storage |
- **Idempotent** : relancer ne duplique rien (`legacy_id` unique).
- Le **rapport** du `--dry-run` liste : nombre de voyages, passagers et paiements ; références en double ; arrêts inconnus ; montants incohérents ; sièges en conflit. Rien n'est écrit tant qu'il reste une anomalie bloquante.
- **Écriture en une seule transaction**, via une fonction `system_import_legacy(jsonb)` réservée à `service_role`. Tout ou rien.

### 15.3 Bascule le jour J
1. Dans l'ancien admin, **dépublier** tous les voyages (fige les réservations).
2. Faire l'export, puis l'import en `--dry-run`, corriger, et l'import en `--apply`.
3. Vérifier les compteurs voyage par voyage.
4. Publier sur le nouveau site.
5. Diffuser le nouveau lien. Les anciens liens `/reservation?v=<id>` sont redirigés grâce à `trips.legacy_id`.

---

## 16. Correction des bugs et failles de l'audit

| Réf. | Problème | Correction |
|---|---|---|
| **S1** | E-mail admin codé en dur, un seul admin | Supabase Auth + table `admins` (owner / agent), inscriptions fermées (§8.1) |
| **S2** | Code confidentiel en clair, affiché à l'admin | bcrypt, jamais affiché, régénération, masquage dans la file WhatsApp et le journal (§8.2) |
| **S3** | L'admin envoie le JSON complet du voyage | Une RPC par action, validée et journalisée ; aucune écriture directe (§6, §7) |
| **S4** | Limitation de débit faible (seau `shared`) | IP Vercel hachée, seaux par action, par numéro et par réservation (§7.5) |
| **S5** | Tous les réglages renvoyés au public | `public_settings` / `private_settings` séparés (§4.4) |
| **S6** | Pas d'auteur dans le journal | `audit.log.actor_id` + libellé métier (§12) |
| **S7** | Contacts et URL codés en dur | Réglages + variables d'environnement, valeurs par défaut dans la migration 0009 (§13) |
| **S8** | Photo en base64 dans la base | Supabase Storage, image redimensionnée (§7.3) |
| **F1** | Verrou global (`log.id`) | Verrou **par voyage** (ou par départ) + contraintes d'unicité (§6) |
| **F2** | Écriture pendant un GET | Statuts dérivés, aucune écriture à la lecture (§5) |
| **F3** | `seats()` modifie les données en lisant | Siège stocké dans `trip_seats`, modifié seulement par les RPC |
| **F4** | Rien de planifié | `pg_cron` : notifications d'échéance, relances, résumé (§11) |
| **F5** | Heure de paiement saisie à la main | Préremplie avec l'heure de la déclaration, refusée si dans le futur, avertissement si antérieure à la réservation ; exacte avec un fournisseur (Phase 8) |
| **P1** | Photo base64 à chaque requête publique | URL Storage, réglages publics servis sans image |
| **P2** | Tous les voyages chargés à chaque requête | Requêtes ciblées et indexées (voyages ouverts seulement) |
| **P3** | Croissance sans limite | Purge planifiée ; journal par ligne au lieu de copies complètes |
| **P4** | Images lourdes (172 + 129 Ko) | Logo et bus extraits, `next/image`, icônes PNG (DESIGN §4) |
| **P5** | Police Inter non chargée | `next/font` |
| **B1** | BROM / BOROM | `brand_name` dans les réglages, utilisé partout |
| **B2** | Champ référence partagé entre fiches | Déclaration pour une sélection de passagers, un état par formulaire |
| **B3** | « Nouvelle demande » sans voyage | Lien vers `/reserver/<trip_id>` du passager |
| **B4** | Sièges indisponibles impossibles | `trip_seats.blocked_reason` + interface (§4.6) |
| **B5** | Points supplémentaires sans interface | Table `boarding_points` éditable (§4.6) |
| **B6** | Alertes WhatsApp jamais envoyées | File `outbound_messages` + envoi automatique + relances (§11) |
| **B7** | Acomptes mal comptés | Somme des répartitions `kind = 'deposit'` |
| **B8** | `deposit` et `minutes` en dur | Colonnes du voyage, copiées depuis les réglages |
| **B9** | Texte ambigu sur le délai | Textes réécrits (`lib/content`), cohérents avec la règle |
| **B10** | Délai de 5 min mal compris | Messages à chaque étape (§9.1) + case « J'ai compris » |
| **B11** | Dates sans fuseau | `timestamptz` + `lib/domain/time.ts` |
| **B12** | Mélange de styles hérités | Thème unique (DESIGN §1.6), anciens styles abandonnés |
| **B13** | Favicon générique | Icônes de marque générées (DESIGN §4) |
| **B14** | Heures affichées en UTC | Une seule fonction de formatage `Africa/Dakar` |
| **B15** | Identité du responsable en dur | `public_settings.manager_*` |
| **B16** | Déconnexion sans prévenir | Avertissement à 13 min + « Rester connecté » (§8.1) |
| **B17** | Statistiques d'avis toujours à 0 | Table `ratings` unique, moyenne publique réelle |
| **B18** | Tarif changé pendant la saisie : erreur obscure | La RPC relit le tarif ; erreur `BDT_FARE_CHANGED` avec l'ancien et le nouveau montant ; le formulaire se met à jour et redemande confirmation |

---

## 17. Périmètre v1 / v2 et découpage des phases

### 17.1 Périmètre
**v1** = une version complète et utilisable pour une vraie caravane, livrée vite. **v2** = ce qui peut attendre sans bloquer l'exploitation.

| Domaine | v1 | v2 |
|---|---|---|
| Portail passager | Tout le parcours : voyages, assistant en 5 étapes, explication de la règle des places, Wave / Orange Money / Mixx manuels, déclaration, Mes billets, siège, billet QR, reçu, informations, conditions, notes, guide, entraînement, partage | PWA installable (si le temps manque en fin de v1) |
| Back-office | Tableau de bord, voyages (échéances, arrêts, points, sièges bloqués, corbeille), passagers, versements, déclarations, « À traiter », liste d'attente, transfert, annulation, remboursement consigné, annulation d'un versement, pointage, contrôle des billets, finances, rappels, export, impression, réglages, équipe | — |
| Notifications | Centre de notifications, **alertes WhatsApp automatiques**, relance des échecs, envoi et régénération du code | **Résumé quotidien WhatsApp** |
| Journal d'audit | **Déclencheurs actifs dès la v1** ; page Journal **en lecture seule** | `admin_revert_action` (annuler une action) ; **reconstruction d'un voyage à une date** |
| Paiement en ligne | Tables `payment_intents` et `payment_provider_events` créées (vides) ; `record_payment` prêt pour la source `provider` | **Phase 8** : fournisseur (Wave Business, PayTech, PayDunya ou CinetPay) + webhooks |
| Tâches planifiées | `bdt-dispatch` (conditionnel), `bdt-maintenance`, `bdt-purge`, `keepalive` | `daily-summary` |
| Migration | `scripts/import-legacy.ts` + `docs/IMPORT.md` | — |

Ce qui est reporté en v2 ne demande **aucun changement de schéma** : les colonnes `private_settings.daily_summary_*`, la table `daily_summaries`, les tables de la Phase 8 et le journal complet existent dès la v1. La v2 n'ajoute que des fonctions et des écrans.

### 17.2 Phases

**Phase 2 — Mise en place**
- `git init`, premier commit de l'ancienne version telle quelle, puis `git mv` vers `legacy/` (deuxième commit).
- Next.js 16 + TypeScript strict + Tailwind 4 + shadcn/ui + ESLint + Prettier + Vitest + Playwright.
- CLI Supabase en dépendance du projet, `supabase init`, migrations écrites à la main :
  ```
  0001_extensions_types.sql      pgcrypto, pg_cron, pg_net, schémas private/audit, types énumérés
  0002_settings_admins.sql       admins, public_settings, private_settings, route_templates*
  0003_trips.sql                 trips, trip_stops, boarding_points, trip_seats (sans la clé vers passengers)
  0004_bookings_passengers.sql   bookings, passengers, passenger_moves
                                 + alter table trip_seats add foreign key (trip_id, passenger_id)
                                   references passengers (trip_id, id)
  0005_payments.sql              payment_declarations, declaration_passengers, payment_intents,
                                 payment_provider_events, payments, payment_allocations, refunds
  0006_notifications.sql         notifications, outbound_messages, daily_summaries, ratings, rate_limits
  0007_audit.sql                 audit.log + fonction de capture + déclencheurs sur toutes les tables métier
  0008_security.sql              revoke/grant, RLS, politiques de lecture admin, bucket Storage
  0009_reference_data.sql        lignes de réglages, modèles d'itinéraires (aucune donnée personnelle)
  0010_service_role_grants.sql   droits explicites de service_role (les projets récents ne les donnent plus d'office)
  seed.sql                       données fictives de démonstration (projet de test seulement)
  ```
- `.env.example`, `lib/server/env.ts`, thème Tailwind, police Inter, assets extraits, `docs/IMPORT.md`, début du README.
- Les deux projets Supabase en ligne, migrations appliquées au projet de test.

**Phase 3 — Logique métier**
- `lib/domain/*` + tests unitaires (cas 1 à 9, 23, 24, 29, 31 à 34, 37, 38).
- Migrations `0011_functions_core.sql` (aides internes, statuts, `record_payment`), `0012_functions_public.sql` (lecture publique, passager), `0013_functions_admin.sql`, `0014_functions_system.sql` + tests `sql` (PGlite, local) et `db` (en ligne : concurrence, PostgREST).

**Phases 4 à 7** — Portail public, back-office, WhatsApp / Excel / impression / QR (dont les jobs `pg_cron`, migration `0015_cron.sql`), Playwright et déploiement.

**v2** — Annulation d'une action et historique à une date ; résumé quotidien ; Phase 8 (paiement en ligne).

---

## 18. Décisions prises

1. **Rôles** : l'agent ne peut pas annuler une réservation (owner seulement), ni consigner un remboursement, ni annuler un versement.
2. **Référence de paiement** : unique tous moyens confondus, hors paiements annulés.
3. **Code confidentiel** : format `XXXX-XXXX` ; les anciens codes UUID restent valables après import.
4. **Code oublié** : génère un nouveau code, envoyé par WhatsApp au réservataire ; l'ancien cesse de fonctionner.
5. **Régions** : Supabase `eu-west-3` (Paris), Vercel `cdg1` (Paris).
6. **Pas de Docker** : deux projets Supabase en ligne, test et production (§14.1 bis).
7. **Tâches planifiées** : `pg_cron` n'appelle le site que s'il y a des messages à envoyer ; maintenance en SQL pur ; maintien en activité par la tâche quotidienne Vercel.
8. **Hébergement** : Vercel Pro obligatoire pour un usage commercial ; Supabase Pro recommandé en production (§13 bis).
9. **Périmètre** : v1 / v2 selon §17.1.

---

## 19. Écarts de réalisation

| Prévu | Réalisé | Raison |
|---|---|---|
| Session passager signée avec `jose` | HMAC-SHA256 avec `node:crypto` (`lib/security/token.ts`, testé) | Aucune dépendance de plus ; le jeton ne contient que des identifiants de réservation et une date d'expiration. |
| Connexion « Mes billets » : 5 **échecs** / 15 min par numéro | 6 **tentatives** / 15 min par numéro (réussies comprises) | `private.hit_rate_limit` compte chaque appel et ne sait pas « regarder sans compter ». Un passager honnête se connecte une ou deux fois : la limite reste confortable. |
| Temps réel Supabase (canaux `trip:` et `booking:`) | Actualisation douce : 15 s sur l'écran de confirmation pendant le délai de paiement, 30 s sur « Mes billets » | Aucun déclencheur Realtime n'a encore été écrit. Il pourra être ajouté par une nouvelle migration sans toucher aux pages. |
| Après réservation : redirection vers `/mes-billets?nouveau=1` | L'étape 5 de l'assistant affiche le code, le compte à rebours et les places en direct ; le cookie passager est déjà posé | Le code n'est montré qu'une fois : il doit rester à l'écran tant que le passager ne l'a pas copié ou téléchargé. |
| « Code oublié » : nouveau code envoyé par WhatsApp | Phase 4 : message honnête « appelez le responsable » ; rotation et envoi en Phase 6 | Générer un code sans pouvoir l'envoyer bloquerait le passager. |
| Reçu PDF du code | Reçu texte (`.txt`) téléchargeable ; billet imprimable avec QR en Phase 6 | Rien à charger côté client en Phase 4. |
| `Permissions-Policy` : caméra autorisée sur la page de contrôle | `camera=()` partout pour l'instant | La page de contrôle des billets arrive en Phase 6. |
| Anciennes adresses (`/reservation?v=…`, `?tab=…`) | Redirections permanentes dans `next.config.ts` | Next conserve le paramètre d'origine dans l'adresse d'arrivée : sans effet sur les pages. |
