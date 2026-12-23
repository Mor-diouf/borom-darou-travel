# Audit de l'ancienne application — BOROM DAROU TRAVEL / UASZ

> Phase 0 de la refonte. Ce document décrit **ce que fait réellement** l'ancienne version (générée avec ChatGPT Sites : vinext + Cloudflare Workers + D1).
> L'ancien code est la source de vérité. Les références `fichier:ligne` renvoient au code d'origine.
> Où il se trouve : à la racine du dossier actuel. Il sera déplacé dans `legacy/` en Phase 2.

---

## Sommaire

1. [Vue d'ensemble technique](#1-vue-densemble-technique)
2. [Fonctionnalités côté passager](#2-fonctionnalités-côté-passager)
3. [Fonctionnalités côté administration](#3-fonctionnalités-côté-administration)
4. [Règles métier (valeurs exactes)](#4-règles-métier-valeurs-exactes)
5. [Statuts d'un passager](#5-statuts-dun-passager)
6. [Opérations de l'API](#6-opérations-de-lapi)
7. [Modèle de données actuel](#7-modèle-de-données-actuel)
8. [Notifications et WhatsApp](#8-notifications-et-whatsapp)
9. [Bugs, incohérences et failles](#9-bugs-incohérences-et-failles)
10. [Écarts entre le cahier des charges et le code](#10-écarts-entre-le-cahier-des-charges-et-le-code)
11. [Améliorations proposées](#11-améliorations-proposées)
12. [Questions à trancher avant la Phase 1](#12-questions-à-trancher-avant-la-phase-1)

---

## 1. Vue d'ensemble technique

| Élément | Ancienne version |
|---|---|
| Framework | vinext 1.0 beta (Next.js 16 sur Vite), React 19 |
| Hébergement | Cloudflare Workers (`worker/index.ts`), domaine `*.chatgpt.site` |
| Base | Cloudflare D1 (SQLite), 3 tables : `trips`, `records`, `log` |
| Auth admin | « Sign in with ChatGPT » : en-têtes `oai-authenticated-user-*` (`app/chatgpt-auth.ts`) + **une adresse Gmail codée en dur** (`app/service.js:8`) |
| API | 2 routes : `GET/POST /api/portal` (public), `GET/POST /api/trips` (admin). Un champ `op` choisit l'opération. |
| Pages | `/` et `/reservation` (même composant `app/page.jsx`), `/administration` |
| Bibliothèques embarquées | `app/qr.mjs` (générateur QR, 52 Ko), `public/scan.js` (jsQR, 257 Ko, lecture de QR), `public/zip.js` (fflate, pour générer le `.xlsx`) |
| Tests | `test.mjs` (règles du modèle) et `verify.mjs` (scénarios bout en bout sur SQLite en mémoire) |

### Fichiers spécifiques à ChatGPT/Cloudflare à supprimer

`app/chatgpt-auth.ts`, `.openai/hosting.json`, `cloudflare-env.d.ts`, `worker/`, `db/` (Drizzle D1), `drizzle/`, `examples/d1/`, `lib/connector-*`, `lib/connectors.ts`, `components/connector-error.tsx`, `scripts/` (Sites, wrangler, connector-preview), `vite.config.ts`, `verify.mjs` (couplé à D1).
Les imports `cloudflare:workers` se trouvent dans `app/service.js:4` et `db/index.ts:1`. Les liens `/signin-with-chatgpt` et `/signout-with-chatgpt` sont dans `app/administration/page.tsx` et `access.jsx`.

### Fonctionnement général

- **Tout l'état d'un voyage** (bus, tarifs, passagers, paiements) est un seul document JSON dans `trips.body`.
- Chaque lecture (`state()`, `service.js:12`) charge **tous** les voyages, y compris ceux supprimés et passés. Elle les « migre » (`upgrade()`), recalcule les échéances de solde et **peut écrire en base au milieu d'un GET**.
- Chaque écriture insère une ligne `log` avec `id = version + 1`. Cet identifiant sert de **verrou optimiste global** : deux écritures simultanées, même sur des bus différents, entrent en conflit et la seconde échoue (409).
- Le portail public interroge l'API toutes les **10 s**, « Mes billets » toutes les **15 s** et l'admin toutes les **8 s**.

---

## 2. Fonctionnalités côté passager

Sans compte, en accès libre. Navigation : **Accueil · Réserver · Mes billets · Information**.

### 2.1 Accueil (`page.jsx:82`)
- Bandeau « BROM DAROU TRAVEL / UASZ — Caravanes étudiantes » avec l'illustration du bus.
- Boutons « Réserver ma place », « Comment réserver ? » et « Nous contacter » (ce dernier ouvre l'onglet Information).
- La fenêtre « Comment réserver ? » propose trois choix : **Comment ça marche ?** (guide), **Apprendre à réserver** (simulation) et **Vérifier ma réservation** (Mes billets).
- Sous le bandeau, la liste « Caravanes disponibles » (la même que sur la page Réserver).

### 2.2 Liste des caravanes ouvertes (`page.jsx:90-94`)
- Un voyage est visible si `publié`, non supprimé, `fin des inscriptions > maintenant` et `départ > maintenant` (`model.js:118`).
- Tri par **numéro extrait du nom du bus** (« Bus 2 » avant « Bus 10 »), puis par date de départ, puis par nom (`busOrder`, `model.js:114`).
- Chaque carte affiche :
  - `Origine → Destination · Bus` ;
  - date de départ en toutes lettres, heure de Dakar (« Samedi 1er janvier 2027 à 18:00 ») ;
  - places **libres** sur la capacité ;
  - « Embarquement » (ou « Premier embarquement » depuis Dakar) : heure et lieu ;
  - **Rassemblement** : départ − 2 h ; **Solde** : départ − 1 h ; **Fin des inscriptions** ;
  - un bloc repliable « Tarifs et sièges » avec le tarif par arrêt et le plan des sièges (lecture seule, avec légende).
- Le bouton change selon l'état : « Choisir ce bus », « Liste d'attente » si le bus est complet, « Fermer le formulaire » s'il est ouvert.
- Message vide : « Aucun départ ouvert pour le moment. » avec un lien vers le contact.

### 2.3 Formulaire de réservation (`page.jsx:95-117`)
Le formulaire s'ouvre **dans la carte du bus**, sans étapes séparées.
1. **Prénom et nom du passager** (max. 90 caractères) et **téléphone** (exactement 9 chiffres). Le premier passager est le **réservataire** et le contact principal.
2. Champ caché `website` (**honeypot**) : s'il est rempli, la demande est refusée.
3. **Nombre de passagers** : 1 à 5. Pour les passagers 2 à 5 : nom, téléphone (9 chiffres).
4. Pour chaque passager, le sélecteur d'arrêt (`StopPicker`, `stops.jsx:4`) :
   - **depuis Ziguinchor**, l'arrêt est la destination ; l'embarquement se fait au lieu du voyage (`ENTRE-PAVILLON ABC`) ;
   - **depuis Dakar**, l'arrêt est le **lieu de montée** ; la destination est toujours Ziguinchor. Pour **Dakar**, il faut choisir parmi `Bountou Pikine / Station Total`, `Sédiment` et `Diamniadio`. Pour **Mbour**, le choix est `Pamecas` ou `Keur Balla` (Keur Balla bascule alors sur l'arrêt Keur Balla et son tarif) ;
   - les arrêts sans tarif (0) sont désactivés.
5. **Choix du siège** (repliable) : plan 4 colonnes. Un nouvel appui revient en placement automatique. On ne peut pas choisir deux fois le même siège dans le groupe. Pas de choix de siège en liste d'attente.
6. **Total** ; pour un groupe, détail par passager (tarif, acompte, solde).
7. **Règlement** : « Intégral » ou « Acompte de 1 500 F CFA par place » (règles en §4.3).
8. Encadré récapitulatif : rassemblement, échéance du solde, « Prévenez-nous avant » (départ − 12 h), suspension du solde, retenue de 1 500 F en cas d'annulation.
9. Case « Recevoir automatiquement mon code par WhatsApp » (seulement si l'envoi de code est configuré).
10. **Acceptation des 13 conditions**, avec lien vers la fenêtre des conditions. Pour un groupe, une **deuxième case** est obligatoire : « J'ai communiqué les conditions à toutes les personnes inscrites ». Les cases se décochent dès qu'un champ change (`page.jsx:17`).
11. **Moyen de paiement** : Wave, Orange Money ou Mixx by Yas.
12. Le bouton d'envoi change selon le cas : « Payer avec Wave ↗ » (bleu Wave), « Enregistrer et voir les instructions » (paiement manuel) ou « Rejoindre la liste d'attente ».

**Particularité Wave** (`page.jsx:46-62`) : un onglet vide s'ouvre **avant** l'appel API pour ne pas être bloqué par le navigateur. Il est ensuite redirigé vers le lien marchand Wave si toutes les fiches sont payables. Le lien Wave **ne contient pas le montant** : le passager doit le saisir lui-même.

Après l'enregistrement, le passager arrive sur **Mes billets** avec son code affiché.

### 2.4 « Mes billets » (`page.jsx:118-135`)
- Accès par **téléphone du réservataire + code confidentiel**. Le code est un UUID unique par groupe de réservation.
- Encadré « Conservez votre code confidentiel » : code affiché, bouton **Copier mon code** et **Télécharger mon reçu (.txt)**. Le reçu contient le code, chaque passager, son statut, son siège, le tarif et le montant versé.
- **Code oublié ?** : renvoi par WhatsApp vers le numéro du réservataire (3 codes les plus récents au maximum, 1 demande par numéro toutes les 5 minutes). Sinon, invitation à appeler le responsable.
- **Compte à rebours de 5 minutes** (MM:SS), dont la couleur change : vert > 2 min, orange > 1 min, rouge > 0, noir à 00:00 (`model.js:148`).
- Bloc « Régler ma réservation » :
  - Wave : bouton vers le lien marchand avec le montant à saisir ;
  - Orange Money / Mixx : numéro affiché, bouton « Copier le numéro », consignes de vérification du bénéficiaire ;
  - total demandé ; rappel qu'un versement groupé utilise la même référence sur chaque fiche.
- Une carte par passager :
  - nom, statut, bus, destination, date, point et heure d'embarquement ;
  - « Place attribuée · N » ou « Siège demandé · N (non garanti) » ;
  - tarif, versé, solde ;
  - **changement de siège** (`SeatChange`, `page.jsx:139`) : alerte si le siège demandé a été pris par un autre, choix d'une autre place libre ;
  - **échéance du solde** avec compte à rebours h/min/s ; si le solde est suspendu, un bouton WhatsApp pré-rempli demande la réouverture ;
  - **billet individuel avec QR** (`BDT:<id passager>`), téléchargeable en GIF et imprimable en PDF, si tout est payé et qu'une place est attribuée ;
  - « Paiement reçu sans place disponible. Ne payez pas à nouveau. » si le statut est `noSeat` ;
  - champ « Référence du versement effectué » et bouton **Signaler un paiement déjà effectué** (aussi possible après expiration) ;
  - « Réservation expirée » avec un bouton « Nouvelle demande ».
- Actualisation automatique toutes les 15 s et au retour sur l'onglet.

### 2.5 Information (`common.jsx:23`), en 5 onglets
1. **Identification du responsable** :
   - logo, photo et cadrage réglables ;
   - **Nom DIOP, Prénom Mame Thierno**, Responsable de BROM DAROU TRAVEL, UASZ, Étudiant en Master, Histoire et Civilisations ;
   - « Résidence — Kénia, à côté du CEM · Ville — Mbour » ;
   - lien Google Maps (point de rencontre, réglable) ;
   - **Appeler +221 78 309 78 13**, contact WhatsApp avec message pré-rempli, **lien du groupe WhatsApp**.
   - Tout cela est **codé en dur**, sauf la photo et la carte.
2. **Nos engagements** : 3 cartes (organisation transparente, voyage confortable et accessible, information rapide) et la signature « Votre confiance, notre responsabilité. Votre satisfaction, notre priorité. ». Le texte est remplaçable dans les réglages.
3. **Avantages** : 4 cartes (entre étudiants, embarquement à l'université, bagages gratuits — valises et matelas —, bus climatisés), plus un texte, une image et une vidéo HTTPS optionnels venant des réglages. Slogan : « Entre étudiants, voyageons mieux, dépensons moins ! ».
4. **Nos conditions** : les **13 conditions** en 4 sections dépliables, avec « Tout afficher » / « Tout réduire », l'encadré « L'essentiel à retenir » et des tableaux d'exemples (voir §4.9).
5. **Notes** : vote anonyme de 1 à 5 étoiles, un par navigateur (jeton dans `localStorage`). Libellés : Très mauvais, Acceptable, À améliorer, Bien, Excellent.

### 2.6 Guide « Comment ça marche ? » (`guide.jsx:52`)
- 5 étapes dépliables : Voyage et bus · Places et passagers · Paiement mobile (consignes propres à chaque moyen de paiement) · Vérification (explication des 9 statuts) · Billet et départ.
- Exemple de reçu fictif « vue du responsable ».
- **14 questions fréquentes** (`guide.jsx:36`).
- Bouton « Contacter le responsable sur WhatsApp ».

### 2.7 Mode « Apprendre à réserver » (`guide.jsx:80`)
Simulation en 4 étapes sans appel serveur :
1. départ fictif (Ziguinchor / Bignona) et bus fictif ;
2. passagers fictifs (Awa Exemple, Moussa Démo…), ajout d'amis (5 au maximum), plan de 5 sièges ;
3. choix acompte ou intégral et du moyen de paiement, compte à rebours réel de 5 min, numéro fictif `DEMO-000` ;
4. reçu fictif et exemple de message WhatsApp.

### 2.8 Partage (`common.jsx:15`)
Bloc « Partager le site » en bas de chaque page :
- lien (`/reservation?v=<idVoyage>` si un bus est sélectionné) ;
- **Copier le lien**, **Partager sur WhatsApp**, **QR code** téléchargeable.

Liens profonds : `?tab=conditions|notes|mine|guide|demo` et `?v=<idVoyage>`.

---

## 3. Fonctionnalités côté administration

Une seule page `/administration`, avec des fenêtres superposées.

### 3.1 Accès (`administration/layout.tsx`, `access.jsx`)
- Session ChatGPT + **comparaison avec une adresse e-mail unique codée en dur**. Il n'y a qu'un seul administrateur possible.
- Page d'accès refusé : aide pour ouvrir le lien hors de WhatsApp, passage forcé vers Chrome sur Android, copie du lien.
- **Déconnexion automatique après 15 minutes sans clic ni touche** (`page.tsx:26`).

### 3.2 Tableau de bord d'un voyage (`page.tsx:93-107`)
- En-tête : bus, trajet, statut de publication, date de départ, embarquement, lieu, fin des inscriptions, rassemblement, solde.
- **Indicateurs** : Capacité · Places confirmées · Acomptes actifs · Disponibles · Total encaissé · Acomptes reçus.
- Note anonyme moyenne (x,x / 5 · N avis).
- Alerte « Paiement reçu sans place · transfert ou remboursement à traiter », avec la liste des personnes concernées.
- Bouton « Place libre · contacter le prochain passager en attente » (premier inscrit en attente).
- Repliables :
  - **Évaluations** (anciennes notes par passager) ;
  - **Passagers par arrêt** (et par point d'embarquement au départ de Dakar) ;
  - **Registre des acceptations** : pour chaque fiche, la version des conditions, le type d'acceptation (individuelle / collective / recueillie par le responsable), la date et le **code d'accès en clair**.

### 3.3 Liste des passagers
- Tri par ordre de passage sur le trajet (index de l'arrêt × 10 + rang du point d'embarquement à Dakar, `model.js:6`).
- **Recherche** par nom ou par chiffres du téléphone.
- **Filtres** :
  - arrêt ;
  - statut : Places confirmées, Acompte, Non payé, En attente de paiement, Paiement à vérifier, Paiement du solde suspendu, Solde restant, Liste d'attente ;
  - lieu d'embarquement.
- Colonnes : Passager (avec initiales), Téléphone, Destination, Tarif, Solde, Statut (pastille de couleur).
- Signalement « ⚠ À corriger » si l'arrêt n'existe plus dans le voyage.
- Repliables « Réservations expirées » et « Historique des inscriptions annulées ».

### 3.4 Gestion des voyages
- **Mes voyages** : liste de tous les voyages (places libres ou « Voyage passé »), **Supprimer** (corbeille) et **Corbeille** avec **Restaurer**. Un voyage restauré redevient privé.
- **Nouveau voyage / Modifier le voyage** (`page.tsx:117-122`) :
  - sens du trajet ; impossible de l'inverser s'il y a des passagers actifs ;
  - nom du bus, **capacité** (1 à 200) ;
  - heure d'embarquement, lieu de départ ;
  - **départ effectif** et **limite de confirmation**, qui doit précéder le départ ;
  - case **« Autoriser la publication »** ;
  - **éditeur des arrêts** : renommer (bloqué si l'arrêt est utilisé), tarif, monter, descendre, supprimer (bloqué si utilisé), ajouter (tarif par défaut 8 000) ;
  - les grilles tarifaires des deux sens sont mémorisées séparément (`grids`).
- Interdiction de programmer deux fois le même bus à la même heure.

### 3.5 Fiche passager (`page.tsx:123-132`, `manage.jsx:26`)
- **Ajout manuel** : nom, téléphone (format sénégalais, 221 facultatif), arrêt et point. Case obligatoire « Je confirme avoir recueilli l'accord du passager sur les 13 conditions ».
- **Enregistrer un versement** :
  - « Acompte » (1 500, seulement s'il n'y a eu aucun versement) ou « Règlement intégral » du solde ;
  - moyen de paiement, date, heure (Dakar), **référence obligatoire** ;
  - case « J'ai vérifié la réception de X sur Y ».
- Historique des versements.
- Si le solde est en cours : échéance affichée, **« Nouvelle échéance individuelle »** (réouvrir ou modifier), **« Suspendre le paiement »**.
- **Rejeter la déclaration non vérifiée**.
- **Sortie de liste d'attente** : « Proposer la place libérée » donne un nouveau délai de 5 min.
- **Paiement commun** du groupe : cocher les membres couverts, moyen, référence unique, date et heure, puis bouton « Acomptes et soldes » ou « Intégralité ». Toutes les lignes partagent un identifiant `batch`.
- **Billet** et **pointage** : Présent / Absent / En retard / **Embarqué** (valide le billet une seule fois, irréversible) / Non embarqué.
- **Messages WhatsApp manuels** (`wa.me`) avec 9 modèles :
  - Confirmation de réservation ;
  - Rappel de paiement ;
  - Rappel du solde ;
  - Modification des horaires ;
  - Changement de bus ;
  - Report du voyage ;
  - Annulation du voyage ;
  - Rappel de l'heure d'embarquement ;
  - Remerciement après le voyage.
- Lien « Préparer la confirmation WhatsApp » quand tout est payé.
- **Transfert vers un autre bus** de même sens : nouveau tarif, solde et trop-perçu affichés.
- **Annuler la réservation** avec un motif, sans remboursement automatique.

### 3.6 Sièges, billets et partage (`manage.jsx:60`)
- Plan des sièges du bus.
- **Vérification d'un billet** par numéro ou par **photo du QR** (jsQR). Elle refuse un billet invalide, non soldé ou déjà utilisé.
- Pour les annulés ayant payé : **« Consigner un remboursement déjà effectué »**. Le montant proposé est `versé − 1 500` ; il doit être compris entre 1 et le montant versé.

### 3.7 Finances (`manage.jsx:19`)
- Périmètre : **bus**, **voyage** (tous les bus de même départ et même sens), **mois** ou **année**.
- Indicateurs : Passagers, Disponibles, Confirmées, À valider, Attendu, Encaissé, Acomptes, Soldes.

### 3.8 Rappels (`page.tsx:116`)
Liste des passagers avec un solde dû et non suspendu, chacun avec un lien WhatsApp de relance pré-rempli (montant et échéance).

### 3.9 Export (`page.tsx:85-87, 115`)
Il porte sur la liste **filtrée** :
- **CSV** (séparateur `;`, BOM UTF-8, protection contre l'injection de formules) ;
- **Excel** ;
- **Excel chauffeur sans montants** (8 premières colonnes) ;
- **Impression / PDF**.

Colonnes : Bus, Origine, Départ, Embarquement, Lieu, Nom, Téléphone, Destination, Tarif, Versé, Solde, Réservation (statut).

### 3.10 Centre de notifications (`center.jsx`)
- Liste des 150 dernières alertes, non lues mises en évidence, bouton **Tout marquer comme lu**, compteur sur le bouton.
- Indique si WhatsApp est configuré ; **Activer / Désactiver WhatsApp**.
- Pour chaque alerte : état d'envoi WhatsApp et bouton **« Autoriser et envoyer »** (relance).

### 3.11 Informations et journal (`manage.jsx:6`)
- **Réglages** :
  - numéros **Orange Money** et **Mixx by Yas** (9 chiffres) ;
  - **photo du responsable** (≤ 700 Ko, stockée en base64), cadrage vertical, zoom, masquer ;
  - point de rencontre Google Maps ;
  - texte « Notre engagement » ;
  - texte « Avantages » ;
  - image HTTPS, vidéo HTTPS.
- **Sauvegardes par jour** : restaure la dernière version de chaque bus ou réglage modifié ce jour-là.
- **Journal et restauration** : les 120 dernières actions. Chaque action peut être annulée en restaurant l'état d'avant, pour les bus concernés. Les champs `used` (embarqué) et `review` sont préservés.

---

## 4. Règles métier (valeurs exactes)

### 4.1 Trajets, arrêts et tarifs (`model.js:1-16`)

Ordre des arrêts depuis Ziguinchor :

| # | Arrêt | Tarif par défaut |
|---|---|---|
| 0 | Ziguinchor (origine) | — |
| 1 | Poste Keur Ayib | 8 000 F |
| 2 | Nioro du Rip | 8 000 F |
| 3 | Ndoffane | 8 000 F |
| 4 | Kaolack | 8 000 F |
| 5 | Fatick | 8 000 F |
| 6 | Niongolor | 8 000 F |
| 7 | Diouroup | 8 000 F |
| 8 | Keur Martin | 8 500 F |
| 9 | Tattaguine | 8 500 F |
| 10 | Ndiosmone | 8 500 F |
| 11 | Thiadiaye | 8 500 F |
| 12 | Sandiara | 8 500 F |
| 13 | Louly | 8 500 F |
| 14 | Keur Balla | 8 500 F |
| 15 | Mbour (affiché « Mbour (Pamecas) » au départ de Dakar) | 8 500 F |
| 16 | Dakar | 8 500 F |

- Règle : **les 7 premiers arrêts après Ziguinchor à 8 000 F, les suivants à 8 500 F**.
- **Sens Dakar → Ziguinchor** : même liste **inversée** (Dakar … Poste Keur Ayib). L'arrêt est alors le **lieu de montée** et la destination est toujours Ziguinchor.
- Les tarifs sont **modifiables par voyage**. Le tarif d'un passager est **figé à l'inscription** (`p.price`) : un changement de tarif ne touche pas les inscrits.
- Valeurs par défaut :
  - départ de Ziguinchor : **17:30**, `ENTRE-PAVILLON ABC` ;
  - départ de Dakar : **15:30**, `Bountou Pikine / Station Total`.
- Points d'embarquement (`boarding`, `model.js:5`) :
  - depuis Ziguinchor : le seul lieu du voyage ;
  - depuis Dakar, arrêt Dakar : `Bountou Pikine / Station Total`, `Sédiment`, `Diamniadio` ;
  - arrêt Mbour : `Pamecas` ;
  - autres arrêts : le nom de l'arrêt.
- Normalisation : `Mbour (Pamécas)` et `Mbour (Pamecas)` deviennent `Mbour`.
- Migrations historiques : les tarifs erronés 8 585 et 8 080 sont corrigés en 8 500 et 8 000 (`model.js:22-23`).

### 4.2 Capacité et places
- Capacité entre **1 et 200**.
- **Places libres = capacité − passagers « occupant » une place** (`summary`, `model.js:54`).
- Un passager **occupe une place** (`occupied`, `model.js:96`) si toutes ces conditions sont vraies :
  - il n'est ni annulé, ni « sans place » (`noSeat`), ni en liste d'attente ;
  - il a versé `paid > 0` et `paid ≥ min(tarif, minimum)` (minimum = **1 500**) ;
  - la somme des versements **vérifiés** (ou hérités) est ≥ `paid`.
- ⚠ **Une réservation non payée ne bloque aucun siège**, même pendant les 5 minutes. Une déclaration de paiement « à vérifier » non plus. Le guide le dit : « Une demande en attente ne réduit pas le nombre de places libres ».
- **Plan** : 4 sièges par rangée, allée après le 2ᵉ siège. Les sièges sont numérotés de 1 à la capacité.
- **Attribution** (`seats`, `model.js:99`) : on place d'abord ceux qui ont déjà un siège, sur leur siège ou leur choix ; si c'est pris, on prend le premier siège libre. État du siège : `Confirmée` si soldé, `Acompte` sinon.
- **Sièges « demandés »** : sièges choisis par des réservations non payées et non expirées. Ils sont affichés en violet mais restent libres.

### 4.3 Paiement
- **Moyens** : `Wave`, `Orange Money`, `Mixx by Yas`.
- **Acompte = 1 500 F par place**. Il est **forcé côté serveur**, quelle que soit la valeur enregistrée (`service.js:19, 253`).
- L'acompte n'est possible **que si** :
  - maintenant < **départ − 1 h** (il n'y a pas de date d'acompte distincte) ;
  - le voyage n'est pas en liste d'attente ;
  - **chaque** passager a un tarif **> 1 500**.
- **Montants acceptés pour un versement** (`pay`, `model.js:80`) : **exactement** le solde restant, **ou** exactement 1 500 s'il n'y a eu aucun versement et que le solde dépasse 1 500. Aucun autre montant partiel n'est possible.
- Un versement doit être **vérifié** (case cochée par l'admin), avoir une **date**, un moyen valide, un montant entier > 0 et une **référence** (1 à 90 caractères, espaces retirés).
- **Une seule référence par versement**, unique **dans toute la base** (comparaison sans tenir compte de la casse). Exception : le même `batch` (paiement commun d'un groupe). Une réutilisation crée la notification « Tentative de double paiement » et renvoie un 409.
- Un seul nouveau versement par passager et par enregistrement.
- **Wave** : lien marchand `https://pay.wave.com/m/M_sn_HNTvXpSfHYsb/c/sn/`, sans montant ; consigne de vérifier que les frais affichés sont de 0 F.
- **Orange Money / Mixx** : numéro venant des réglages, paiement manuel.
- **Déclaration par le passager** (`declare`) : impossible si le solde est suspendu, si une déclaration est déjà en attente ou si tout est payé. Le statut passe à « Paiement à vérifier ». Une déclaration **après expiration** est acceptée mais marquée `late`.

### 4.4 Délai de 5 minutes et expiration
- À la réservation : `until = maintenant + 300 000 ms` (**5 min**).
- **Expirée** (`expired`, `model.js:51`) si : non annulée, pas en liste d'attente, pas de déclaration en attente, rien versé, et `until ≤ maintenant`. Le calcul se fait **à la lecture** ; aucune tâche planifiée ne tourne.
- Une fiche expirée ne compte plus (ni doublon, ni quota de 5), mais reste en base.
- Si l'admin valide un paiement sur une fiche expirée ou tardive **et** qu'il n'y a plus de place, **ou** qu'une autre fiche active a le même nom et le même téléphone, la fiche devient **« Paiement reçu · sans place »** (`noSeat`) et une alerte s'affiche.

### 4.5 Priorité sur un siège
- Seuls les **premiers versements** comptent ; un solde ne change jamais la priorité (`prioritize`, `model.js:180`).
- `claimAt` = **date + heure du versement** saisies par l'admin.
- Le plus ancien versement obtient le siège choisi. Il peut **déloger** un titulaire dont le versement est plus récent, sauf si ce titulaire a déjà embarqué ou si le départ est passé.
- Le passager délogé reçoit le premier siège libre. Une notification « Siège à revoir » est créée et l'admin voit un avertissement « Prévenez le passager ».
- À heure égale, la première validation l'emporte.
- Le passager peut ensuite **changer de siège** dans Mes billets, sans frais, avant le départ (`chooseSeat`). Pour un passager qui occupe déjà une place, le changement remet `claimAt` à l'heure actuelle.

### 4.6 Limites et doublons
- **5 places au maximum par réservataire** (téléphone du réservataire) **par départ**. Un départ = même date-heure **et** même sens, **tous bus confondus**. Les fiches annulées et expirées ne comptent pas.
- **Doublon interdit** : même identité (9 derniers chiffres du téléphone + nom en minuscules aux espaces normalisés) sur le même départ, tous bus confondus. Les fiches `noSeat` et `late` sont exclues.
- **Même bus et même date-heure** : interdit (nom du bus comparé sans tenir compte de la casse).
- Le premier passager du formulaire doit être le réservataire (même nom, même téléphone).

### 4.7 Liste d'attente
- Si **places libres < nombre de passagers demandés**, **tout le groupe** passe en liste d'attente : pas de délai, pas de siège, pas de paiement demandé (« ne payez pas encore »).
- Le client doit envoyer le même indicateur `wait` que le serveur ; sinon : « Disponibilité modifiée. Actualisez le voyage. »
- L'admin libère un passager (« Proposer la place libérée ») : il sort de la liste d'attente avec un nouveau délai de 5 min. Le tableau de bord indique le prochain en attente (premier arrivé).

### 4.8 Échéances du solde
| Échéance | Valeur |
|---|---|
| Rassemblement | départ − **2 h** |
| Solde à régler | départ − **1 h** (`limitAt`) |
| Prévenir d'un empêchement | départ − **12 h** |
| Fin des inscriptions | `limit`, saisie par l'admin, doit être < départ |
| Acompte possible jusqu'à | départ − 1 h |

- **Suspension** (`locked`, `model.js:163`) : acompte versé, solde non payé, non annulé, pas en attente, pas `noSeat`, **et** soit maintenant ≥ échéance (`reopenUntil` ou départ − 1 h), soit suspension manuelle (`manualHold`).
- Suspendu : **place et acompte conservés**, déclaration de paiement bloquée, bouton « Demander la réouverture » par WhatsApp.
- L'admin peut **réouvrir** avec une nouvelle échéance individuelle future, ou **suspendre** manuellement.
- Le passage d'un état à l'autre (suspendu / réouvert) est recalculé **à chaque lecture** et écrit en base, avec les notifications « Paiement du solde suspendu » / « réouvert ».

### 4.9 Annulation et remboursement (13 conditions, `rules.jsx`)
- **Annulation volontaire** : retenue de **1 500 F par personne**. L'acompte seul n'est donc pas remboursable.
- Exemples du tableau :
  - tarif 8 000 → acompte 1 500, solde 6 500 ;
  - versé 8 000 → retenue 1 500, remboursé 6 500 ;
  - versé 1 500 → remboursé 0.
- **Annulation tardive après paiement intégral** : un report vers une prochaine caravane peut être proposé. Avec un acompte seulement, l'acompte est perdu.
- **Arrêt dépassé par erreur du bus** : réaffectation gratuite dans un autre bus **ou remboursement intégral sans retenue**.
- Dans l'application, l'annulation et le remboursement sont **deux actions séparées**. Le remboursement est **consigné** (déjà effectué hors application) : montant entre 1 et le montant versé.
- Mention légale stockée sur chaque fiche (`terms`, `model.js:86`) et version des conditions `policy = 'BDT-13-v2'`.

Les 13 conditions :
1. Ponctualité (rassemblement 2 h avant)
2. Bagages
3. Présence à l'appel
4. Retardataires
5. Acompte
6. Délai du solde
7. Empêchement et report
8. Annulation et remboursement
9. Arrêt dépassé
10. Disponibilité et communication
11. Bonne conduite
12. Objets interdits
13. Documents de voyage

### 4.10 Transfert vers un autre bus (`move`, `model.js:141`)
- Même sens obligatoire, autre voyage, au moins 1 place libre dans le bus d'arrivée. Le passager ne doit être ni annulé ni embarqué, et son arrêt doit avoir un tarif dans le bus d'arrivée.
- Le tarif est **recalculé** ; le trop-perçu devient un `credit` (le contrôle accepte `versé ≤ tarif + crédit`).
- Le siège est réinitialisé et l'historique est enregistré dans `moves` (bus, date, ancien tarif).

### 4.11 Billet et embarquement
- Billet disponible si : non annulé, pas `noSeat`, **versé ≥ tarif**.
- Le QR contient `BDT:<uuid passager>`.
- « Embarqué » enregistre `used` (horodatage). Une fois embarqué, la fiche ne peut plus revenir en arrière (« Historique protégé ») et le billet ne peut plus être revalidé.

### 4.12 Limitation de débit et anti-abus
- **25 requêtes par minute et par IP** (IP hachée) sur toutes les opérations POST publiques (`limit`, `service.js:79`).
- **Récupération de code** : 1 par numéro toutes les 5 minutes.
- Taille maximale du corps : 9 000 octets en public, 1,8 Mo en admin.
- Refus si `Content-Type` n'est pas JSON ou si `Sec-Fetch-Site` vaut `cross-site` ou `same-site` (protection CSRF).
- Honeypot `website`.
- Vote étoiles : jeton UUID par navigateur, une seule voix par jeton.

### 4.13 Alertes de remplissage
Une alerte est créée quand le nombre de places libres franchit un seuil (`service.js:303`) :

| Places libres | Alerte |
|---|---|
| ≤ 10 | « Bus bientôt complet » |
| ≤ 5 | « Dernières disponibilités » |
| ≤ 2 | « Dernières places » |
| 0 | « Bus complet » |

### 4.14 Heure
- Dates stockées en texte `AAAA-MM-JJTHH:mm` **sans fuseau** et interprétées comme UTC. Cela fonctionne **uniquement parce que Dakar est en UTC+0 sans heure d'été**.
- Affichage en `fr-FR` avec `timeZone: 'Africa/Dakar'`, « 1 » remplacé par « 1er ».

---

## 5. Statuts d'un passager

Ordre de priorité de `label()` (`model.js:95`) :

| Statut affiché | Condition |
|---|---|
| Remboursé | annulé et remboursement consigné |
| Annulé | annulé |
| Paiement reçu · sans place | `noSeat` |
| Liste d'attente | `wait` |
| Paiement du solde suspendu | `suspended` et acompte partiel |
| Réservation expirée | `expired()` |
| Paiement à vérifier | `pending` (déclaration envoyée) |
| Payé · Confirmé | versé ≥ tarif |
| Acompte confirmé | versé > 0 et place occupée |
| Montant insuffisant | versé > 0 sans place occupée |
| En attente de paiement | délai de 5 min en cours |
| Non payé | autre cas |

Couleurs du tableau admin : non payé en rouge (`s0`), à vérifier en orange (`s1`), acompte en bleu (`s2`), payé en vert (`s3`).
Statut synthétique (`status()`) : `Places confirmées` / `Acompte` / vide.

---

## 6. Opérations de l'API

### 6.1 Public — `/api/portal`
| Méthode / op | Entrée | Effet |
|---|---|---|
| `GET` | — | Voyages ouverts (`publicTrip` : sans aucun nom ni téléphone), réglages **complets** (`cfg`, y compris la photo en base64), `codeDelivery`, heure serveur |
| `reserve` | `id, phone, booker, rows[1..5]{name, phone, stop, point, price, choice}, method, partial, wait, accept, agree, policy, website, sendCode` | Crée les fiches. Renvoie `code` et `rows`, et envoie éventuellement le code par WhatsApp. |
| `lookup` | `phone, code` | Fiches du groupe (vue passager, avec le plan des sièges) |
| `chooseSeat` | `phone, code, person, number` | Choix ou changement de siège |
| `declare` | `phone, code, person, ref` | Signale un paiement : statut « à vérifier » et notification |
| `recover` | `phone` | Renvoie jusqu'à 3 codes par WhatsApp. Répond toujours `ok` (ne révèle rien). |
| `stars` | `score 1..5, token uuid` | Vote anonyme |

### 6.2 Admin — `/api/trips`
| Méthode / op | Effet |
|---|---|
| `GET` | Tout : voyages, corbeille, réglages, 120 dernières entrées du journal, 30 derniers jours sauvegardés, 150 dernières notifications, nombre de non lues, état WhatsApp, statistiques des notes |
| *(défaut, `save`)* | **Remplace le JSON complet d'un voyage** envoyé par le client. Le serveur contrôle seulement : historique des versements non modifié, `used` non annulé, tarif figé si payé, 1 nouveau versement max par passager, référence unique, arrêts et tarifs valides, consentement pour un ajout manuel, priorité, `noSeat`. |
| `balance` | Réouvre (`until`) ou suspend (`hold`) le solde d'un passager |
| `move` | Transfert vers un autre bus |
| `removeTrip` / `restoreTrip` | Corbeille |
| `settings` | Enregistre les réglages (numéros sur 9 chiffres) |
| `daily` | Restaure la sauvegarde d'un jour |
| `restore` | Restaure l'état d'avant une entrée du journal |
| `seen` | Marque les notifications comme lues jusqu'à un identifiant |
| `toggle` | Active ou désactive l'envoi WhatsApp |
| `retry` | Envoie ou renvoie une notification WhatsApp |

Les actions « annuler », « rembourser », « pointer », « rejeter une déclaration », « sortir de liste d'attente », « paiement commun » et « ajouter un passager » passent toutes par le `save` générique : le client modifie le JSON et le serveur le valide en partie.

Opération absente bien que testée : `review` (avis par passager) a été remplacée par `stars`. `service.js:177` répond « Utilisez la rubrique Notes. ».

---

## 7. Modèle de données actuel

### 7.1 Tables D1
```sql
trips   (id TEXT PK, rev INTEGER, body TEXT)        -- un voyage = un JSON
records (id TEXT PK, body TEXT)                      -- clé/valeur fourre-tout
log     (id INTEGER PK, stamp TEXT, action TEXT, body TEXT)  -- journal + verrou global
```

### 7.2 `trips.body` (format 2)
```text
id, rev, format: 2, routeV2: true
origin: 'Ziguinchor' | 'Dakar'
bus, cap, start ('AAAA-MM-JJTHH:mm'), limit, board ('HH:mm'), place
published: bool, removedAt: ISO | null
deposit (forcé à 1500), minutes (inutilisé)
stops: [{id, name, fare}]            -- grille du sens courant
grids: {Ziguinchor: stops[], Dakar: stops[]}
priorRoute: {stops, grids}           -- ancienne grille avant migration
extra: 'lieu1;lieu2'                 -- points supplémentaires (aucune interface pour le saisir)
people: Passenger[]
```

### 7.3 Passager (`people[]`)
| Groupe | Champs |
|---|---|
| Identité | `id`, `name`, `phone`, `owner` (tél. du réservataire), `booker`, `group` (uuid du groupe), `code` (**en clair**, partagé par le groupe), `collective`, `manual` |
| Trajet | `stop`, `point`, `destination`, `price` (figé), `legacyRoute` |
| Paiement | `paid`, `minimum`, `want` (montant demandé : 1500 ou tarif), `method`, `history[]`, `credit`, `refund`, `refundAt` |
| Versement (`history[]`) | `amount`, `method`, `ref`, `date` (AAAA-MM-JJ), `hour` (HH:mm), `verified`, `deposit`, `batch`, `legacy` |
| Délai | `until`, `timerV2`, `accepted` (ISO) |
| Déclaration | `pending`, `report` (référence), `reportAt`, `late` |
| Siège | `choice`, `seat`, `claimAt` |
| États | `wait`, `noSeat`, `suspended`, `manualHold`, `reopenUntil`, `exception`, `cancel`, `cancelAt`, `reason` |
| Conditions | `terms`, `policy`, `consent` |
| Transferts | `moves[] {bus, from, at, price}` |
| Embarquement | `attendance`, `used` (ISO) |
| Avis (ancien) | `review {scores[], text}` |

### 7.4 Clés de `records`
| Clé | Contenu |
|---|---|
| `settings` | JSON des réglages : `orangeNumber`, `mixxNumber`, `waveNumber` (sans interface), `photo` (dataURL), `y`, `zoom`, `map`, `intro`, `perks`, `image`, `video` |
| `wa` | `'1'` / `'0'` (WhatsApp activé) |
| `notice:<ms>:<uuid>` | `{id, at, title, body, delivery, read}` |
| `day:<AAAA-MM-JJ>:<idVoyage \| settings>` | Copie complète du voyage ou des réglages en fin de journée |
| `lim<minute>:<hash ip>` | Compteur de limitation de débit |
| `recovery:<tranche 5 min>:<tél>` | Verrou de récupération de code |
| `ballot:<uuid>` | Jeton de vote déjà utilisé |
| `stars:<1..5>` | Nombre de votes pour cette note |

### 7.5 `log.body`
`{trips: [état AVANT l'action des voyages modifiés], cfg: réglages d'avant | null}`. On y trouve des copies complètes, **codes confidentiels compris**.

---

## 8. Notifications et WhatsApp

### 8.1 Notifications internes
Titres possibles :
- Paiement à vérifier, Paiement signalé après expiration ;
- Paiement intégral confirmé, Nouvel acompte confirmé, Complément confirmé, Réservation collective confirmée ;
- Paiement reçu sans place disponible, Paiement vérifié après expiration, Tentative de double paiement ;
- Bus complet, Dernières places, Dernières disponibilités, Bus bientôt complet ;
- Siège à revoir ;
- Paiement du solde suspendu / réouvert ;
- `WhatsApp · Échec` / `WhatsApp · État incertain`.

### 8.2 WhatsApp Cloud API (Meta, `graph.facebook.com/<version>/<phoneId>/messages`)
| Usage | Variables | Destinataire | Paramètres du modèle |
|---|---|---|---|
| Alerte admin | `WA_TOKEN`, `WA_PHONE_ID`, `WA_VERSION` (`vN.N`), `WA_TEMPLATE`, `WA_LANGUAGE` | **numéro codé en dur 221783097813** | 3 : titre, corps, URL admin (**URL `chatgpt.site` codée en dur**) |
| Code du passager | idem + `WA_CODE_TEMPLATE` | `221` + téléphone du réservataire | 1 : le code |

- États d'envoi : `Désactivé` → `À envoyer` → `Transmission` (verrou) → `Accepté par Meta` | `Échec` | `État incertain · vérifier chez Meta`.
- Délais d'attente : 7 s (alerte), 5 s (code).
- ⚠ **Les alertes admin ne partent jamais automatiquement.** `dispatch()` n'est appelé que par l'opération `retry` (bouton « Autoriser et envoyer »). Les alertes restent « À envoyer » jusqu'au clic.
- Corps d'une alerte de paiement : nom de l'entreprise, bus et date, contact, une ligne par passager (nom, téléphone, trajet, tarif, statut), places confirmées, tarif, versement, solde, moyen, référence, date et heure, heure de vérification, places restantes.

### 8.3 Messages manuels
Liens `wa.me` pré-remplis : relances, confirmation, 9 modèles et demande de réouverture par le passager.

---

## 9. Bugs, incohérences et failles

### 9.1 Sécurité
| # | Gravité | Constat | Emplacement |
|---|---|---|---|
| S1 | Haute | **Adresse e-mail de l'administrateur codée en dur**. Un seul admin possible, impossible à changer sans redéployer. | `service.js:8` |
| S2 | Haute | **Code confidentiel stocké en clair**. Il est recopié dans le journal, dans chaque sauvegarde quotidienne et affiché dans l'admin (« Accès du réservataire », « Aide · Code oublié »). | `model.js:128`, `manage.jsx:34,81` |
| S3 | Haute | **L'admin envoie le JSON complet du voyage** et le serveur ne valide que partiellement. Toute modification non contrôlée passe : `refund`, `credit`, `noSeat`, `wait`, `cancel`, `code`, `owner`… Pas de traçabilité champ par champ. | `service.js:232-294` |
| S4 | Moyenne | Limitation de débit par IP avec repli sur la clé `'shared'` si l'en-tête est absent : tous les visiteurs se retrouvent alors dans le même seau. Nettoyage aléatoire (4 %). | `service.js:80,86` |
| S5 | Moyenne | **Tous les réglages sont renvoyés au public** (`cfg`). Un futur champ sensible ajouté aux réglages fuiterait. | `service.js:77` |
| S6 | Moyenne | Pas de journal d'audit nominatif : l'action est tracée, pas son auteur (un seul admin). | `service.js:318` |
| S7 | Faible | Numéro du responsable, lien du groupe WhatsApp, URL du site et lien Wave **codés en dur** à plusieurs endroits. | `common.jsx`, `rules.jsx`, `guide.jsx`, `service.js:43-44` |
| S8 | Faible | La photo du responsable est stockée en base64 dans la base (pas de stockage de fichiers). | `manage.jsx:9` |

### 9.2 Fiabilité et concurrence
| # | Constat | Conséquence |
|---|---|---|
| F1 | **Verrou global** via `log.id = version + 1` : toute écriture concurrente, même sur un autre bus, échoue. | À l'ouverture des inscriptions, de nombreuses réservations simultanées échouent avec « Données modifiées ou invalides. Actualisez la page. » |
| F2 | **Un `GET` peut écrire** (recalcul des suspensions dans `state()`), avec relance unique en cas de conflit. | Les lectures publiques toutes les 10 s par visiteur entrent en concurrence avec les réservations. |
| F3 | `seats()` **modifie** `p.seat` pendant les lectures et les contrôles. | Effets de bord difficiles à prévoir. |
| F4 | Expiration à 5 min et échéances calculées **uniquement à la lecture**. Aucune tâche planifiée. | Si personne ne consulte, rien n'est recalculé (sans gravité car tout est recalculé à la lecture suivante, mais aucune notification n'est envoyée au bon moment). |
| F5 | La priorité de siège repose sur **l'heure saisie à la main** par l'admin. | Erreur de saisie = mauvaise attribution. |

### 9.3 Performance (connexions lentes)
| # | Constat |
|---|---|
| P1 | **La photo (jusqu'à ~930 Ko en base64) est renvoyée à chaque `GET /api/portal`, toutes les 10 s, pour chaque visiteur.** C'est le plus gros problème pour des mobiles en 3G. |
| P2 | Chaque requête charge **tous les voyages depuis toujours** (y compris supprimés et passés) et les analyse. |
| P3 | Croissance sans limite : `log` garde une copie complète des voyages à chaque action ; `day:` une copie par voyage et par jour ; les notifications, les fiches expirées et les compteurs se cumulent. |
| P4 | `brand.svg` fait 172 Ko (image base64) et sert d'**icône de l'onglet** et d'image de partage. `identite.webp` fait 129 Ko et est téléchargé deux fois (logo et bus découpés dans la même affiche). jsQR (257 Ko) n'est chargé qu'à la demande : c'est bien. |
| P5 | La police Inter est déclarée mais **jamais chargée** : l'affichage retombe sur Arial ou la police système. |

### 9.4 Bugs fonctionnels et incohérences
| # | Constat | Emplacement |
|---|---|---|
| B1 | **Nom incohérent** : « BROM DAROU TRAVEL » (en-tête, titre, messages, `intro`) contre « BOROM DAROU TRAVEL » (conditions, reçu, notes, avantages). | partout |
| B2 | **Un seul champ « Référence »** partagé par toutes les cartes passager de « Mes billets » : taper dans l'une remplit toutes les autres. | `page.jsx:134` (état `ref` unique) |
| B3 | « Nouvelle demande » (après expiration) appelle `choose(id)` avec le voyage sélectionné dans l'URL, souvent vide. Le formulaire s'ouvre alors sans bus. | `page.jsx:133` |
| B4 | L'état de siège **`Indisponible`** (couleur `#162438`) et le champ `blocked` (présent dans les tests) ne sont **jamais produits** : on ne peut pas bloquer un siège (chauffeur, personnel). | `model.js:99`, `verify.mjs` |
| B5 | `extra` (points d'embarquement supplémentaires) n'a **aucune interface de saisie**. | `model.js:97` |
| B6 | Les **alertes WhatsApp admin ne partent jamais automatiquement** (voir §8.2), alors que l'interface laisse croire le contraire. | `service.js:37`, `center.jsx` |
| B7 | `summary().deposits` compte comme acompte tout versement de 1 500 quand le tarif dépasse 1 500, y compris un **solde** qui vaudrait exactement 1 500. | `model.js:58` |
| B8 | `publicTrip` renvoie `deposit: 1500, minutes: 5` en dur ; la valeur par défaut `minutes = 15` est morte. | `model.js:111-112` |
| B9 | Le guide indique « Le premier paiement doit être signalé dans les 5 minutes », alors qu'une déclaration après expiration est acceptée. Le texte est ambigu. | `rules.jsx:30` |
| B10 | Le délai de 5 minutes **ne réserve pas de siège**, ce qui n'est pas clair pour le passager : il peut payer dans les temps et se retrouver « sans place » si d'autres paiements sont vérifiés avant le sien. | `model.js:96` |
| B11 | Les dates sont stockées sans fuseau horaire. Le système ne fonctionne que parce que Dakar est en UTC+0. | `model.js:154-156` |
| B12 | Mélange de styles hérités du modèle de départ (vert canard `#00796d`, `#103f43`, `route.svg`) et du thème marine/orange : liens verts, pastilles vertes, `.hero` inutilisé. | `globals.css:1-5` |
| B13 | `favicon.svg` est l'icône générique du modèle de départ (carrés bleus), pas celle de la marque. | `public/favicon.svg` |
| B14 | `receipt.jsx` formate l'heure en `timeZone:'UTC'` et l'affiche comme « (Dakar) ». C'est juste aujourd'hui, mais fragile. | `receipt.jsx:20`, `center.jsx:8` |
| B15 | Identité du responsable (nom, filière, résidence) **codée en dur** dans le composant. | `common.jsx:28-29` |
| B16 | La déconnexion après 15 min d'inactivité **perd le formulaire en cours** sans prévenir. | `page.tsx:26` |
| B17 | Les avis par passager (`review`) sont encore lus (statistiques, commentaires archivés), mais on ne peut plus en créer. Les statistiques publiques `count/avg` valent donc toujours 0. | `service.js:76`, `ratings.jsx:42` |
| B18 | Le formulaire public envoie `price` par passager, que le serveur compare au tarif courant. Si l'admin change un tarif pendant la saisie, la réservation échoue avec « Vérifiez les fiches et les prix » sans explication. | `model.js:132` |

### 9.5 Accessibilité
- Bonnes bases : `aria-label` sur les sièges, `aria-pressed`, `role="alert"` et `role="status"`, focus visible orange dans le guide, boutons ≥ 44 px.
- À corriger :
  - formulaires **sans étapes** et très longs ;
  - **pas de focus visible** global hors du guide ;
  - plusieurs `<input>` sans libellé (référence, recherche admin, motif d'annulation) ;
  - fenêtres admin en `div.overlay` sans piège de focus ni fermeture par Échap ;
  - couleurs portées seules par le plan des sièges (seul un `title` donne l'état).

---

## 10. Écarts entre le cahier des charges et le code

| Cahier des charges | Réalité de l'ancien code | Proposition |
|---|---|---|
| « Acompte possible avant la **date limite d'acompte** » | Pas de date propre : l'acompte est possible jusqu'à **départ − 1 h**. | Ajouter un champ `deposit_deadline` par voyage, par défaut départ − 1 h. |
| « Échéances » modifiables par voyage | Échéance du solde **fixe à départ − 1 h** ; seule une échéance **individuelle** est possible. | Champ `balance_deadline` par voyage (défaut départ − 1 h) + dérogation individuelle. |
| « Résumé quotidien » | `daily` = **restauration d'une sauvegarde par jour**, pas un résumé. | Garder la restauration (sous une autre forme : journal d'audit) **et** ajouter un vrai résumé quotidien (tâche planifiée + WhatsApp/e-mail) en option. |
| « Points d'embarquement supplémentaires » | Champ `extra` sans interface ; seuls les points fixes de Dakar et Mbour existent. | Table `boarding_points` éditable par voyage et par arrêt. |
| « Notifications WhatsApp… envoi automatique » | Envoi du code au passager automatique (s'il l'a demandé) ; alertes admin **manuelles**. | Envoi automatique des alertes admin si activé, relance des échecs. |
| « Siège indisponible » | Jamais utilisé. | Sièges bloqués par l'admin. |
| « Rôles owner / agent » | Un seul admin (e-mail en dur). | Table `admins` avec rôles. |
| « Rembourser » | Consignation d'un remboursement déjà fait (hors application). | Garder ce principe : on n'envoie pas d'argent depuis l'application. |
| Wave « numéro » | `waveNumber` validé mais sans interface. Wave passe uniquement par le lien marchand. | Garder le lien en variable d'environnement. |
| « Paiement intégral ou acompte » | Conforme. | — |
| « Notes et avis (étoiles) » | Vote anonyme par navigateur, sans commentaire. | Garder ; option : avis lié au billet après le voyage. |

---

## 11. Améliorations proposées

### Architecture et données
1. **Schéma PostgreSQL normalisé** : voyages, arrêts, points, réservations, passagers, paiements, sièges, notifications, journal. Fini le JSON unique.
2. **Fonctions SQL transactionnelles** (`reserve`, `verify_payment`, `choose_seat`, `move_passenger`, `cancel`…) avec verrou **par voyage** (`SELECT … FOR UPDATE`) et **contraintes d'unicité** :
   - un siège par voyage ;
   - une référence de paiement ;
   - une identité par départ.

   Cela supprime le verrou global (F1).
3. **Lectures sans écriture**. Les expirations et suspensions sont calculées dans des **vues SQL** (statut dérivé de `now()`), plus une **tâche planifiée** (`pg_cron` ou Vercel Cron) pour les notifications.
4. **Dates en `timestamptz`** (UTC), affichées en `Africa/Dakar`.
5. **Journal d'audit** par ligne (avant/après, auteur, action) via des déclencheurs SQL, avec restauration ciblée. Il remplace `log` et `day:`.
6. Purge et archivage des données anciennes (limitation de débit, sauvegardes, fiches expirées).

### Sécurité
7. **Supabase Auth** (e-mail + mot de passe) avec une table `admins` (`owner`, `agent`) ; RLS sur toutes les tables.
8. **Code confidentiel haché** (bcrypt/`pgcrypto`). L'admin peut **régénérer** un code (et l'envoyer par WhatsApp) au lieu de le lire.
9. Plus de JSON complet envoyé par l'admin : **une action = un appel**, validé côté serveur (Zod + fonction SQL).
10. Limitation de débit fiable (table dédiée ou Upstash) ; réglages publics et privés séparés.
11. Tous les contacts (téléphone, groupe WhatsApp, lien Wave, URL du site, identité du responsable) passent dans les **réglages** ou les **variables d'environnement**.

### Expérience passager
12. **Réservation en étapes** : voyage → passagers → sièges → paiement → confirmation, avec résumé persistant et retour arrière sans perte.
13. **Cartes de voyage lisibles** : date et trajet en gros, jauge des places libres, badges « Dernières places ».
14. **Expliquer clairement** que le délai de 5 min est un délai de paiement et non une réservation du siège. Ou bien proposer un **blocage court du siège** pendant le délai (à décider, voir §12).
15. Une référence par fiche (B2), bouton « Nouvelle demande » fonctionnel (B3).
16. Billet plus propre (bande orange, QR, impression A6/PDF) et reçu PDF au lieu du `.txt`.
17. Actualisation en temps réel via **Supabase Realtime** sur les places et sièges, au lieu d'interroger l'API toutes les 10 s.
18. Pages légères : images optimisées (`next/image`), logo et bus extraits en fichiers séparés, police Inter chargée via `next/font`, réglages publics sans la photo en base64.
19. PWA installable (fin de projet).

### Back-office
20. Tableau de bord moderne : indicateurs, filtres, actions groupées, fenêtres accessibles (shadcn `Dialog`/`Sheet`).
21. Blocage de sièges (B4), points d'embarquement éditables (B5), échéances par voyage.
22. File « À traiter » unique : déclarations à vérifier, paiements sans place, liste d'attente avec places libres, sièges à revoir.
23. Envoi WhatsApp automatique réel et relance des échecs (B6).
24. Export Excel avec une vraie bibliothèque (`exceljs`) et feuille d'appel imprimable.
25. Avertissement avant la déconnexion pour inactivité (B16).

### Qualité
26. Logique métier en TypeScript pur (`lib/domain/`) testée avec Vitest. Les tests reprennent les cas de `test.mjs` et `verify.mjs` : grilles, acompte, priorité, suspension à minuit, 60 sièges, groupe, retour Dakar…
27. Scénarios Playwright : réservation, déclaration, validation admin, billet.

---

## 12. Questions à trancher avant la Phase 1

1. **Nom officiel** : « **BOROM** DAROU TRAVEL » ou « **BROM** DAROU TRAVEL » ? Le logo de l'affiche dit « BD Travel ». *Je propose BOROM DAROU TRAVEL partout.*
2. **Délai de 5 minutes** : garder la règle actuelle (aucun siège bloqué avant un paiement vérifié, le premier paiement vérifié est prioritaire) ou **bloquer le siège choisi pendant 5 minutes** ? *Je propose de garder la règle actuelle (c'est celle que les passagers connaissent et que les conditions décrivent) et de l'expliquer beaucoup plus clairement.*
3. **Alertes WhatsApp admin** : envoi automatique dès qu'elles sont activées, ou validation manuelle comme aujourd'hui ? *Je propose l'envoi automatique, avec relance manuelle des échecs.*
4. **Résumé quotidien** : faut-il un vrai résumé (par WhatsApp ou e-mail chaque soir), en plus de la restauration de l'historique ?
5. **Identité du responsable** (nom, filière, résidence, téléphone, groupe WhatsApp) : à rendre modifiable dans les réglages ? *Je le propose.*
6. **Données existantes** : y a-t-il des voyages en cours à migrer (export D1 à demander à l'organisateur) ?
