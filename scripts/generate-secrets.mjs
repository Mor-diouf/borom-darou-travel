// Génère des secrets aléatoires, à saisir dans Supabase (Vault et Edge Functions).
// Utilisez des valeurs DIFFÉRENTES pour le projet de test et pour la production.
// Usage : npm run secrets
import { randomBytes } from "node:crypto";

const noms = {
  RATE_LIMIT_SALT: "Vault : sel de la limitation de débit",
  EDGE_SHARED_SECRET: "Vault ET secrets des Edge Functions : appels de la base vers les fonctions",
};

console.log("# Ne jamais partager ces valeurs ni les mettre dans Git.");
for (const [nom, usage] of Object.entries(noms)) {
  console.log(`\n# ${usage}\n${nom}=${randomBytes(32).toString("base64url")}`);
}
