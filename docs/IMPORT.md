# Reprendre les données de l'ancien site

L'ancien site (ChatGPT Sites) range ses données dans une base Cloudflare D1. Ce guide explique comment les exporter puis les importer dans Supabase avec `scripts/import-legacy.ts`.

> ⚠ **Données confidentielles.** Les fichiers exportés contiennent des noms, des téléphones et les codes confidentiels en clair. Ils se placent **uniquement** dans le dossier `imports/` (ignoré par Git), ne s'envoient à personne, et **se suppriment après l'import**.

---

## 1. Exporter

### Voie A (recommandée) : l'export administrateur, sans Cloudflare
1. Ouvrir l'administration de l'ancien site et se connecter avec le compte ChatGPT du responsable.
2. Dans **le même navigateur**, ouvrir `https://<adresse-de-l-ancien-site>/api/trips`.
3. La page affiche un long texte JSON. L'enregistrer avec `Ctrl+S` sous le nom `export-admin.json`, dans le dossier `imports/` du projet.

Ce fichier contient :
- tous les voyages **actifs**, avec passagers, versements, déclarations et codes ;
- les réglages (identité du responsable, photo, contacts, textes) ;
- les 150 dernières notifications ;
- la moyenne et le nombre de notes.

Limites :
- les voyages **dans la corbeille** n'y figurent qu'en résumé : les **restaurer avant l'export** s'ils doivent être repris ;
- les votes individuels ne sont pas exportés : leurs totaux sont recréés sous forme de votes `legacy`, ce qui conserve la moyenne et le nombre.

### Voie B : accès direct à la base D1 (seulement si un accès Cloudflare / Wrangler existe)
```bash
npx wrangler d1 export <NOM_BASE> --remote --output=imports/legacy-d1.sql
# ou, table par table :
npx wrangler d1 execute <NOM_BASE> --remote --json --command "SELECT id, rev, body FROM trips"   > imports/trips.json
npx wrangler d1 execute <NOM_BASE> --remote --json --command "SELECT id, body FROM records"      > imports/records.json
```

## 2. Simuler l'import (aucune écriture)

Toujours sur le **projet de test** d'abord (`.env.local`) :
```bash
npx tsx scripts/import-legacy.ts --source imports/export-admin.json --dry-run
```
Le rapport indique :
- le nombre de voyages, de passagers, de versements et de déclarations ;
- les **anomalies** : références de paiement en double, arrêts inconnus, montants incohérents, sièges en conflit, dates illisibles.

Tant qu'il reste une anomalie **bloquante**, rien ne peut être écrit. Corriger dans l'ancien site si possible, puis refaire l'export.

## 3. Importer

```bash
npx tsx scripts/import-legacy.ts --source imports/export-admin.json --apply
```
- Tout est écrit en **une seule transaction** : soit tout passe, soit rien.
- Relancer l'import ne crée **pas de doublon** (chaque voyage et chaque passager garde son ancien identifiant).
- Les **codes confidentiels existants restent valables** : ils sont hachés à l'import, les passagers n'ont rien à refaire.
- Les **anciens billets QR** (`BDT:<id>`) restent lisibles au contrôle.
- La photo du responsable est envoyée dans Supabase Storage.

Correspondance des données : voir `docs/ARCHITECTURE.md` §15.2.

## 4. Bascule le jour J

1. Dans l'ancien admin, **dépublier** tous les voyages (plus aucune nouvelle réservation).
2. Exporter (voie A), puis `--dry-run`, corriger, puis `--apply` sur le **projet de production**.
   Pour viser la production, le script demande l'URL et la clé secrète de production **dans le terminal** (elles ne sont jamais écrites dans un fichier) et une confirmation explicite.
3. Vérifier les compteurs voyage par voyage dans le nouveau back-office : places, acomptes, soldes, liste d'attente.
4. Publier les voyages sur le nouveau site.
5. Diffuser le nouveau lien. Les anciens liens `/reservation?v=<id>` sont redirigés automatiquement vers le bon voyage.
6. **Supprimer les fichiers de `imports/`.**
