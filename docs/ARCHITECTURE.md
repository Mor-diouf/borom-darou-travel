# Architecture — BOROM DAROU TRAVEL / UASZ (nouvelle version)

> Phase 1 (validée). Ce document fixe l'architecture cible avant toute ligne de code.
> Il s'appuie sur [AUDIT.md](AUDIT.md) (comportement de l'ancienne version) et [DESIGN.md](DESIGN.md) (identité visuelle).
> Le SQL ci-dessous est une **esquisse fidèle**. Il sera finalisé dans `supabase/migrations/` en Phase 2 (tables, RLS) et en Phase 3 (fonctions).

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
| Session passager | cookie signé (`jose`, HS256) | Pas de compte passager |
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
  | Connexion « Mes billets » | 10 / 15 min par IP · **5 échecs / 15 min par numéro** |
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
- **Session** : après connexion réussie, cookie httpOnly `bdt_passenger` signé (HS256, `PASSENGER_SESSION_SECRET`), contenant les `booking_id`, valable 12 h. Les actualisations ne renvoient plus le code. Après une réservation, le cookie est posé directement : le passager arrive sur « Mes billets » sans rien ressaisir.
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
