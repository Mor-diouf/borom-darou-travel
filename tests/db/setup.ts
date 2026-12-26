// Garde-fou des tests de base de données (ARCHITECTURE §14.1 bis).
// Les tests écrivent et effacent des données : ils ne doivent JAMAIS viser la production.
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { VRAIE_BASE } from "../../src/lib/env-schema";

if (!existsSync(".env.test")) {
  throw new Error(
    "Tests de base : fichier .env.test introuvable (voir docs/SUPABASE.md, étape 4).",
  );
}

const env = parseEnv(readFileSync(".env.test", "utf8")) as Record<string, string | undefined>;
const url = env.VITE_SUPABASE_URL?.trim() ?? "";
const refAttendu = env.SUPABASE_TEST_PROJECT_REF?.trim() ?? "";
const refUrl = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(url)?.[1];

if (refUrl === VRAIE_BASE || refAttendu === VRAIE_BASE) {
  throw new Error(
    "Tests de base : .env.test désigne la VRAIE base, avec les vraies réservations. Arrêt par sécurité (docs/SUPABASE.md, « Une base pour les tests »).",
  );
}
if (!refAttendu) {
  throw new Error(
    "Tests de base : SUPABASE_TEST_PROJECT_REF manquant dans .env.test. Arrêt par sécurité.",
  );
}
if (refUrl !== refAttendu) {
  throw new Error(
    `Tests de base : l'URL (${refUrl ?? url}) ne correspond pas au projet de test déclaré (${refAttendu}). Arrêt par sécurité.`,
  );
}

// Les variables de .env.test priment sur celles de l'environnement du terminal.
Object.assign(process.env, env);
