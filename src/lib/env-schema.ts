import { z } from "zod";

/**
 * Contrôle des variables d'environnement, avec des messages en français.
 * Utilisé par vite.config.ts, scripts/check-env.ts et les tests.
 * Le site, lui, lit src/lib/env.ts.
 */

/**
 * La vraie base, avec les vraies réservations, depuis le 25 décembre 2026. Les tests
 * créent et effacent des voyages : ils refusent de tourner dessus. Ce n'est pas un
 * secret : cet identifiant est visible dans le site.
 */
export const VRAIE_BASE = "xwdyqrbydqqprsewmmfu";

const urlHttp = z
  .string({ error: "obligatoire" })
  .trim()
  .url({ error: "doit être une adresse web complète (https://…)" })
  .refine((v) => /^https?:\/\//.test(v), { error: "doit commencer par http:// ou https://" })
  .transform((v) => v.replace(/\/+$/, ""));

/** Rôle écrit dans une ancienne clé Supabase (JWT) : « anon » ou « service_role ». */
function roleJwt(cle: string): string | null {
  const partie = cle.split(".")[1];
  if (cle.split(".").length !== 3 || !partie) return null;
  try {
    const json = atob(partie.replace(/-/g, "+").replace(/_/g, "/"));
    return (JSON.parse(json) as { role?: string }).role ?? null;
  } catch {
    return null;
  }
}

export const publicEnvSchema = z.object({
  VITE_SUPABASE_URL: urlHttp.refine((v) => /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(v), {
    error: "doit ressembler à https://<20 lettres>.supabase.co (Project Settings → Data API)",
  }),
  // Protège contre l'erreur la plus grave : publier la clé secrète dans le site.
  VITE_SUPABASE_ANON_KEY: z
    .string({ error: "obligatoire" })
    .trim()
    .refine((v) => v.startsWith("sb_publishable_") || roleJwt(v) === "anon", {
      error: "doit être la clé PUBLIQUE (sb_publishable_… ou l'ancienne clé « anon »)",
    }),
  VITE_SITE_URL: urlHttp,
});

/** .env.test : en plus, la clé secrète du projet de TEST et son identifiant. */
export const testEnvSchema = publicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z
    .string({ error: "obligatoire" })
    .trim()
    .refine((v) => v.startsWith("sb_secret_") || roleJwt(v) === "service_role", {
      error: "doit être la clé secrète (sb_secret_… ou l'ancienne clé « service_role »)",
    }),
  SUPABASE_TEST_PROJECT_REF: z
    .string({ error: "obligatoire" })
    .trim()
    .regex(/^[a-z0-9]{20}$/, { error: "doit être l'identifiant à 20 lettres du projet de test" })
    .refine((v) => v !== VRAIE_BASE, {
      error: "c'est la vraie base ! Créer un autre projet pour les tests (docs/SUPABASE.md)",
    }),
});

/** Renvoie les valeurs validées, ou la liste des problèmes en français. */
export function validerEnv<S extends z.ZodType>(
  schema: S,
  source: Record<string, string | undefined>,
): { ok: true; env: z.infer<S> } | { ok: false; erreurs: string[] } {
  const r = schema.safeParse(source);
  if (r.success) return { ok: true, env: r.data };
  const erreurs = r.error.issues.map((i) => `${i.path.join(".") || "(racine)"} : ${i.message}`);
  return { ok: false, erreurs };
}
