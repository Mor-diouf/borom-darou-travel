# Identité visuelle — BROM DAROU TRAVEL / CARAVANE ETUDIANTES

> Phase 0. Ce document relève l'identité visuelle actuelle (`app/globals.css`, `app/advantages.module.css`, `public/`) et fixe ce que la nouvelle version doit reprendre et améliorer.
> Objectif : **même esprit** (marine + orange, vagues, cartes blanches arrondies, billet à bande orange), rendu plus propre, plus lisible et plus léger sur mobile.
> **V2** : le nom s'écrit sur deux lignes (« BROM DAROU **TRAVEL** », puis « CARAVANE ETUDIANTES » plus petit). Le logo « BD Travel » ne change pas. Le plan des sièges et le compte à rebours ne servent plus. Une université fermée est une carte en pointillés, sans lien.

---

## 1. Palette

### 1.1 Couleurs de marque (relevées dans le code)

| Rôle | Valeur actuelle | Où | Jeton proposé |
|---|---|---|---|
| Bleu marine principal (en-tête, textes forts) | `#062859` | en-tête, `body`, `.navy`, titres | `brand-navy` / `--primary` |
| Marine secondaire (guide, cartes sombres) | `#10294a`, `#102749`, `#0c2948`, `#0b2341` | guide, avantages, bandeaux, fiche du responsable | `brand-navy-800` (unifier sur `#10294a`) |
| Bleu de survol / pied de page | `#003b79` | survol de la navigation, `footer`, vagues | `brand-navy-600` |
| Orange d'accent | `#ff781f` | bouton principal, liseré de l'en-tête, onglet actif, vague | `brand-orange` / `--accent` |
| Orange clair | `#ff8a33`, `#ff9137`, `#ff9239` | boutons du guide, siège sélectionné, bannières | `brand-orange-400` |
| Orange vif (bordures, billet) | `#ff7900`, `#ed7900`, `#fc842c` | bordure haute du billet, reçu, `.rgrid` | `brand-orange-500` (unifier sur `#ff7900`) |
| Orange foncé (texte sur blanc) | `#ac4200`, `#b54800`, `#955011` | petits titres, numéros, mises en avant | `brand-orange-700` = **`#b54800`** |
| Bleu texte secondaire | `#0864ae` | sur-titre du bandeau | `brand-sky-700` |
| Bleu vif (vague) | `#0878cf` | `waves.svg` | `brand-sky-500` |
| Fond de page | dégradé `#ffffff` → `#d9efff` (155°) | `body` | `--background` + dégradé |
| Fond du bandeau | dégradé `white` → `#cce9ff` (110°) | `.intro` | — |
| Fonds clairs bleutés | `#f0f6ff`, `#f1f6fc`, `#eef4f9`, `#f6f9fc` | encadrés, sélecteur d'arrêt, compte à rebours | `--muted` = `#f1f6fc` |
| Bordures | `#d6e4ef`, `#dbe4ee`, `#dae4ef` | cartes | `--border` = `#dbe4ee` |
| Wave (bouton de paiement) | fond `#1dc8fa`, texte `#082942` | `.waveSubmit`, `.waveCheckout` | `wave` (couleur du partenaire) |

### 1.2 Plan des sièges

| État | Couleur | Texte | Contraste |
|---|---|---|---|
| Libre | `#15734c` | blanc | 5,85 : 1 ✓ |
| Acompte validé | `#0064ad` | blanc | 6,13 : 1 ✓ |
| Payée / confirmée | `#b22632` | blanc | 6,53 : 1 ✓ |
| Indisponible (bloqué) | `#162438` | blanc | 15,6 : 1 ✓ |
| Demandée, encore libre | `#7852a6` | blanc | 5,91 : 1 ✓ |
| Sélectionnée (votre choix) | `#ff8a33` | marine `#10294a` | 6,21 : 1 ✓ |

Règle d'accessibilité : la couleur ne doit **jamais être le seul repère**. Chaque siège porte son numéro et un **pictogramme ou motif** (✓ choisi, cadenas pour bloqué, demi-remplissage pour acompte…), et une légende accompagne toujours le plan.

### 1.3 Couleurs d'état (pastilles, alertes)

| Sens | Texte / fond actuels | Usage |
|---|---|---|
| Succès / payé | `#05785b` / `#dbf6ec` | « Payé · Confirmé » |
| Information / acompte | `#345db0` / `#e8efff` | « Acompte confirmé » |
| Attention / à vérifier | `#985600` / `#fff1d5` | « Paiement à vérifier » |
| Erreur / non payé | `#bb4242` / `#ffebeb` | « Non payé », expirée |
| Danger (bouton) | `#b22632`, survol `#821824` | annuler, supprimer |
| Avertissement (encadré) | bordure `#bf4f08`, fond `#fff5df` | paiement sans place |
| Accord validé / refusé | `#076444` / `#992e1b` | acceptation des conditions |
| Compte à rebours | `#00734b` (> 2 min), `#b25204` (> 1 min), `#b6232c` (> 0), `#121212` (0) | 5 minutes |
| Étoiles | `#cd7600` pleine, `#718399` vide | notes |

### 1.4 Contrastes vérifiés (WCAG)

| Combinaison | Ratio | Verdict |
|---|---|---|
| Marine `#062859` sur blanc | 14,4 | ✓ AAA |
| Marine `#062859` sur orange `#ff781f` | 5,47 | ✓ AA : **texte des boutons orange toujours en marine** |
| **Blanc sur orange `#ff781f`** | **2,64** | ✗ **interdit** |
| Orange `#ff781f` en texte sur blanc | 2,64 | ✗ interdit : utiliser `#b54800` (5,40) |
| Bleu `#0864ae` sur blanc | 6,10 | ✓ |
| Bleu `#0864ae` sur `#d9efff` | 5,15 | ✓ |
| Blanc sur `#003b79` | 11,0 | ✓ |
| Orange `#ff8b40` sur marine (logo « TRAVEL » de l'en-tête) | 6,20 | ✓ |
| Texte Wave `#082942` sur `#1dc8fa` | 7,61 | ✓ |

### 1.5 À supprimer
Restes du modèle de départ, mélangés au thème : vert canard `#00796d`, `#08796f`, `#067767` (liens), `#103f43`, `#008277`, ainsi que les pastilles `small` vertes. Les liens passent en marine souligné ou en `brand-orange-700`.

### 1.6 Thème proposé (Tailwind v4 / shadcn)

Le thème shadcn « clair » est déduit de la marque. Le mode sombre n'est pas prioritaire.

```css
@theme {
  --color-navy-950: #041c40;
  --color-navy-900: #062859;   /* principal */
  --color-navy-800: #10294a;
  --color-navy-600: #003b79;   /* survol, pied de page */
  --color-sky-700:  #0864ae;
  --color-sky-500:  #0878cf;
  --color-sky-100:  #d9efff;
  --color-sky-50:   #f1f6fc;
  --color-orange-700: #b54800; /* texte orange sur blanc */
  --color-orange-500: #ff7900;
  --color-orange-450: #ff781f; /* accent principal */
  --color-orange-400: #ff8a33;
  --color-orange-100: #fff4e7;
  --color-wave: #1dc8fa;
  --color-seat-free: #15734c;
  --color-seat-deposit: #0064ad;
  --color-seat-paid: #b22632;
  --color-seat-blocked: #162438;
  --color-seat-requested: #7852a6;
  --color-seat-selected: #ff8a33;
}
:root {
  --background: #ffffff;      --foreground: #062859;
  --primary: #062859;         --primary-foreground: #ffffff;
  --accent: #ff781f;          --accent-foreground: #062859;
  --muted: #f1f6fc;           --muted-foreground: #3d5675;
  --border: #dbe4ee;          --ring: #ff781f;
  --destructive: #b22632;
  --radius: 1rem;             /* cartes arrondies 16–20 px */
}
```

Bouton « principal » (action d'achat ou de réservation) : **fond orange, texte marine**. Bouton « secondaire » : fond marine, texte blanc. Bouton « discret » : contour `--border`.

---

## 2. Typographie

| Élément | Actuel | Proposé |
|---|---|---|
| Police | `Inter, Arial` déclarée mais **jamais chargée** ; `system-ui` dans le guide | **Inter** via `next/font/google` (sous-ensemble `latin`, `display: swap`), une seule famille |
| Titre du bandeau | `clamp(30px, 4vw, 52px)`, interlettrage −2 px, gras | `text-4xl md:text-5xl font-extrabold tracking-tight` |
| Titre de section | 21 px, −0,5 px | `text-xl font-bold` |
| Sur-titres (« BOROM DAROU TRAVEL / UASZ », « GUIDE DE RÉSERVATION ») | 14 px, interlettrage 2 px, majuscules, bleu `#0864ae` ou orange foncé | `text-xs font-semibold uppercase tracking-[.15em]` |
| Corps | 16 px, interligne 1,55 | `text-base leading-relaxed` (jamais < 16 px dans les champs, pour éviter le zoom automatique sur Android et iOS) |
| Compte à rebours | 30 px, 800, chiffres tabulaires | `text-3xl font-extrabold tabular-nums` |
| Montants | « 8 000 F CFA » (`toLocaleString('fr-FR')`) | idem, avec espace insécable : `Intl.NumberFormat('fr-FR')` + « F CFA » |
| Dates | « Samedi 1er janvier 2027 à 18:00 », fuseau `Africa/Dakar` | idem, version courte sur les cartes (« Sam. 19 déc. · 17 h 30 ») |

---

## 3. Composants visuels à reprendre

### 3.1 En-tête
- Fond **marine `#062859`**, **liseré orange de 3 px** en bas (`border-bottom: 3px solid #ff781f`).
- Logo dans une **pastille blanche arrondie** (96 × 66, rayon 10 px), puis « BOROM DAROU **TRAVEL** / UASZ » avec « TRAVEL » en orange `#ff8b40` et le sous-titre « Caravanes étudiantes ».
- Navigation : Accueil · Réserver · Mes billets · Information. **Onglet actif souligné d'orange** (4 px).
- **À améliorer** : en-tête plus compact sur mobile (logo 48 px) et barre de navigation **fixée en bas** de l'écran sur mobile (4 icônes et libellés, cibles ≥ 44 px).

### 3.2 Bandeau d'accueil (« hero »)
- Carte arrondie (22 px), dégradé `white → #cce9ff`, **vagues** (`waves.svg`) en bas sur 38 % de la hauteur. Le texte est à gauche ; l'**illustration du bus** est à droite (38 %) avec une ombre portée.
- Sur-titre bleu espacé, grand titre « Caravanes étudiantes » et trois boutons (Réserver = orange, autres = blancs).
- **À améliorer** : ajouter une ligne de réassurance (« Embarquement à l'université · Bagages gratuits · Bus climatisés ») et un raccourci vers le prochain départ.

### 3.3 Cartes de voyage
- Actuel : carte blanche (rayon 18 px, bordure `#d6e4ef`, ombre légère) avec des lignes de texte les unes sous les autres.
- **À améliorer** (priorité de lecture) :
  1. **Trajet** en grand : `Ziguinchor → Dakar`, avec le nom du bus en badge ;
  2. **Date et heure** de départ (bloc calendrier : jour en gros, mois abrégé) ;
  3. **Places libres** : jauge horizontale avec « 12 places libres sur 50 », et badge « Dernières places » (orange) ou « Complet · liste d'attente » (rouge) ;
  4. lieu et heure d'embarquement avec icônes ;
  5. « Tarifs dès 8 000 F » ; les détails (tarifs par arrêt, échéances, plan) restent dans un dépliant ;
  6. un seul bouton principal pleine largeur sur mobile.

### 3.4 Parcours de réservation
- Actuel : un long formulaire dans la carte, avec des dépliants.
- **À créer** : un **assistant en 5 étapes** avec barre de progression : Voyage → Passagers → Sièges → Paiement → Confirmation.
  - Résumé du montant toujours visible (barre collante en bas sur mobile).
  - Sélecteur d'arrêt repris de `.routePicker` : fond `#f0f6fc`, icône repère orange, **tarif en pastille orange claire** (`#ffe8cc` / `#8a3700`).
  - Encadré des conditions (`.rcons`) : fond bleu très clair, cases de 23 px.

### 3.5 Plan du bus
- **Grille de 4 sièges par rangée, allée au milieu** (marge après le 2ᵉ siège). Les boutons font ≥ 44 px de haut.
- **À améliorer** : dessiner la **silhouette du bus** (avant arrondi avec le poste du chauffeur, porte), les numéros de rangée, la légende sous forme de pastilles, et grossir le plan sur tablette.

### 3.6 « Mes billets » et billet
- Encadré du code confidentiel : fond `#fff4df`, **bordure gauche orange 5 px** `#ed7900`, code en police à chasse fixe, sélectionnable d'un geste.
- **Billet** : carte blanche avec **bande orange en haut** (6 px `#ff7900`), logo, nom en gros, bus, place, arrêt, embarquement, date, statut, **QR**, bouton imprimer.
- **À améliorer** : billet façon « carte d'embarquement », avec une encoche ou un pointillé séparant le talon du QR, la place en très gros et une impression propre (format A6, une page par billet).
- Compte à rebours : grand chiffre centré sur fond `#eef4f9`, couleur selon le temps restant.

### 3.7 Pages d'information
- **Fiche du responsable** : carte **marine `#0b2341`**, titres orange `#ff9137`, portrait 3:4 encadré d'orange (2 px, rayon 10 px), boutons Appeler / WhatsApp / Groupe.
- **Engagements / Avantages** : grille de cartes blanches (1, 2 puis 4 colonnes), **icône orange sur pastille `#fff0df`**, numéro « 01 » orange, et **bannière marine** finale avec bouton orange « RÉSERVER MA PLACE ».
- **Conditions** : dépliants numérotés « 01 … 13 » avec icône orange, encadré « L'essentiel à retenir » (tuiles blanches à **bordure gauche orange**), tableaux d'exemples et bloc final marine `.rend`.
- **Notes** : 5 grandes étoiles (orange `#cd7600`).

### 3.8 Pied de page
- **Vagues** (`waves.svg`) en haut, puis fond `#003b79`, texte blanc gras centré.

### 3.9 Back-office
- Actuel : même en-tête, indicateurs en 6 tuiles avec icône en pastille de couleur, tableau de passagers en grille avec initiales en avatar et pastilles de statut, fenêtres superposées.
- **À créer** : tableau de bord moderne façon shadcn :
  - barre latérale marine (Voyages, Passagers, À traiter, Notifications, Finances, Réglages, Journal) ;
  - sélecteur de voyage en haut ;
  - tuiles d'indicateurs ;
  - tableau triable et filtrable, avec un **panneau latéral** (`Sheet`) pour la fiche passager ;
  - file « À traiter » avec compteurs ;
  - squelettes de chargement.

### 3.10 États transverses
- **Chargement** : squelettes (cartes, tableau) à la place de « Chargement des voyages… ».
- **États vides** : illustration légère (bus ou vagues), une phrase et une action (ex. « Aucun départ ouvert pour le moment » + « Nous contacter »).
- **Focus** : anneau orange 3 px décalé de 3 px (repris de `.bdguide :focus-visible`) **sur tout le site**.
- **Animations** : légère montée des cartes (`rise`, 0,32 s), désactivée si `prefers-reduced-motion`.

---

## 4. Assets

| Fichier | Contenu réel | Poids | Décision |
|---|---|---|---|
| `identite.webp` | **Affiche promotionnelle complète** (871 × 1080) : logo « BD Travel — Bus Booking Simplified », titre « Caravane vacance », tarifs, **photo du bus** BD Travel blanc, bleu et orange, bandeau Orange Money / Wave / 78 309 78 13. Le site **découpe** le logo et le bus par masque SVG (`Asset`, `common.jsx:10`). | 129 Ko | **Extraire** deux fichiers : `logo-bd-travel.webp` (fond transparent si possible) et `bus.webp` (détouré), en plusieurs tailles. Garder l'affiche entière comme visuel de partage ou d'avantages. |
| `brand.svg` | Le logo découpé, mais avec **l'affiche entière en base64** à l'intérieur | 172 Ko | **Remplacer** par le logo extrait. Ne plus l'utiliser comme icône d'onglet. |
| `favicon.svg` | Icône **générique du modèle** (4 carrés bleus), sans rapport avec la marque | 0,7 Ko | **Remplacer** : générer `favicon.ico`, `icon.png` (32), `apple-icon.png` (180), `icon-192/512.png` (PWA) à partir du pictogramme du logo (le « O » orange avec le bus), sur fond marine. |
| `waves.svg` | 4 vagues : orange `#ff781f`, blanc, bleu `#0878cf`, marine `#003b79` | 0,3 Ko | **Garder** tel quel (bandeau et pied de page). |
| `route.svg` | Paysage vert canard avec bus jaune : **reste du modèle de départ, utilisé seulement par `.hero`, qui n'apparaît plus** | 2,6 Ko | **Ne pas reprendre**, sauf si on le recolore en marine et orange. |
| `thierno.webp` | Portrait du responsable (300 × 324) | 16 Ko | **Garder** comme photo par défaut. La photo modifiable ira dans **Supabase Storage**, plus en base64. |
| `scan.js` (jsQR) | Lecteur de QR | 257 Ko | Remplacer par un paquet npm chargé à la demande (scan par caméra en direct). |
| `zip.js` (fflate) | Génération manuelle du `.xlsx` | 34 Ko | Remplacer par `exceljs` côté serveur. |

**Dans l'affiche**, les éléments de l'identité sont : ciel bleu, bus blanc à vagues bleues et orange, typographie très grasse en majuscules (titres orange vif sur fond clair), pastilles de prix orange arrondies et pictogrammes orange. Ces codes inspirent les badges de tarif et les cartes de voyage.

---

## 5. Esprit à garder, en résumé

1. **Marine + orange** : le marine porte la structure et le texte, l'orange l'action. Jamais de texte blanc sur orange.
2. **Vagues** orange, blanc, bleu et marine en séparateurs (bandeau, pied de page, éventuellement en haut du billet).
3. **Cartes blanches très arrondies** (16 à 22 px), bordure bleu pâle, ombre douce, sur fond dégradé blanc → bleu ciel.
4. **Billet à bande orange** et QR.
5. **Ton chaleureux et étudiant** (« Entre étudiants, voyageons mieux, dépensons moins ! », « Votre confiance, notre responsabilité. Votre satisfaction, notre priorité. »).
6. **Mobile d'abord** : boutons ≥ 44 px, champs à 16 px, une action principale par écran, pages légères pour les connexions lentes.

---

## 6. Présentation retenue (phase 4)

Demande du 24 décembre 2026 : un affichage professionnel, pensé pour le téléphone, **avec les mêmes couleurs**. Cette section l'emporte sur les §3.2 à 3.6. L'administration (phase 5) la reprend.

**L'idée** : un départ est un **billet de voyage**. La même forme sert partout : liste des départs, fiche, réservation, billet électronique.

| Élément | Règle | Composant |
|---|---|---|
| Bandeau du billet | marine, date à gauche avec icône orange, bus à droite | `TripBand` |
| Trajet | ville, ligne pointillée orange avec le bus, ville | `TripRoute`, `RouteLine` |
| Trois chiffres | embarquement, départ, places libres (orange à partir de 5, rouge si complet) | `TripFacts` |
| Talon | pointillé et deux encoches de la couleur du fond | `Perforation` |
| Ligne du bus | arrêts reliés par un trait bleu, terminus cerclés d'orange, tarif à droite | `StopsLine` |
| Bandeau d'accueil | marine, toute la largeur, bus à droite, vagues en bas ; bas sur un téléphone pour montrer le premier départ | `Accueil`, `WaveEdge` |
| Action principale | orange, texte marine, une seule par écran ; collée en bas sur un téléphone | `StickyBar` |
| Fenêtre | monte du bas sur un téléphone, centrée sur un ordinateur | `Sheet` |

- **Fond** : bleu ciel très clair `#edf4fb`, uni. Les cartes blanches n'ont plus de bordure, seulement une ombre douce teintée de marine (`shadow-card`).
- **Arrondis** : cartes 20 px, boutons et champs 14 px.
- **Heures et montants** ne se coupent jamais en deux lignes (espaces insécables).
- **Pages « détail »** sur un téléphone : l'en-tête montre une flèche de retour et le titre de la page, comme dans une application.
- **Largeurs contrôlées** automatiquement : 320 à 1440 px (`tests/e2e/largeurs.spec.ts`). Ajouter toute nouvelle page à cette liste.
