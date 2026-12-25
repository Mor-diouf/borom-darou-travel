# Notifications et WhatsApp

Trois choses, de la plus simple à la plus longue à mettre en place :

| Service | Pour qui | À faire |
|---|---|---|
| **Signal en direct** | l'étudiant qui garde « Mes billets » ouvert | rien |
| **Notifications** du navigateur | l'équipe et les étudiants | mettre la fonction en ligne (une commande), puis activer sur chaque appareil |
| **WhatsApp automatique** | les étudiants | facultatif : un compte WhatsApp Business chez Meta |

Sans rien faire, le site marche : « Mes billets » et « À valider » se relisent toutes les 30 secondes.

---

## 1. Notifications

### Mettre en service

```bash
npm run db:push             # la base sait qui prévenir
npm run functions:deploy    # la fonction « notifications » envoie les messages
```

Il n'y a **aucune clé à créer ni à copier** : la fonction fabrique les siennes au premier appel et les range dans le coffre de Supabase (Vault). Chaque projet Supabase a donc ses propres clés. À refaire une fois sur le projet de production.

### Activer sur un appareil de l'équipe

Dans l'administration : **Réglages → Notifications → « Activer sur cet appareil »**, puis accepter la question du navigateur. Une notification d'essai arrive aussitôt.

- À faire sur **chaque** téléphone ou ordinateur, par chaque membre de l'équipe.
- Les notifications continuent après la déconnexion automatique de 15 minutes. « Se déconnecter » les arrête sur cet appareil.
- Un appareil partagé ne prévient que la dernière personne qui a activé les notifications.

**Android et ordinateur** : avec Chrome (ou Edge, Firefox), rien d'autre à faire.

**iPhone** (iOS 16.4 ou plus récent), règle d'Apple :
1. ouvrir le site dans **Safari** ;
2. **Partager → Sur l'écran d'accueil → Ajouter** ;
3. ouvrir le site **depuis cette icône**, se connecter, puis activer.

### Côté étudiant

Sous une réservation en attente, « Me prévenir sur ce téléphone » : l'étudiant est prévenu quand sa réservation est validée, refusée ou expirée. « Se déconnecter » arrête tout sur ce téléphone.

### Si rien n'arrive

| Ce que vous voyez | Cause probable |
|---|---|
| « Le service d'envoi ne répond pas » | la fonction n'est pas en ligne : `npm run functions:deploy` |
| « Les notifications sont bloquées » | refusées un jour dans ce navigateur : réglages du site, à gauche de l'adresse |
| L'essai est envoyé, mais rien ne s'affiche | mode « Ne pas déranger », ou notifications de Chrome coupées dans le téléphone |
| L'essai arrive, mais pas les nouvelles réservations | tableau de bord Supabase → *Edge Functions → notifications → Logs* |

---

## 2. WhatsApp automatique (facultatif)

Une fois relié :
- l'étudiant reçoit son **code de réservation** par WhatsApp, en plus de l'écran ;
- il reçoit un message quand sa réservation est **validée** ;
- s'il a **perdu son code**, il en demande un nouveau tout seul, dans « Mes billets ».

Sans WhatsApp, un étudiant qui a perdu son code vous contacte : ouvrez sa fiche, puis « Donner un nouveau code ».

> ⚠ Le numéro utilisé par l'API de Meta ne peut plus servir, en même temps, dans l'application WhatsApp ordinaire. Prenez un **autre numéro** que celui où les étudiants vous écrivent. Meta facture les messages : voir ses tarifs pour le Sénégal avant de commencer.

### Étape 1 — Le compte chez Meta

1. Sur <https://developers.facebook.com>, créer une application de type « Entreprise » et lui ajouter **WhatsApp**.
2. Ajouter le numéro d'envoi et le confirmer.
3. Relever l'**identifiant du numéro de téléphone** (une suite de chiffres, différente du numéro lui-même).
4. Dans les paramètres de l'entreprise, créer un **utilisateur système** et lui générer un jeton **sans date d'expiration**, avec les droits `whatsapp_business_messaging` et `whatsapp_business_management`. Le jeton d'essai affiché au début ne dure qu'une journée.

### Étape 2 — Les deux messages à faire approuver

Dans le gestionnaire WhatsApp, *Modèles de messages*, en **français** :

| Nom conseillé | Catégorie | Contenu |
|---|---|---|
| `code_reservation` | **Authentification**, bouton « Copier le code » | le texte est imposé par Meta |
| `billet_valide` | **Utilitaire**, sans variable | « Votre réservation est validée. Votre billet est prêt : ouvrez « Mes billets » sur le site. » |

### Étape 3 — Les secrets

Tableau de bord Supabase → *Edge Functions → Secrets* :

| Nom | Valeur |
|---|---|
| `WA_TOKEN` | le jeton de l'utilisateur système |
| `WA_PHONE_ID` | l'identifiant du numéro |
| `WA_CODE_TEMPLATE` | `code_reservation` |
| `WA_VALIDATION_TEMPLATE` | `billet_valide` |
| `WA_LANGUAGE` | facultatif, `fr` par défaut |
| `WA_VERSION` | facultatif, version de l'API de Meta (`v27.0` par défaut) |

Ces valeurs ne vont **nulle part ailleurs** : ni dans le code, ni dans Vercel, ni dans un message.

### Étape 4 — Activer

**Réglages → Notifications → « Activer WhatsApp »**. Le site vérifie que Meta accepte le jeton et le numéro, puis commence à envoyer. Faire une réservation d'essai avec son propre numéro pour voir les deux messages.

---

## Comment ça marche

```
réservation, validation, refus, expiration
   └─► file d'envoi (base) ──► fonction « notifications » ──┬─► service du navigateur ──► appareil
                                                            └─► Meta ──► WhatsApp de l'étudiant
```

- La base réveille la fonction à chaque message. Une tâche passe aussi chaque minute, pour les messages qui n'ont pas pu partir (3 essais).
- Aucun message ne contient de nom, de numéro ni de code : une notification s'affiche sur un écran verrouillé. Le code WhatsApp part au numéro du réservataire seulement, et n'est jamais écrit dans la file.
- Le contenu est chiffré pour l'appareil : ni Google, ni Apple, ni Mozilla ne peuvent le lire.
- « Code perdu » répond toujours la même chose, que le numéro existe ou non. L'ancien code reste valable tant que WhatsApp n'a pas accepté le message.
- Un appareil qui n'existe plus est retiré de la base au premier envoi raté.

**Application Android** : elle n'utilise pas ces notifications. Les siennes passent par Firebase et arrivent avec l'APK, en phase 7.
