// Vérifie un fichier de variables sans afficher les valeurs.
// Usage : npm run check:env               → vérifie .env.local
//         npm run check:env -- .env.test  → vérifie .env.test (+ garde-fou des tests)
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { publicEnvSchema, testEnvSchema, validerEnv } from "../src/lib/env-schema";

const fichier = process.argv[2] ?? ".env.local";
const estTest = fichier.endsWith(".env.test");

if (!existsSync(fichier)) {
  console.error(`✗ ${fichier} introuvable. Copier .env.example en ${fichier} puis le remplir.`);
  process.exit(1);
}

const valeurs = parseEnv(readFileSync(fichier, "utf8")) as Record<string, string | undefined>;
const r = validerEnv(estTest ? testEnvSchema : publicEnvSchema, valeurs);

if (!r.ok) {
  console.error(`✗ ${fichier} : à corriger`);
  for (const e of r.erreurs) console.error(`  • ${e}`);
  process.exit(1);
}

const ref = new URL(r.env.VITE_SUPABASE_URL).hostname.split(".")[0];
if (estTest && valeurs.SUPABASE_TEST_PROJECT_REF?.trim() !== ref) {
  console.error(`✗ SUPABASE_TEST_PROJECT_REF ne correspond pas à l'adresse Supabase (${ref}).`);
  process.exit(1);
}

console.log(`✓ ${fichier} : configuration valide (projet Supabase ${ref}).`);
console.log(`  Lien Wave : ${r.env.VITE_WAVE_PAYMENT_URL ? "configuré" : "vide (bouton masqué)"}`);
if (estTest) console.log("  Garde-fou des tests : OK");
