import { z } from "zod";

/**
 * Schémas de validation des variables d'environnement.
 * Module PUR (aucun accès à process.env) : utilisé par lib/server/env.ts,
 * lib/env/public.ts, scripts/check-env.ts et les tests.
 */

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** Variable facultative : une chaîne vide vaut « non configurée ». */
const facultatif = <T extends z.ZodType>(schema: T) => z.preprocess(vide, schema.optional());

const urlHttp = z
  .string({ error: "obligatoire" })
  .trim()
  .url({ error: "doit être une adresse web complète (https://…)" })
  .refine((v) => /^https?:\/\//.test(v), { error: "doit commencer par http:// ou https://" })
  .transform((v) => v.replace(/\/+$/, ""));

const secret = z
  .string({ error: "obligatoire (générer avec : npm run secrets)" })
  .trim()
  .min(32, { error: "trop court : au moins 32 caractères (générer avec : npm run secrets)" });

export const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: urlHttp.refine(
    (v) => /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(v),
    {
      error: "doit ressembler à https://<20 lettres>.supabase.co (Project Settings → Data API)",
    },
  ),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z
    .string({ error: "obligatoire" })
    .trim()
    .refine((v) => v.startsWith("sb_publishable_") || v.split(".").length === 3, {
      error: "doit être la clé publique (sb_publishable_…) ou l'ancienne clé « anon »",
    }),
  NEXT_PUBLIC_SITE_URL: urlHttp,
});

export const serverEnvSchema = publicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z
    .string({ error: "obligatoire" })
    .trim()
    .refine((v) => v.startsWith("sb_secret_") || v.split(".").length === 3, {
      error: "doit être la clé secrète (sb_secret_…) ou l'ancienne clé « service_role »",
    }),
  PASSENGER_SESSION_SECRET: secret,
  RATE_LIMIT_SALT: secret,
  VOTE_SALT: secret,
  CRON_SECRET: secret,

  WAVE_PAYMENT_URL: facultatif(
    z
      .string()
      .trim()
      .url()
      .refine((v) => v.startsWith("https://"), {
        error: "doit commencer par https://",
      }),
  ),

  WA_TOKEN: facultatif(z.string().trim()),
  WA_PHONE_ID: facultatif(z.string().trim().regex(/^\d+$/, { error: "chiffres uniquement" })),
  WA_VERSION: facultatif(
    z
      .string()
      .trim()
      .regex(/^v\d+\.\d+$/, { error: "format attendu : v21.0" }),
  ),
  WA_TEMPLATE: facultatif(z.string().trim()),
  WA_CODE_TEMPLATE: facultatif(z.string().trim()),
  WA_LANGUAGE: facultatif(z.string().trim()),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Valide un ensemble de variables et renvoie soit les valeurs typées,
 * soit une liste de messages lisibles en français.
 */
export function validerEnv<S extends z.ZodType>(
  schema: S,
  source: Record<string, string | undefined>,
): { ok: true; env: z.infer<S> } | { ok: false; erreurs: string[] } {
  const r = schema.safeParse(source);
  if (r.success) return { ok: true, env: r.data };
  const erreurs = r.error.issues.map((i) => `${i.path.join(".") || "(racine)"} : ${i.message}`);
  return { ok: false, erreurs };
}

/** WhatsApp est utilisable seulement si toutes ses variables sont présentes. */
export function whatsappConfigure(env: ServerEnv): boolean {
  return Boolean(
    env.WA_TOKEN && env.WA_PHONE_ID && env.WA_VERSION && env.WA_TEMPLATE && env.WA_LANGUAGE,
  );
}
