// Vérifie .env.local (ou le fichier passé en argument) sans afficher les valeurs.
// Usage : npm run check:env            → vérifie .env.local
//         npm run check:env .env.test  → vérifie .env.test (+ garde-fou des tests)
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { serverEnvSchema, validerEnv, whatsappConfigure } from "../lib/env/schema";

const fichier = process.argv[2] ?? ".env.local";

if (!existsSync(fichier)) {
  console.error(
    `✗ ${fichier} introuvable. Copier .env.example en ${fichier} puis le remplir (docs/SUPABASE.md).`,
  );
  process.exit(1);
}

const valeurs = parseEnv(readFileSync(fichier, "utf8")) as Record<string, string | undefined>;
const r = validerEnv(serverEnvSchema, valeurs);

if (!r.ok) {
  console.error(`✗ ${fichier} : à corriger`);
  for (const e of r.erreurs) console.error(`  • ${e}`);
  process.exit(1);
}

const ref = new URL(r.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
console.log(`✓ ${fichier} : configuration valide (projet Supabase ${ref}).`);
console.log(`  WhatsApp : ${whatsappConfigure(r.env) ? "configuré" : "non configuré (désactivé)"}`);
console.log(
  `  Lien Wave : ${r.env.WAVE_PAYMENT_URL ? "configuré" : "non configuré (bouton masqué)"}`,
);

if (fichier.endsWith(".env.test")) {
  const testRef = valeurs.SUPABASE_TEST_PROJECT_REF?.trim();
  if (!testRef) {
    console.error(
      "✗ SUPABASE_TEST_PROJECT_REF manquant : les tests de base refuseront de démarrer.",
    );
    process.exit(1);
  }
  if (testRef !== ref) {
    console.error(`✗ SUPABASE_TEST_PROJECT_REF (${testRef}) ne correspond pas à l'URL (${ref}).`);
    process.exit(1);
  }
  console.log("  Garde-fou des tests : OK");
}
