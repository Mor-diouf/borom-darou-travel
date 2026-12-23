// Génère les secrets de l'application, à coller dans .env.local / .env.test
// (ou dans Vercel pour la production, avec des valeurs DIFFÉRENTES).
// Usage : npm run secrets
import { randomBytes } from "node:crypto";

const noms = ["PASSENGER_SESSION_SECRET", "RATE_LIMIT_SALT", "VOTE_SALT", "CRON_SECRET"];

console.log("# Secrets générés — à copier dans .env.local (et .env.test)");
console.log("# Ne jamais les partager ni les mettre dans Git.");
for (const nom of noms) {
  console.log(`${nom}=${randomBytes(32).toString("base64url")}`);
}
