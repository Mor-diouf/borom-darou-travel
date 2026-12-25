# Relier le compte Wave

Une fois le compte relié, l'étudiant paie le montant exact dans Wave (tout, ou l'acompte), Wave prévient le site, et **les billets partent tout seuls**. Vous n'avez plus rien à vérifier, sauf les cas particuliers (voir plus bas).

Tant que le compte n'est pas relié, le site fonctionne en **validation manuelle** : les étudiants paient avec votre lien Wave, et vous appuyez sur « Valider ».

## Avant de relier le compte : un seul lien, au montant exact

1. **Réglages → Paiement et réservation → « Mon lien de paiement Wave »** : coller votre lien marchand, par exemple `https://pay.wave.com/m/M_sn_XXXX/c/sn/`. Un seul lien sert pour toutes les caravanes.
2. Appuyer sur **« Essayer mon lien avec 100 F »** depuis un téléphone où Wave est installé : 100 F doivent déjà être écrits. Inutile de payer.

Le site ajoute lui-même le montant à la fin du lien : `?amount=8000` pour un tarif de 8 000 F, `?amount=1500` pour un acompte, `?amount=17000` pour deux passagers à 8 500 F.

**À vérifier à chaque validation** : le montant reçu dans Wave. L'étudiant peut changer le montant avant de payer, et le lien ne dit pas au site qui a payé. Sur la fiche, choisir « Acompte » ou « Tout » selon ce que vous avez reçu.

La suite de ce guide explique comment ne plus rien vérifier à la main.

## Ce qu'il faut

- Un compte **Wave Business**, avec un accès administrateur au portail <https://business.wave.com>. Un compte Wave personnel ne suffit pas : il n'a pas de clé.
- Le site en ligne, avec une adresse en `https://`.
- Le projet Supabase relié à l'ordinateur, migrations appliquées ([SUPABASE.md](SUPABASE.md), étape 5).

> ⚠ La clé Wave permet d'encaisser au nom de votre compte. Elle ne va **que** dans les secrets de Supabase : jamais dans le code, dans Vercel, dans un message ni dans une capture d'écran.

## Étape 1 — Mettre en ligne les fonctions

```bash
npm run functions:deploy
```

Dans le tableau de bord Supabase, *Edge Functions* montre alors `wave-checkout`, `wave-webhook` et `notifications` ([NOTIFICATIONS.md](NOTIFICATIONS.md)).

## Étape 2 — Créer la clé dans Wave

1. Ouvrir <https://business.wave.com/dev-portal> avec le compte administrateur.
2. Créer une clé d'API et lui donner accès à l'**API Checkout**.
3. **Copier la clé tout de suite** : Wave ne l'affiche qu'une fois.

Si cette page n'est pas accessible, demander au support de Wave Business d'activer l'API Checkout pour votre compte. En profiter pour demander les frais appliqués à ces paiements.

## Étape 3 — Créer le webhook dans Wave

Le webhook est le message que Wave envoie au site à chaque paiement.

1. Ouvrir <https://business.wave.com/dev-portal/webhooks> et ajouter un webhook.
2. Adresse : `https://<ref-du-projet>.supabase.co/functions/v1/wave-webhook`
3. Événement : `checkout.session.completed`
4. Sécurité : **signature** (« signing secret »), pas « shared secret ».
5. **Copier le secret** affiché, lui aussi une seule fois.

## Étape 4 — Enregistrer les trois secrets dans Supabase

Tableau de bord Supabase → *Edge Functions → Secrets* :

| Nom | Valeur |
|---|---|
| `WAVE_API_KEY` | la clé de l'étape 2 |
| `WAVE_WEBHOOK_SECRET` | le secret de l'étape 3 |
| `SITE_URL` | l'adresse du site, en `https://`, **sans** `/` à la fin |

## Étape 5 — Activer

Dans l'administration : **Réglages → Paiement et réservation → « Relier mon compte Wave »**. Le site vérifie la clé, le webhook et l'adresse. Si tout est bon, le paiement automatique est activé aussitôt.

## Étape 6 — Vérifier avec un vrai petit paiement

Wave n'a pas de mode d'essai : on paie pour de vrai, une petite somme, puis on se rembourse.

1. **Arrêts et tarifs** → « + Nouveau trajet » : villes `Essai`, un arrêt à 100 F.
2. Créer une caravane sur ce trajet, réserver une place depuis un téléphone, payer.
3. Au retour sur le site, le billet doit s'afficher en quelques secondes.
4. Dans le portail Wave, le webhook doit indiquer une réponse `200`.
5. Mettre la caravane à la corbeille et se rembourser dans Wave.

## Ce que fait le site

- La page de paiement est créée par le site **au montant exact**. L'étudiant ne saisit rien.
- Les places sont gardées **30 minutes**, le temps de payer. Si l'étudiant ouvre la page de Wave en fin de délai, elles le restent un peu plus, au plus une heure après la réservation.
- La confirmation arrive par deux chemins : le message de Wave et, si ce message tarde, une question posée à Wave quand l'étudiant revient sur le site.
- Un même paiement n'est compté qu'une fois, même si Wave envoie son message deux fois.
- Un paiement reçu est **toujours** enregistré, même quand le billet ne peut pas être émis.

## Les cas à régler vous-même

Ils apparaissent en haut de « À valider », avec le numéro de la transaction :

| Situation | Quoi faire |
|---|---|
| Payé après le délai, et le bus s'est rempli | changer l'étudiant de bus puis valider, ou rembourser dans Wave |
| Payé deux fois | rembourser le second paiement dans Wave |
| Réservation annulée avant le paiement | rembourser dans Wave |
| Tarif changé pendant le paiement | vérifier le montant, puis valider ou rembourser |

Ensuite, « C'est réglé » retire la carte. Le site n'envoie jamais d'argent : un remboursement se fait dans Wave, puis se note sur la fiche du passager.

## En cas de problème

| Symptôme | Cause probable | Solution |
|---|---|---|
| « Clé du compte Wave : absente » | secret non enregistré, ou mal nommé | étape 4 |
| « Clé du compte Wave : refusée par Wave » | clé mal copiée, supprimée, ou sans l'API Checkout | étape 2 |
| Le billet n'arrive qu'au retour de l'étudiant sur le site | le message de Wave n'arrive pas | vérifier l'adresse et le secret du webhook (étapes 3 et 4) ; *Edge Functions → wave-webhook → Logs* |
| « Wave ne répond pas pour le moment » | fonctions non déployées, ou Wave en panne | étape 1, puis les journaux de `wave-checkout` |
| Wave est en panne longtemps | — | vérifier « Mon lien de paiement Wave » dans les réglages, puis « Revenir à la validation manuelle » |

**Changer de clé** : créer la nouvelle dans Wave, remplacer `WAVE_API_KEY` dans Supabase, « Tester la connexion », puis supprimer l'ancienne dans Wave.
