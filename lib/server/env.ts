import "server-only";

import { serverEnvSchema, validerEnv, type ServerEnv } from "@/lib/env/schema";

/**
 * Variables d'environnement du SERVEUR, validées une seule fois.
 * Contient la clé secrète Supabase : ne jamais importer depuis un composant client
 * (la ligne « server-only » ci-dessus fait échouer la compilation si c'est le cas).
 */
let cache: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (cache) return cache;
  const r = validerEnv(serverEnvSchema, process.env);
  if (!r.ok) {
    throw new Error(
      "Configuration incomplète. Variables d'environnement à corriger :\n" +
        r.erreurs.map((e) => `  • ${e}`).join("\n") +
        "\nVoir .env.example et docs/SUPABASE.md.",
    );
  }
  cache = r.env;
  return cache;
}
