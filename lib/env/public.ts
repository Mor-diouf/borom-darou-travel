import { publicEnvSchema, validerEnv, type PublicEnv } from "@/lib/env/schema";

/**
 * Variables publiques (utilisables côté navigateur).
 * Next.js n'injecte une variable NEXT_PUBLIC_* dans le navigateur que si elle
 * est écrite en toutes lettres : d'où la liste explicite ci-dessous.
 */
let cache: PublicEnv | undefined;

export function publicEnv(): PublicEnv {
  if (cache) return cache;
  const r = validerEnv(publicEnvSchema, {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  });
  if (!r.ok) {
    throw new Error(
      "Variables publiques manquantes ou invalides :\n" +
        r.erreurs.map((e) => `  • ${e}`).join("\n"),
    );
  }
  cache = r.env;
  return cache;
}
